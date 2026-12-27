import type { LogChannel } from '../decorators/log-channel.decorator.js';
import { type Widget, WIDGET_TONES } from '../decorators/widget.decorator.js';
import type { ILogger, NetworkRequest } from '../interfaces/index.js';
import { ServiceStatus } from '../models/index.js';
import type { ComponentBase } from './component-base.js';
import { attachComponent } from './component-links.js';
import {
  addConfigRow,
  type AddConfigRowResult,
  CONFIG_ROWS_CONTEXT,
  updateConfigRow,
  type UpdateConfigRowResult,
} from './config-rows.js';
import { runOf } from './element-run.js';
import { NETWORK_CONTEXT, requestNetwork } from './network-request.js';
import { Runnable } from './runnable.js';

export abstract class BaseElement<
  TEvents extends BaseElement.Events = BaseElement.Events,
> extends Runnable<TEvents> {
  static uri: string;
  static packageName: string;
  static className: string;
  static interfaces: string[];
  declare protected _context: BaseElement.Context;
  readonly name: string;
  /**
   * The name its user gave it in the profile (`label`), if any: an entry
   * of a multiple slot's, shown in its place - its `name` a key
   */
  label?: string;
  /**
   * The id its user gave it in the profile (`identity`), if any, to match it
   * by; it may change - read it when matching, not once
   */
  identity?: string;
  logger?: ILogger;
  components: Record<string, ComponentBase> = {};
  /** The element's log channels by name; see `@LogChannel` */
  readonly logChannels: Record<string, LogChannel> = {};
  values: Record<string, any>;

  constructor(init: BaseElement.InitArgs) {
    super(init);
    this.logger = init.logger;
    this.name = init.name;
    this.label = init.label;
    this.identity = init.identity;
    this.values = init.values;
    this.on('error', err => this.logger?.error(err));
    this.on('values-updated', (properties: string[]) => {
      this.logger?.info(
        `Configuration changed. Updated properties: ${properties.join(',')}`,
      );
    });
  }

  get status(): ServiceStatus {
    return this._context.calculatedStatus || this._context.status;
  }

  get statusMessage(): string {
    return this._context.calculatedStatusMessage ?? this._context.statusMessage;
  }

  /**
   * What the element would say first about itself, as it runs: one short
   * line under its name on the worker's map (`lis.local:2575`). Set with
   * `setGlance`; none by default
   */
  get glance(): BaseElement.Line | undefined {
    return this._context.glance;
  }

  /**
   * What the element is doing now, as it runs: one short line under its
   * state on the worker's map (`↓ 12 ↑ 11 /min`). Set with `setActivity`;
   * none by default
   */
  get activity(): BaseElement.Line | undefined {
    return this._context.activity;
  }

  /**
   * Sets the element's glance: what it would say first about itself - an
   * address, a port, a database - written by the element, as it learns
   * it. Data, not prose: it is shown as it is, not translated. One line
   * of at most 80 characters; a longer one is cut. Never a secret.
   *
   * @param text - The line; `undefined` or empty for none
   * @param tone - How the web UI colors it; plain when none
   */
  protected setGlance(text?: string, tone?: Widget.Tone): void {
    this._setLine('glance', text, tone);
  }

  /**
   * Sets the element's activity: what it is doing now - its rate, its
   * queue, the last thing it handled - in the words and units it
   * chooses. It may be set as often as wanted: the worker sends at most
   * one change a second. Cleared when the worker stops, never kept.
   * Data, not prose; one line of at most 80 characters; never a secret.
   *
   * @param text - The line; `undefined` or empty for none
   * @param tone - How the web UI colors it; plain when none
   */
  protected setActivity(text?: string, tone?: Widget.Tone): void {
    this._setLine('activity', text, tone);
  }

  /**
   * Adds a row to one of the element's own lists in its worker's
   * configuration: something its user has not defined yet, seen as it runs -
   * a device, a test. The list's definition allows it (`managed`).
   *
   * It resolves once saved, or with `added: false` when a row with the same
   * `unique` value is there already. The list comes with the row as any
   * change of the user's does, with `values-updated`: not necessarily
   * before this resolves.
   *
   * @param name - The list's name; one in a group by its dotted path
   * @param row - The row, complete: checked as a profile's is
   * @throws SbError of a `ConfigChangeError` code
   */
  async addConfigRow(name: string, row: object): Promise<AddConfigRowResult> {
    return addConfigRow(this[CONFIG_ROWS_CONTEXT], name, row);
  }

  /**
   * Changes a row of one of the element's own lists, as `addConfigRow` adds
   * one: the fields its definition names in `managed.update`, no other. A
   * row that is not there is not made: `found` is false. With the same
   * values nothing is saved: `updated` is false.
   *
   * @param name - The list's name; one in a group by its dotted path
   * @param key - The row's `unique` value
   * @param values - The fields to change; null empties one not required
   * @throws SbError of a `ConfigChangeError` code
   */
  async updateConfigRow(
    name: string,
    key: string | number,
    values: object,
  ): Promise<UpdateConfigRowResult> {
    return updateConfigRow(this[CONFIG_ROWS_CONTEXT], name, key, values);
  }

  /**
   * Asks for the network the element is about to use: where it connects to,
   * the ports it listens on. Ask in `_start()` before opening them, with the
   * values it has then, or later, as it learns of others.
   *
   * It resolves once all of it is allowed: at once where the worker's network
   * rules cover it, or SyncBridge holds no network. Else an admin is asked,
   * and it waits, however long: this element alone is `unhealthy`, telling
   * so, and goes on by itself once allowed.
   *
   * Refused, it throws. Left uncaught in `_start()`, the element stays
   * `unhealthy` until its settings change or its worker is restarted; the
   * rest of the worker runs. `_stop()` may come while it waits: what
   * `_start()` opens after it is not there yet.
   *
   * @param request - What it needs, and why
   * @throws SbError of a `NetworkRequestError` code
   */
  async requestNetwork(request: NetworkRequest): Promise<void> {
    return requestNetwork(
      this[NETWORK_CONTEXT],
      runOf(this),
      this.logger,
      request,
    );
  }

  protected _setLine(
    kind: BaseElement.LineKind,
    text?: string,
    tone?: Widget.Tone,
  ): void {
    const line = BaseElement.toLine(text, tone);
    const old = this._context[kind];
    if (old?.text === line?.text && old?.tone === line?.tone) return;
    this._context[kind] = line;
    this.emitSafe('line-change', kind, line);
  }

  protected async _init(): Promise<void> {
    for (const component of Object.values(this.components))
      attachComponent(this, component);
    /** Initialize components first */
    await Promise.all(
      Object.values(this.components).map(component => component.init()),
    );
  }

  protected async _start(abortSignal?: AbortSignal): Promise<void> {
    if (
      this.status === ServiceStatus.starting ||
      this.status === ServiceStatus.started
    )
      await Promise.all(
        Object.values(this.components).map(component =>
          component.start(abortSignal),
        ),
      );
  }

  protected async _stop(): Promise<void> {
    await Promise.all(
      Object.values(this.components)
        .reverse()
        .map(component => component.stop()),
    );
  }

  protected onStatusChange() {
    super.onStatusChange();
  }
}

