import 'reflect-metadata';
import { clone } from '@jsopen/objects';
import equal from 'fast-deep-equal';
import { AppBase } from './classes/app-base.js';
import { ComponentBase } from './classes/component-base.js';
import {
  attachComponent,
  detachComponent,
  isInitialized,
} from './classes/component-links.js';
import {
  CONFIG_ROWS_CONTEXT,
  type ConfigChanger,
  type ConfigRowsContext,
} from './classes/config-rows.js';
import { DASHBOARD_CONTEXT } from './classes/dashboard-base.js';
import { LogChannelWriter } from './classes/log-channel-writer.js';
import {
  NETWORK_CONTEXT,
  type NetworkContext,
} from './classes/network-request.js';
import { SbError, SbValidationError } from './classes/sb-error.js';
import { StackExecutor } from './classes/stack-executor.js';
import {
  CLASS_METADATA,
  DASHBOARD_CLASSES,
  DASHBOARD_CONTAINER,
  noOp,
} from './constants.js';
import type { DashboardActions } from './dashboard/actions.js';
import type { DashboardCounters } from './dashboard/counters.js';
import { DashboardVisibility } from './dashboard/includes.js';
import { dashboardPath } from './dashboard/limits.js';
import {
  DashboardRuntime,
  type DashboardSink,
  WidgetWriter,
} from './dashboard/widget-writer.js';
import type { LogChannel } from './decorators/log-channel.decorator.js';
import type { DashboardContainer } from './decorators/widget.decorator.js';
import type {
  ILogger,
  NetworkRequester,
  PacketCapture,
} from './interfaces/index.js';
import {
  AppMetadata,
  type DashboardMetadataRecord,
  ElementComponentMetadata,
  ElementComponentMetadataRecord,
  type LogChannelMetadataRecord,
  type LogChannelSettingsRecord,
  Profile,
  type ProfileComponent,
  ProfileComponentRecord,
  ServiceStatus,
  VariableMetadataRecord,
} from './models/index.js';
import { initializeModelsDocument } from './models-document.js';
import { ExtensionRegistry } from './registry/extension-registry.js';
import { decodeProfileSilent, decodeValues } from './utils/decode-profile.js';
import { parseSlotKey } from './utils/slot-entries.js';

export namespace AppFactory {
  export const METADATA_KEY = Symbol('METADATA');
  export const PROFILE_KEY = Symbol('PROFILE');

  export interface AppOptions {
    logger?: ILogger;
    dataDirectory?: string;
    /** Where the log channels hand their records; without it they drop them */
    logSink?: LogChannel.Sink;
    /**
     * Where the dashboards hand their widgets' writes and the widgets
     * defined as the worker runs; without it they drop them
     */
    dashboardSink?: DashboardSink;
    /**
     * The worker's chart counts, ticked by its runtime; without them,
     * count() drops what it is given
     */
    dashboardCounters?: DashboardCounters;
    /**
     * The worker's cards' actions, run by its runtime; without them, none
     * is told of
     */
    dashboardActions?: DashboardActions;
    /** Opens a network interface's capture; without it, none is */
    packetCapture?: PacketCapture;
    /**
     * Changes the worker's saved configuration, for the elements'
     * `addConfigRow` and `updateConfigRow`; without it, both are refused as
     * not supported
     */
    changeConfig?: ConfigChanger;
    /**
     * Asks an admin for the network the elements need, for their
     * `requestNetwork`; without it, that resolves at once
     */
    requestNetwork?: NetworkRequester;
  }

  interface ConfigureAppContext {
    stackExecutor: StackExecutor;
    app: AppBase;
    profile: Profile;
    options?: AppOptions;
    valueUpdates?: Map<AppBase | ComponentBase, string[]>;
    /** Which of its components' widgets the app shows */
    dashboardVisibility?: DashboardVisibility;
  }

