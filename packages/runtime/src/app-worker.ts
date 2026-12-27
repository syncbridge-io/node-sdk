import { EventEmitter } from 'node:events';
import * as sdk from '@syncbridge/common';
import {
  type AppBase,
  AppFactory,
  type BaseElement,
  type ComponentBase,
  type ConfigChanger,
  type DashboardActionRequest,
  type DashboardActions,
  type DashboardAsk,
  DashboardCounters,
  type DashboardOp,
  type DashboardSink,
  type ILogger,
  type LogChannel,
  type NetworkRequester,
  type PacketCapture,
  type Profile,
  SbError,
  type ServiceStatus,
  type StackExecutor,
  type Widget,
} from '@syncbridge/common';
import { DashboardCoalescer } from './dashboard-coalescer.js';
import { trackTimeoutSources } from './timeout-sources.js';
import type { MemoryPressure } from './worker-messages.js';

export interface ComponentStatusInfo {
  componentName: string;
  path: string;
  status: ServiceStatus;
  statusMessage: string;
}

/** A component of the app, by its path: `beds[k3f9a2xq]` */
export interface ComponentInfo {
  componentName: string;
  path: string;
}

/** An element's two lines as last set: its path "" for the app itself */
export interface ElementLinesInfo {
  path: string;
  glance?: BaseElement.Line;
  activity?: BaseElement.Line;
}

/** The levels of memory pressure an app is told */
const MEMORY_LEVELS = new Set(['normal', 'warning', 'high', 'critical']);

/** The shortest time between two changes of an element's lines told */
const LINES_INTERVAL = 1000;

/**
 * The part of a SyncBridge worker that runs the app, whatever carries
 * its messages: it creates the app from a profile, updates it when
 * the profile changes, starts and stops it, and reports its status and the
 * status of its components. The SyncBridge engine's worker and `spm verify`'s
 * both run it; each only adds its own messaging and logging.
 *
 * The planned packages must be registered first (`registerPlanPackages`).
 */
/** The log levels at which a worker notes where its timers are made */
const DEBUG_LEVELS = new Set(['debug', 'trace']);

export class AppWorker extends EventEmitter<AppWorker.Events> {
  app?: AppBase;
  /** The dashboards' writes gathered for `options.dashboardSink` */
  protected _dashboard?: DashboardCoalescer;
  /** The charts' counts, written as points by the tick while it runs */
  protected _counters?: DashboardCounters;
  protected _tick?: NodeJS.Timeout;
  /** The cards' actions, where the host knows them */
  protected _actions?: DashboardActions;
  /**
   * The profile updates, one after another: one waits for an entry of a
   * hot-plug slot taken away to stop, and the next is compared with what
   * it left
   */
  protected _updates: Promise<unknown> = Promise.resolve();
  /** Each element's lines: when last told, and a change waiting */
  protected _lines = new Map<
    string,
    { told: number; timer?: NodeJS.Timeout; element: BaseElement }
  >();
  /** From start() until stop(): the app is told its memory pressure */
  protected _running = false;

  constructor(readonly options: AppWorker.Options) {
    super();
    if (options.dashboardSink) {
      this._dashboard = new DashboardCoalescer(
        options.dashboardSink,
        options.dashboardInterval,
      );
      this._counters = new DashboardCounters(this._dashboardSink);
      if (options.dashboardActions) {
        /* Not imported by name: a common older than actions (2.42) has none,
         * and a worker that asks for none still starts with it */
        const { DashboardActions: Actions } = sdk as Partial<typeof sdk>;
        if (!Actions)
          throw new Error(
            "Cards' actions need @syncbridge/common 2.42 or newer: the worker has an older one",
          );
        this._actions = new Actions();
      }
    }
  }

  /** Where the app's dashboards hand each write: gathered */
  protected get _dashboardSink(): DashboardSink | undefined {
    const coalescer = this._dashboard;
    return coalescer && (op => coalescer.push(op));
  }

  get profile(): Profile | undefined {
    return this.app?.[AppFactory.PROFILE_KEY];
  }

  /**
   * Creates the app from `profile` the first time, and updates it
   * after; the app class cannot change. Returns the issues that kept
   * the profile from being applied, if any. Calls made while one runs wait
   * for it, in order.
   */
  updateProfile(
    profile: Profile,
    logger: ILogger,
  ): Promise<{ issues?: StackExecutor.Issue[] }> {
    const update = this._updates.then(() =>
      this._updateProfile(profile, logger),
    );
    this._updates = update.catch(() => undefined);
    return update;
  }