/**
 */
export namespace BaseElement {
  export interface Events extends Runnable.Events {
    'component-status-change': [
      component: ComponentBase,
      status: ServiceStatus,
      statusMessage: string,
    ];
    'values-updated': [string[]];
    /**
     * A component put in while it runs - an entry of a hot-plug slot, added
     * or enabled - at any depth below: initialized, about to start. Its
     * owner is `component.parent`
     */
    'component-added': [component: ComponentBase];
    /**
     * A component taken away while it runs - an entry of a hot-plug slot,
     * removed or disabled - at any depth below: out of its slot already,
     * about to stop. Its owner is `component.parent`
     */
    'component-removed': [component: ComponentBase];
    /** Its glance or its activity changed; `line` none when cleared */
    'line-change': [kind: BaseElement.LineKind, line?: BaseElement.Line];
    /** A component's glance or activity changed, at any depth below */
    'component-line-change': [
      component: ComponentBase,
      kind: BaseElement.LineKind,
      line?: BaseElement.Line,
    ];
  }

  /** The element's two lines on the worker's map */
  export type LineKind = 'glance' | 'activity';

  /** A line an element writes of itself: its text, and how it is colored */
  export interface Line {
    text: string;
    tone?: Widget.Tone;
  }

  /** The longest line: a longer one is cut, ending in "…" */
  export const LINE_MAX_LENGTH = 80;

  /**
   * A line as it is kept: on one line, trimmed, cut at LINE_MAX_LENGTH;
   * none when empty. A tone not known is left out
   */
  export function toLine(text?: string, tone?: Widget.Tone): Line | undefined {
    let t = String(text ?? '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!t) return;
    if (t.length > LINE_MAX_LENGTH)
      t = t.slice(0, LINE_MAX_LENGTH - 1).trimEnd() + '…';
    return tone && WIDGET_TONES.includes(tone)
      ? { text: t, tone }
      : { text: t };
  }

  export interface InitArgs extends Runnable.InitArgs {
    logger?: ILogger;
    name: string;
    label?: string;
    identity?: string;
    values: Record<string, any>;
  }

  export interface Context extends Runnable.Context {
    glance?: Line;
    activity?: Line;
    calculatedStatus?: ServiceStatus;
    calculatedStatusMessage?: string;
    statusIndicators: Record<
      string,
      {
        count: number;
        components: ComponentBase[];
        componentNames: string[];
      }
    >;
  }
}