  interface ConfigureComponentsContext extends ConfigureAppContext {
    owner: AppBase | ComponentBase;
    curPath: string;
    newMetadataComponents?: ElementComponentMetadataRecord;
    newProfileComponents?: ProfileComponentRecord;
    oldMetadataComponents?: ElementComponentMetadataRecord;
    oldProfileComponents?: ProfileComponentRecord;
  }

  export async function createApp<T extends AppBase>(
    profile: Profile,
    options?: AppOptions,
  ): Promise<T> {
    const r1 = await createAppSilent(profile, options);
    if (!r1.result) {
      const msg =
        'Error while creating app.\n  ' +
        r1.issues
          .map(issue => `- ${issue.message}. Location: /${issue.location}`)
          .join('\n  ');
      r1.issues.forEach(issue => {
        if (issue instanceof SbValidationError) delete issue.stack;
      });
      throw new SbValidationError(msg, {
        issues: r1.issues,
      });
    }
    return r1.app as T;
  }

  export async function createAppSilent<T extends AppBase>(
    profile: Profile,
    options?: AppOptions,
  ): Promise<
    | {
        result: true;
        app: T;
        issues: StackExecutor.Issue[];
      }
    | {
        result: false;
        issues: StackExecutor.Issue[];
      }
  > {
    const ctx: ConfigureAppContext = {
      stackExecutor: new StackExecutor(),
      app: undefined as any,
      profile,
      options,
    };
    try {
      await initializeModelsDocument();
      if (!(await _configureApp(ctx))) {
        return {
          result: false,
          issues: ctx.stackExecutor.issues,
        };
      }
      return {
        result: true,
        app: ctx.app as T,
        issues: ctx.stackExecutor.issues,
      };
    } catch (error: any) {
      return {
        result: false,
        issues: [
          ...ctx.stackExecutor.issues,
          {
            message: error.message,
            type: 'error',
            severity: 'error',
            stack: error.stack,
          },
        ],
      };
    }
  }

  export async function updateApp(
    app: AppBase,
    profile: Profile,
    options?: AppOptions,
  ): Promise<void> {
    const r1 = await updateAppSilent(app, profile, options);
    if (!r1.result) {
      const msg =
        'Error while updating app.\n  ' +
        r1.issues
          .map(issue => `- ${issue.message}. Location: /${issue.location}`)
          .join('\n  ');
      r1.issues.forEach(issue => {
        if (issue instanceof SbValidationError) delete issue.stack;
      });
      throw new SbValidationError(msg, {
        issues: r1.issues,
      });
    }
  }

  export async function updateAppSilent(
    app: AppBase,
    profile: Profile,
    options?: AppOptions,
  ): Promise<{
    result: boolean;
    issues: StackExecutor.Issue[];
  }> {
    if (options?.logger) app.logger = options.logger;
    if (options?.dataDirectory) app.dataDirectory = options.dataDirectory;
    if (options?.packetCapture) app.packetCapture = options.packetCapture;
    const ctx: ConfigureAppContext = {
      stackExecutor: new StackExecutor(),
      app,
      profile,
      options,
      valueUpdates: new Map(),
    };
    if (!(await _configureApp(ctx))) {
      return {
        result: false,
        issues: ctx.stackExecutor.issues,
      };
    }
    const signalUpdates = async (obj: AppBase | ComponentBase) => {
      if (obj.components) {
        for (const component of Object.values(obj.components)) {
          await signalUpdates(component);
        }
      }
      const properties = ctx.valueUpdates?.get(obj);
      if (properties?.length) {
        await obj.emitAsyncSafe('values-updated', properties);
      }
    };
    await signalUpdates(app);
    return {
      result: true,
      issues: ctx.stackExecutor.issues,
    };
  }