  protected async _updateProfile(
    profile: Profile,
    logger: ILogger,
  ): Promise<{ issues?: StackExecutor.Issue[] }> {
    if (!profile)
      throw new SbError('Profile is required', {
        code: 'PROFILE_UPDATE_FAILED',
      });
    const oldProfile = this.profile;
    /* Its first app, at debug: where each timer is made is noted, for
     * endWorker to tell which ones its app left open */
    if (!oldProfile && DEBUG_LEVELS.has(logger.level))
      trackTimeoutSources({ debug: message => logger.debug(message) });
    if (oldProfile && this.app) {
      profile.id = oldProfile.id;
      if (profile.appUri !== oldProfile.appUri) {
        throw new SbError('App class can not be changed.', {
          code: 'PROFILE_UPDATE_FAILED',
        });
      }
      return AppFactory.updateAppSilent(this.app, profile, {
        logger,
        logSink: this.options.logSink,
        packetCapture: this.options.packetCapture,
        changeConfig: this.options.changeConfig,
        requestNetwork: this.options.requestNetwork,
        dashboardSink: this._dashboardSink,
        dashboardCounters: this._counters,
        dashboardActions: this._actions,
      });
    }
    const r = await AppFactory.createAppSilent(profile, {
      logger,
      dataDirectory: this.options.dataDirectory,
      logSink: this.options.logSink,
      packetCapture: this.options.packetCapture,
      changeConfig: this.options.changeConfig,
      requestNetwork: this.options.requestNetwork,
      dashboardSink: this._dashboardSink,
      dashboardCounters: this._counters,
      dashboardActions: this._actions,
    });
    if (r.result) this._attach(r.app);
    return r;
  }

  /** Starts the app; a failure shows in its status, not here */
  async start(): Promise<void> {
    if (!this.app) throw new Error('App not initialized');
    const counters = this._counters;
    if (counters && !this._tick) {
      /* Each second: the counts whose interval ended, as points */
      this._tick = setInterval(() => counters.tick(), 1000);
      this._tick.unref();
    }
    this._running = true;
    this._actions?.open();
    this.app.start().catch(() => undefined);
  }

  async stop(): Promise<void> {
    this._running = false;
    /* What an action asked its user is answered by none: nothing waits on it */
    this._actions?.close();
    await this.app?.stop();
    /* Changes waiting go now, the last as they were */
    for (const [path, entry] of this._lines) {
      if (!entry.timer) continue;
      clearTimeout(entry.timer);
      this._tellLines(path, entry.element);
    }
    clearInterval(this._tick);
    this._tick = undefined;
    /* What the app counted and wrote as it stopped goes too */
    this._counters?.flush();
    this._dashboard?.stop();
  }

  /**
   * Tells the app how short of memory its worker is (`onMemoryPressure`).
   * Only from start() until stop(), whatever the app's status; dropped
   * before and after, and when the app's copy of the common package is
   * older than memory pressure (2.37). A pressure not well formed is dropped too.
   * Resolves true when the app was told.
   */
  async tellMemoryPressure(pressure: MemoryPressure): Promise<boolean> {
    const app = this.app;
    if (!this._running || !app) return false;
    /* An app of common 2.36 or older has none */
    const tell = (
      app as { tellMemoryPressure?: (p: MemoryPressure) => Promise<void> }
    ).tellMemoryPressure;
    if (typeof tell !== 'function') return false;
    const { level, used, limit } = pressure || ({} as MemoryPressure);
    if (!MEMORY_LEVELS.has(level) || !Number.isFinite(used)) return false;
    if (limit != null && !Number.isFinite(limit)) return false;
    await tell.call(app, { level, used, limit });
    return true;
  }

  /**
   * Runs an action of a card on its row, for a user: the action's `when`
   * asked again, then the app's handler. `ask` carries what the handler
   * asks of the user, as plain data, and answers as the user did; an answer
   * its variables or choices refuse is asked again, with `issues`. Fails
   * with an SbError of a `DashboardActionError` code. Needs
   * `options.dashboardActions`
   */
  async runDashboardAction(
    request: DashboardActionRequest,
    options: { ask?: DashboardAsk } = {},
  ): Promise<Widget.ActionResult> {
    if (!this._actions)
      throw new Error('This worker was started without dashboard actions');
    return this._actions.run(request, options);
  }