  async function _configureApp(ctx: ConfigureAppContext): Promise<boolean> {
    /* Decode profile */
    const r1 = decodeProfileSilent(ctx.profile);
    if (!r1.result) {
      ctx.stackExecutor.issues.push(...r1.issues);
      return false;
    }
    ctx.profile = r1.profile;

    const oldMetadata: AppMetadata = ctx.app?.[METADATA_KEY];
    const oldProfile: Profile = ctx.app?.[PROFILE_KEY];

    if (!ctx.app) {
      /* Create new app instance */
      const reg = ExtensionRegistry.getApp(
        r1.profile.appUri,
        r1.profile.appVersion,
      );
      const appClass = await reg.getClass();
      /* Create app instance */
      ctx.app = new appClass({
        name: r1.profile.displayName,
        logger: ctx.options?.logger,
        values: r1.profile.values ? clone(r1.profile.values) : {},
        dataDirectory: ctx.options?.dataDirectory,
      });
      if (ctx.options?.packetCapture)
        ctx.app.packetCapture = ctx.options.packetCapture;
    } else {
      /* Update values */
      if (
        !ctx.stackExecutor.execute('values', () => {
          _patchValues(
            ctx,
            ctx.app,
            ctx.app.values,
            '',
            r1.profile.values!,
            r1.metadata.variables || {},
            oldProfile?.values,
            oldMetadata.variables,
          );
        })
      ) {
        return false;
      }
    }

    ctx.dashboardVisibility = new DashboardVisibility(r1.metadata);
    const cmpCtx: ConfigureComponentsContext = {
      ...ctx,
      owner: ctx.app,
      curPath: '',
      newMetadataComponents: r1.metadata.components,
      newProfileComponents: r1.profile.components,
      oldMetadataComponents: oldMetadata?.components,
      oldProfileComponents: oldProfile?.components,
    };
    if (!(
      _validateComponents(cmpCtx) && (await _configureComponents(cmpCtx))
    )) {
      return false;
    }
    _configureLogChannels(
      ctx.app,
      r1.metadata.logChannels,
      r1.profile.settings?.logs?.channels,
      '',
      ctx.options?.logSink,
    );
    _configureHostParts(ctx.app, '', r1.metadata.variables, ctx.options);
    _configureDashboards(
      ctx.app,
      r1.metadata.dashboards,
      '',
      ctx.options?.dashboardSink,
      ctx.options?.dashboardCounters,
      ctx.dashboardVisibility,
      ctx.options?.dashboardActions,
    );
    for (const issue of ctx.dashboardVisibility.issues)
      ctx.app.logger?.warn(issue);
    ctx.app[METADATA_KEY] = r1.metadata;
    ctx.app[PROFILE_KEY] = r1.profile;
    return true;
  }

  function _validateComponents(ctx: ConfigureComponentsContext): boolean {
    const {
      newMetadataComponents,
      newProfileComponents,
      oldMetadataComponents,
      oldProfileComponents,
      curPath,
      owner,
      stackExecutor,
    } = ctx;
    if (!newMetadataComponents) return true;
    return stackExecutor.execute('components', () => {
      for (const [key, newChildMetadata] of Object.entries(
        newMetadataComponents,
      )) {
        // Stack: components/componentName
        stackExecutor.execute(key, () => {
          const oldChildMetadata = oldMetadataComponents?.[key];
          const oldChildProfile = oldProfileComponents?.[key];
          const newChildProfile = newProfileComponents![key]!;
          const componentPath = curPath ? curPath + '/' + key : key;
          const componentInstance = owner.components?.[key];
          if (
            oldChildProfile?.uri &&
            oldChildProfile?.uri !== newChildProfile.uri &&
            /* An entry of a hot-plug slot: put in anew, of its new class */
            !_isHotEntry(key, newChildMetadata)
          )
            throw new SbError(
              `You should not change uri of the component (${componentPath})`,
            );
          /* An entry of a hot-plug slot to be put in anew: its components
           * made anew with it, none of the old one's kept */
          const anew =
            _isHotEntry(key, newChildMetadata) &&
            !equal(
              _coldProfile(oldChildProfile, oldChildMetadata),
              _coldProfile(newChildProfile, newChildMetadata),
            );
          /** Validate sub-components */
          if (newChildMetadata.components && componentInstance && !anew) {
            _validateComponents({
              ...ctx,
              owner: componentInstance,
              curPath: componentPath,
              newMetadataComponents: newChildMetadata.components,
              newProfileComponents: newChildProfile.components,
              oldMetadataComponents: oldChildMetadata?.components,
              oldProfileComponents: oldChildProfile?.components,
            });
          }
        });
      }
    });
  }

  async function _configureComponents(
    ctx: ConfigureComponentsContext,
  ): Promise<boolean> {
    const {
      newMetadataComponents,
      newProfileComponents,
      oldMetadataComponents,
      oldProfileComponents,
      curPath,
      owner,
      stackExecutor,
      app,
    } = ctx;
    if (!newMetadataComponents) return true;

    owner.components = owner.components || {};
    /* A multiple slot's property: a record of its entries, though none is
     * put in - its class's slots tell it */
    const slots: ElementComponentMetadataRecord | undefined =
      Reflect.getMetadata(CLASS_METADATA, owner.constructor)?.components;
    for (const slot of Object.values<ElementComponentMetadata>(slots || {}))
      if (slot.multiple && slot.propertyKey) owner[slot.propertyKey] ??= {};
    /* Updating a running app: its hot-plug slots' entries put in and taken
     * away as the profile has them */
    const updating = !!ctx.valueUpdates;
    // Stack: components
    return await stackExecutor.executeAsync('components', async () => {
      /* An entry of a hot-plug slot gone from the profile: taken away */
      if (updating) {
        for (const key of Object.keys(owner.components)) {
          const oldChildMetadata = oldMetadataComponents?.[key];
          if (newMetadataComponents[key]) continue;
          if (!oldChildMetadata || !_isHotEntry(key, oldChildMetadata))
            continue;
          await stackExecutor.executeAsync(key, () =>
            _takeAway(ctx, owner, key, oldChildMetadata),
          );
        }
      }
      for (const [key, newChildMetadata] of Object.entries(
        newMetadataComponents,
      )) {
        const hot = updating && _isHotEntry(key, newChildMetadata);
        // Stack: components/componentName
        await stackExecutor.executeAsync(key, async () => {
          if (newProfileComponents?.[key]?.disabled) {
            /* An entry of a hot-plug slot disabled: stopped and taken away,
             * its settings kept in the profile */
            if (hot) await _takeAway(ctx, owner, key, newChildMetadata);
            return;
          }
          // Stack: components/componentName
          await stackExecutor.executeAsync(key, async () => {
            const oldChildMetadata = oldMetadataComponents?.[key];
            const oldChildProfile = oldProfileComponents?.[key];
            const newChildProfile = newProfileComponents![key]!;
            const componentPath = curPath ? curPath + '/' + key : key;
            let componentInstance = owner.components[key];
            /* An entry of a hot-plug slot changed in what it takes a start
             * to apply - its class, a setting not hot-plug: put in anew */
            if (
              componentInstance &&
              hot &&
              !equal(
                _coldProfile(oldChildProfile, oldChildMetadata),
                _coldProfile(newChildProfile, newChildMetadata),
              )
            ) {
              await _takeAway(ctx, owner, key, newChildMetadata);
              componentInstance = undefined as any;
            }
            const added = !componentInstance;

            /** Create the component */
            if (!componentInstance) {
              const compReg = ExtensionRegistry.getComponent(
                newChildMetadata.classUri!,
              );
              /** Create the component instance */
              const compClass = await compReg.getClass();
              const values = { ...newChildProfile.values };
              componentInstance = new compClass({
                app: app,
                parent: owner,
                name: key,
                label: newChildProfile.label,
                identity: newChildProfile.identity,
                path: componentPath,
                values,
              }) as any;
              owner.components[key] = componentInstance;
              const { propertyKey, multiple } = newChildMetadata;
              /* An entry of a multiple slot: in its record, by its key */
              const entry = multiple ? parseSlotKey(key).entry : undefined;
              if (propertyKey && entry) {
                (owner[propertyKey] ??= {})[entry] = componentInstance;
              } else if (propertyKey) owner[propertyKey] = componentInstance;
            } else {
              componentInstance.label = newChildProfile.label;
              componentInstance.identity = newChildProfile.identity;
              componentInstance.values = {};
              _patchValues(
                ctx,
                componentInstance,
                componentInstance.values,
                '',
                newChildProfile.values || {},
                newChildMetadata.variables || {},
                oldChildProfile?.values,
                oldChildMetadata?.variables,
              );
            }

            _configureLogChannels(
              componentInstance,
              newChildMetadata.logChannels,
              newChildProfile.settings?.logs?.channels,
              componentPath,
              ctx.options?.logSink,
            );

            /** Create the child logger */
            componentInstance.logger = owner.logger?.child({
              component: componentPath,
              ...(newChildProfile.label
                ? { label: newChildProfile.label }
                : {}),
              ...(newChildProfile.identity
                ? { identity: newChildProfile.identity }
                : {}),
            });
            if (newChildProfile.settings?.logs?.level) {
              componentInstance.logger!.level =
                newChildProfile.settings?.logs?.level;
            }

            _configureHostParts(
              componentInstance,
              componentPath,
              newChildMetadata.variables,
              ctx.options,
            );
            _configureDashboards(
              componentInstance,
              newChildMetadata.dashboards,
              componentPath,
              ctx.options?.dashboardSink,
              ctx.options?.dashboardCounters,
              ctx.dashboardVisibility,
              ctx.options?.dashboardActions,
            );

            /** Initialize sub-components */
            if (newChildMetadata.components) {
              await _configureComponents({
                ...ctx,
                owner: componentInstance,
                curPath: componentPath,
                newMetadataComponents: newChildMetadata.components,
                newProfileComponents: newChildProfile.components,
                oldMetadataComponents: oldChildMetadata?.components,
                oldProfileComponents: oldChildProfile?.components,
              });
            }

            /* An entry of a hot-plug slot added, or enabled, as it runs */
            if (added && hot) await _putIn(owner, componentInstance);
          });
        });
      }
    });
  }