  protected _attach(app: AppBase) {
    this.app = app;
    app.on('error', err => this.emit('error', err));
    app.on('status-change', (status, statusMessage) =>
      this.emit('status-change', status, statusMessage || ''),
    );
    app.on('line-change', () => this._linesChanged('', app));
    app.on('component-line-change', component =>
      this._linesChanged(component.path, component),
    );
    /* An entry of a hot-plug slot put in, or taken away, as it runs */
    app.on('component-added', (component: ComponentBase) =>
      this.emit('component-added', {
        componentName: component.name,
        path: component.path,
      }),
    );
    app.on('component-removed', (component: ComponentBase) => {
      this._forgetLines(component.path);
      this.emit('component-removed', {
        componentName: component.name,
        path: component.path,
      });
    });
    app.on(
      'component-status-change',
      (component: ComponentBase, status, statusMessage) =>
        this.emit('component-status-change', component, {
          componentName: component.name,
          path: component.path,
          status,
          statusMessage: statusMessage || '',
        }),
    );
  }

  /**
   * An element's lines changed: told at once, unless told less than a
   * second ago - then once that second is over, as they are by then
   */
  protected _linesChanged(path: string, element: BaseElement) {
    const entry = this._lines.get(path) ?? { told: 0, element };
    entry.element = element;
    this._lines.set(path, entry);
    if (entry.timer) return;
    const wait = entry.told + LINES_INTERVAL - Date.now();
    if (wait <= 0) return this._tellLines(path, element);
    entry.timer = setTimeout(() => this._tellLines(path, entry.element), wait);
    entry.timer.unref();
  }

  /**
   * A component taken away, and its own: their lines no longer kept, a
   * change waiting dropped - one put in by the same key is told anew
   */
  protected _forgetLines(path: string) {
    for (const [p, entry] of this._lines) {
      if (p !== path && !p.startsWith(path + '/')) continue;
      clearTimeout(entry.timer);
      this._lines.delete(p);
    }
  }

  protected _tellLines(path: string, element: BaseElement) {
    const entry = this._lines.get(path);
    if (entry) {
      entry.told = Date.now();
      entry.timer = undefined;
    }
    this.emit('lines-change', {
      path,
      glance: element.glance,
      activity: element.activity,
    });
  }
}

export namespace AppWorker {
  export interface Options {
    /** The app's data directory */
    dataDirectory: string;
    /** Where the app's log channels hand their records */
    logSink?: LogChannel.Sink;
    /**
     * Where the app's dashboards' writes go, gathered: at most once an
     * interval. Without it they are dropped
     */
    dashboardSink?: (ops: DashboardOp[]) => void;
    /** The interval, in milliseconds: default 1000, at least 250 */
    dashboardInterval?: number;
    /**
     * Whether the host knows cards' actions: each row of a widget that
     * declares any is then sent with those it has, and `actions` operations
     * come. Without it, neither is sent
     */
    dashboardActions?: boolean;
    /**
     * Opens a network interface's capture for the app's components; without
     * it, none is
     */
    packetCapture?: PacketCapture;
    /**
     * Changes the worker's saved configuration, for `addConfigRow` and
     * `updateConfigRow` of the app and its components: it resolves once saved, not waiting for
     * `updateProfile` with it - the module may await both. Its error's
     * `code`, of ConfigChangeError, reaches the module. Without it, they
     * are refused as not supported
     */
    changeConfig?: ConfigChanger;
    /**
     * Asks an admin for the network the app and its components need, for
     * their `requestNetwork`. It calls `onWaiting` when an admin has to answer,
     * resolves once all is allowed and may be used, and rejects with the
     * code `NETWORK_REFUSED` and the refused `targets`. Without it, theirs
     * resolves at once
     */
    requestNetwork?: NetworkRequester;
  }

  export interface Events {
    'status-change': [status: ServiceStatus, statusMessage: string];
    'component-status-change': [
      component: ComponentBase,
      info: ComponentStatusInfo,
    ];
    /**
     * A component put in while the app runs - an entry of a hot-plug slot,
     * added or enabled - at any depth: initialized, about to start
     */
    'component-added': [info: ComponentInfo];
    /**
     * A component taken away while the app runs - an entry of a hot-plug
     * slot, removed or disabled - at any depth: told before it stops, so
     * its last status (`stopped`) comes after this. A host keeping a tree
     * of the components ignores a status or lines of a path taken away
     */
    'component-removed': [info: ComponentInfo];
    /** An element's glance or activity changed: at most once a second each */
    'lines-change': [info: ElementLinesInfo];
    error: [error: Error];
  }
}