  /** Whether a key of an element's components is an entry of a hot-plug slot */
  function _isHotEntry(
    key: string,
    metadata: ElementComponentMetadata | undefined,
  ): boolean {
    return !!(
      metadata?.multiple &&
      metadata.hotPlug &&
      parseSlotKey(key).entry
    );
  }

  /**
   * What of a component's profile it takes a start to apply: its class,
   * whether it is disabled, its settings but its hot-plug ones, and so its
   * components' - the entries of its own hot-plug slots left out, applied
   * as it runs
   */
  function _coldProfile(
    component: ProfileComponent | undefined,
    metadata: ElementComponentMetadata | undefined,
  ): Record<string, any> {
    const out: Record<string, any> = {};
    if (component?.uri) out.uri = component.uri;
    if (component?.disabled) out.disabled = true;
    const values = _coldValues(metadata?.variables, component?.values);
    if (values) out.values = values;
    const components: Record<string, any> = {};
    for (const [key, child] of Object.entries(component?.components || {})) {
      const childMetadata = metadata?.components?.[key];
      if (_isHotEntry(key, childMetadata)) continue;
      components[key] = _coldProfile(child, childMetadata);
    }
    if (Object.keys(components).length) out.components = components;
    return out;
  }

  /** Values but the hot-plug ones - all of a hot-plug group */
  function _coldValues(
    variables: VariableMetadataRecord | undefined,
    values: Record<string, any> | undefined,
  ): Record<string, any> | undefined {
    if (!values) return;
    const out: Record<string, any> = {};
    for (const [key, value] of Object.entries(values)) {
      if (value === undefined) continue;
      const meta = variables?.[key];
      if (meta?.hotPlug) continue;
      out[key] =
        meta?.type === 'nested' &&
        !meta.isArray &&
        meta.variables &&
        value &&
        typeof value === 'object'
          ? _coldValues(meta.variables, value)
          : value;
    }
    return Object.keys(out).length ? out : undefined;
  }

  /**
   * An entry of a hot-plug slot put in as its owner runs: listened to,
   * initialized, told (`component-added`), then started - not waited for,
   * a failure shown in its status. An owner not initialized yet takes it
   * at its own init, with the others
   */
  async function _putIn(
    owner: AppBase | ComponentBase,
    component: ComponentBase,
  ): Promise<void> {
    if (!isInitialized(owner)) return;
    attachComponent(owner, component);
    const initialized = await component.init().then(
      () => true,
      () => false,
    );
    await owner.emitAsyncSafe('component-added', component);
    const status = owner.status;
    if (
      initialized &&
      (status === ServiceStatus.started ||
        status === ServiceStatus.starting ||
        status === ServiceStatus.unhealthy)
    )
      component.start().catch(noOp);
  }

  /**
   * An entry of a hot-plug slot taken away as its owner runs: out of its
   * slot first, told (`component-removed`), stopped - its last status told
   * up - then no longer listened to
   */
  async function _takeAway(
    ctx: ConfigureAppContext,
    owner: AppBase | ComponentBase,
    key: string,
    metadata: ElementComponentMetadata,
  ): Promise<void> {
    const component = owner.components[key];
    if (!component) return;
    delete owner.components[key];
    ctx.options?.dashboardActions?.drop(component.path);
    const entry = parseSlotKey(key).entry;
    const record = metadata.propertyKey
      ? owner[metadata.propertyKey]
      : undefined;
    if (entry && record?.[entry] === component) delete record[entry];
    if (!isInitialized(owner)) return;
    await owner.emitAsyncSafe('component-removed', component);
    await component.stop().catch(noOp);
    detachComponent(owner, component);
  }

  /**
   * A running element's values, patched with a new profile's: its hot-plug
   * settings alone - those of a hot-plug group all of them. A list - of
   * values or of groups - is replaced whole, never merged into an object.
   * The paths changed are kept for its 'values-updated' event.
   */
  function _patchValues(
    ctx: ConfigureComponentsContext | ConfigureAppContext,
    instance: AppBase | ComponentBase,
    target: Record<string, any>,
    valPath: string,
    newValues: Record<string, any> | undefined,
    newVariables: VariableMetadataRecord,
    oldValues?: Record<string, any>,
    oldVariables?: VariableMetadataRecord,
    hot = false,
  ) {
    if (oldValues) Object.assign(target, oldValues);
    const updatedValues = ctx.valueUpdates?.get(instance) || [];
    ctx.valueUpdates?.set(instance, updatedValues);
    if (newVariables) {
      for (const [varKey, varMeta] of Object.entries(newVariables)) {
        const keyPath = valPath ? valPath + '.' + varKey : varKey;
        /** Update only hotplug variables, and all of a hotplug group */
        if (!hot && varMeta?.hotPlug !== true) continue;
        if (varMeta.type === 'nested' && !varMeta.isArray) {
          target[varKey] = {};
          _patchValues(
            ctx,
            instance,
            target[varKey],
            keyPath,
            newValues?.[varKey],
            newVariables[varKey]?.variables || {},
            oldValues?.[varKey],
            oldVariables?.[varKey]?.variables,
            true,
          );
          continue;
        }
        const value = newValues?.[varKey];
        if (!equal(target[varKey], value)) {
          updatedValues.push(keyPath);
          /* Its own copy: the profile's left as it is */
          target[varKey] =
            value && typeof value === 'object' ? clone(value) : value;
        }
      }
    }
  }

  /**
   * Creates an element's log channels on first configuration - assigning
   * each to its property - and applies the profile's settings to them on
   * every one
   */
  function _configureLogChannels(
    element: AppBase | ComponentBase,
    definitions: LogChannelMetadataRecord | undefined,
    settings: LogChannelSettingsRecord | undefined,
    source: string,
    sink: LogChannel.Sink | undefined,
  ) {
    for (const [name, definition] of Object.entries(definitions || {})) {
      let channel = element.logChannels[name] as LogChannelWriter | undefined;
      if (!channel) {
        channel = new LogChannelWriter(definition, source, sink);
        element.logChannels[name] = channel;
        if (definition.propertyKey) element[definition.propertyKey] = channel;
      }
      channel.configure(settings?.[name], sink);
    }
  }

  /**
   * Gives an element what it changes its own lists with - its settings
   * as they are now, and the host's part, kept where an update gives none -
   * and what it asks for its network with
   */
  function _configureHostParts(
    element: AppBase | ComponentBase,
    path: string,
    variables: VariableMetadataRecord | undefined,
    options: AppOptions | undefined,
  ) {
    const before: ConfigRowsContext | undefined = element[CONFIG_ROWS_CONTEXT];
    const context: ConfigRowsContext = {
      path,
      variables,
      change: options?.changeConfig ?? before?.change,
      decode: decodeValues,
    };
    const networkBefore: NetworkContext | undefined = element[NETWORK_CONTEXT];
    const network: NetworkContext = {
      path,
      request: options?.requestNetwork ?? networkBefore?.request,
    };
    /* Not enumerable: an element told in a log does not tell them */
    for (const [key, value] of [
      [CONFIG_ROWS_CONTEXT, context],
      [NETWORK_CONTEXT, network],
    ] as const)
      Object.defineProperty(element, key, {
        value,
        configurable: true,
        writable: true,
      });
  }

  /**
   * Makes an element's dashboards on first configuration - each an
   * instance of its class, assigned to its property, its widget properties
   * holding their writers - and points them at the sink on every one. What
   * they refuse is told in the element's log
   */
  function _configureDashboards(
    element: AppBase | ComponentBase,
    definitions: DashboardMetadataRecord | undefined,
    source: string,
    sink: DashboardSink | undefined,
    counters?: DashboardCounters,
    visibility?: DashboardVisibility,
    actions?: DashboardActions,
  ) {
    if (!definitions) return;
    const classes = Reflect.getMetadata(DASHBOARD_CLASSES, element.constructor);
    const warn = (message: string) => element.logger?.warn(message);
    for (const [name, definition] of Object.entries(definitions)) {
      const key = definition.propertyKey || name;
      const path = dashboardPath(source, name);
      let dashboard = element[key];
      if (!dashboard) {
        const dashboardClass = classes?.[key];
        if (!dashboardClass) continue;
        dashboard = new dashboardClass();
        element[key] = dashboard;
      }
      const widgets = definition.widgets || [];
      const container: DashboardContainer | undefined = Reflect.getMetadata(
        DASHBOARD_CONTAINER,
        dashboard.constructor.prototype,
      );
      const shows = (id: string) =>
        !visibility || visibility.shows(source, path, id);
      let runtime: DashboardRuntime | undefined = dashboard[DASHBOARD_CONTEXT];
      if (!runtime) {
        runtime = new DashboardRuntime(
          path,
          definition.sections || [],
          new Set(widgets.map(w => w.id)),
          sink,
          warn,
          counters,
          shows,
          dashboard,
          actions,
        );
        dashboard[DASHBOARD_CONTEXT] = runtime;
      } else runtime.configure(path, sink, warn, counters, shows, actions);
      for (const widget of widgets) {
        let writer = dashboard[widget.id] as WidgetWriter | undefined;
        const silent = !shows(widget.id);
        if (!(writer instanceof WidgetWriter)) {
          writer = new WidgetWriter(widget, path, sink, warn, counters, silent);
          dashboard[widget.id] = writer;
        } else {
          (writer as { dashboard: string }).dashboard = path;
          writer.configure(sink, warn, counters, silent);
        }
        writer.configureActions(
          container?.actions?.[widget.id],
          dashboard,
          actions,
        );
      }
    }
  }
}
