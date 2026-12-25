import 'reflect-metadata';
import type { Type } from 'ts-gems';
import { DASHBOARD_CONTAINER } from '../constants.js';
import {
  type DataKind,
  WidgetDataMetadata,
  WidgetMetadata,
  WidgetSize,
} from '../models/index.js';
import type { LocalizedText } from '../registry/localized-text.js';

/**
 * Defines a widget of a dashboard class (a DashboardBase), assigned to the
 * decorated property - declared `declare readonly` so a class field does
 * not overwrite it. The property holds the widget's data, written as the
 * worker runs:
 *
 * ```ts
 * class OperationsDashboard extends DashboardBase {
 *   @Widget.Stat({ title: 'Queue', unit: 'messages', section: 'queue' })
 *   declare readonly queue: Widget.Stat;
 * }
 * // in the app
 * this.operations.queue.set(42);
 * ```
 *
 * `Widget.Stat`, `Status`, `Chart`, `Feed`, `Table` and `Cards` define the
 * core types; `@Widget('<plugin>.<name>@1', { data, properties })` a type a
 * plugin registers. Widgets are drawn in the order they are defined.
 */
export function Widget(
  definitionOrType: Widget.Definition<any> | string,
  options?: Widget.CustomOptions,
) {
  const definition =
    typeof definitionOrType === 'string'
      ? Widget.custom(definitionOrType, options!)
      : definitionOrType;
  return function (target: Object, propertyKey: string | symbol) {
    if (typeof propertyKey !== 'string')
      throw new TypeError('Property key must be a string');
    const container = ownContainer(target);
    container.widgets[propertyKey] = widgetMetadataOf(propertyKey, definition);
    /* Its actions with their functions: kept apart from its metadata, which
     * is written to the manifest. Its base's go with the base's widget */
    const actions = { ...container.actions };
    delete actions[propertyKey];
    if (definition.actions?.length) actions[propertyKey] = definition.actions;
    if (Object.keys(actions).length) container.actions = actions;
    else delete container.actions;
  };
}

/** A dashboard class' own definitions, its base class' copied in */
export interface DashboardContainer {
  sections?: {
    id: string;
    title?: LocalizedText;
    description?: LocalizedText;
    dynamic?: boolean;
  }[];
  /** By id, in the order defined */
  widgets: Record<string, WidgetMetadata>;
  /** Its cards' actions as the class gives them, by widget id */
  actions?: Record<string, readonly Widget.CardAction<any>[]>;
}

/** The container on a dashboard class' prototype, made its own */
export function ownContainer(prototype: Object): DashboardContainer {
  if (Reflect.hasOwnMetadata(DASHBOARD_CONTAINER, prototype))
    return Reflect.getOwnMetadata(DASHBOARD_CONTAINER, prototype);
  const base: DashboardContainer | undefined = Reflect.getMetadata(
    DASHBOARD_CONTAINER,
    Object.getPrototypeOf(prototype),
  );
  const own: DashboardContainer = {
    ...(base?.sections ? { sections: [...base.sections] } : {}),
    widgets: { ...base?.widgets },
    ...(base?.actions ? { actions: { ...base.actions } } : {}),
  };
  Reflect.defineMetadata(DASHBOARD_CONTAINER, own, prototype);
  return own;
}

/** A widget's metadata from its definition and its id */
export function widgetMetadataOf(
  id: string,
  definition: Widget.Definition<any>,
): WidgetMetadata {
  /* Not the actions as given: they hold functions */
  const { size, data, ...rest } = definition;
  delete rest.actions;
  return new WidgetMetadata({
    ...rest,
    id,
    ...(size ? { size: new WidgetSize(size) } : {}),
    data: new WidgetDataMetadata(data),
  });
}

/**
 * The kinds a widget's data may be. Not among the models: the models'
 * document takes every export there for a type
 */
export const DATA_KINDS: readonly DataKind[] = [
  'value',
  'series',
  'table',
  'feed',
];

/**
 * The tones a worker gives what it writes: how the web UI colors it. A
 * tone the web UI does not know is drawn neutral
 */
export const WIDGET_TONES: readonly Widget.Tone[] = [
  'muted',
  'ok',
  'info',
  'accent',
  'warning',
  'error',
];

/**
 * The colors a template's value can be drawn in, apart from its tone: the
 * web UI's palette, read in light and dark
 */
export const WIDGET_COLORS: readonly Widget.Color[] = [
  'green',
  'teal',
  'blue',
  'indigo',
  'yellow',
  'orange',
  'red',
  'pink',
  'fuchsia',
];

const ACTION_BINDING = /^row\.[A-Za-z0-9_-]+$/;

/** How a widget, a row or a row's field draws attention, until cleared */
export const WIDGET_ATTENTIONS: readonly Widget.Attention[] = [
  'highlight',
  'pulse',
];

/** '30s', '15m', '1h', '1d' or seconds, in seconds */
export function windowSeconds(window: number | string): number {
  if (typeof window === 'number') return window;
  const m = /^(\d+(?:\.\d+)?)\s*(s|m|h|d)$/.exec(window.trim());
  if (!m) throw new TypeError(`Not a window: "${window}" (e.g. 30s, 15m, 1h)`);
  const unit = { s: 1, m: 60, h: 3600, d: 86400 }[
    m[2] as 's' | 'm' | 'h' | 'd'
  ];
  return Number(m[1]) * unit;
}

const omitUndefined = <T extends object>(o: T): T =>
  Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;

export namespace Widget {
  /**
   * A widget's definition, without its id: what `@Widget` takes and what
   * `DashboardBase.define` takes as the worker runs. `H` is what its
   * property holds - how its data is written
   */
  export interface Definition<H> {
    type: string;
    title?: LocalizedText;
    description?: LocalizedText;
    section?: string;
    size?: Size;
    order?: number;
    position?: Position;
    properties?: Record<string, any>;
    data: {
      kind: DataKind;
      max?: number;
      window?: number;
      /** A series': count()'s interval, in seconds */
      interval?: number;
      series?: string[];
    };
    /** Its cards' actions, as given: `properties` tells their names, labels and icons */
    actions?: readonly CardAction<any>[];
    /** Only for the type: never set */
    readonly __holds?: H;
  }

  export interface Size {
    /** Columns, 1 to 4 */
    width?: number;
    /**
     * The columns it grows to where its row has room, up to 4: `width`
     * is then its least. Not given, it stays at `width`
     */
    maxWidth?: number;
    height?: 's' | 'm' | 'l';
  }

  /**
   * Where a widget may stand in its section. `flexible`: beside widgets
   * of its own height, so a row's cards end together - in `order` among
   * them. `fixed`: exactly where `order` puts it, a list beside a shorter
   * card fitted to that card's height and scrolled
   */
  export type Position = 'flexible' | 'fixed';

  /**
   * What every widget takes. A text - a title, a unit, a column's title -
   * is in the package's language, or by language
   * (`{ en: 'Rate', tr: 'Hız' }`); a class's widgets' texts are translated in locales/ too
   */
  export interface Options {
    title?: LocalizedText;
    description?: LocalizedText;
    /** One of its dashboard's sections (`@DashboardSections`) */
    section?: string;
    size?: Size;
    /**
     * Its place in its section, as CSS's `order`: lower first, 0 when not
     * given, widgets of the same order as they are written. `-1` puts one
     * before the rest, `1` after them
     */
    order?: number;
    /** See `Widget.Position`; `'flexible'` when not given */
    position?: Position;
  }

  /**
   * A color by thresholds: the higher the worse, unless `below`
   * @deprecated The worker gives a value its tone: `set(v, { tone })`
   */
  export interface Thresholds {
    warning?: number;
    error?: number;
    direction?: 'above' | 'below';
  }

  export type Format =
    'number' | 'percent' | 'bytes' | 'duration' | 'time' | 'text';

  export interface Column {
    /** The row's field */
    field: string;
    title?: LocalizedText;
    format?: Format;
    /** Relative width */
    width?: number;
    /** The row's field holding this value's tone */
    tone?: string;
    /** The row's field holding this value's hint */
    hint?: string;
  }

  /**
   * What a value tells by its color, not its meaning: muted, ok, info,
   * accent, warning, error. Drawn neutral where none is given
   */
  export type Tone = 'muted' | 'ok' | 'info' | 'accent' | 'warning' | 'error';

  /**
   * A value's own steady color, whatever it tells - a heart rate green, an
   * SpO2 blue, as a bedside monitor draws them. Its tone, when it has one,
   * is drawn over it
   */
  export type Color =
    | 'green'
    | 'teal'
    | 'blue'
    | 'indigo'
    | 'yellow'
    | 'orange'
    | 'red'
    | 'pink'
    | 'fuchsia';

  /**
   * highlight: a steady glow; pulse: a glow coming and going - steady
   * where the viewer asks for less motion
   */
  export type Attention = 'highlight' | 'pulse';

  /** What a value is written with, beside it */
  export interface SetOptions {
    tone?: Tone;
    /**
     * Why the value is what it is: shown by an (i) beside it, on hover,
     * focus or tap. Plain text, at most 500 characters, or by language -
     * each at most 500, 4 KB in all
     */
    hint?: LocalizedText;
  }

  export interface StatusSetOptions {
    text?: LocalizedText;
    hint?: LocalizedText;
  }

  /**
   * Draws attention to a widget, or ends it (`attention: null`). Lasts
   * until ended, or its duration: '3s', '2m', or seconds - 1 s to 24 h. A
   * later one for the same widget, row or field takes its place
   */
  export interface AttendOptions {
    attention: Attention | null;
    duration?: number | string;
  }

  /** To a row by its key, or to a row's field */
  export interface RowAttendOptions extends AttendOptions {
    key?: string;
    /** A row's field: the value it shows. Needs the row's key */
    field?: string;
  }

  export type StatusLevel = 'ok' | 'warning' | 'error' | 'unknown';

  export type Scalar = number | string | boolean | null;

  /**
   * A row's fields. A text may be told by language
   * (`{ en: 'No patient', tr: 'Hasta yok' }`): each viewer reads their own
   */
  export type Row = Record<string, Scalar | Date | LocalizedText | undefined>;

  /**
   * A template's node: the web UI's primitives, nothing of the app's code.
   * `value` binds what it shows: `row.<field>`, `prop.<name>`; `tone` its
   * tone, bound so or one of the tones; `color` its own color, bound so or
   * one of the colors; `hint` binds its hint
   */
  export interface TemplateNode {
    type:
      | 'text'
      | 'number'
      | 'badge'
      | 'light'
      | 'progress'
      | 'sparkline'
      | 'chart'
      | 'table'
      | 'stack'
      | 'grid'
      | 'divider';
    value?: string;
    label?: LocalizedText;
    unit?: LocalizedText;
    format?: Format;
    decimals?: number;
    /** @deprecated A tone bound: `tone: 'row.<field>'` */
    thresholds?: Thresholds;
    tone?: string;
    /**
     * A text's, a number's or a badge's own color - a light shows its
     * tone alone: one of
     * {@link Widget.Color}, or bound (`row.<field>`, `prop.<name>`). Its
     * tone, when set, wins over it, so an alarm still shows
     */
    color?: Color | (string & {});
    hint?: string;
    /**
     * Draws the node, its children with it, only while the field bound here
     * (`row.<field>`, `prop.<name>`; `data.<name>` in a plugin's type) has a
     * value. Undefined, null and '' are none; 0 and false are values: it
     * asks whether there is one, where a card action's `when` goes by true
     * or false. A stack or a grid with every child left out so is not drawn
     * either. Not given, or with an engine that does not know it, the node
     * is always drawn
     */
    ifValue?: string;
    columns?: number;
    direction?: 'row' | 'column';
    fields?: Column[];
    children?: TemplateNode[];
  }

  /* --- What a widget's property holds, by its data's kind --- */

  /** A value: a number, a text - by language or not -, a status */
  export interface Value<T = Scalar | LocalizedText> {
    /** Its value, its tone and hint with it: what is not given goes */
    set(value: T, options?: SetOptions): void;
    attend(options: AttendOptions): void;
  }

  /** Points in time, by series */
  export interface Series {
    /** A point of a series, now unless told when */
    point(series: string, value: number, at?: Date): void;
    /**
     * Adds to a series' count, kept in the worker: what it sums is written
     * as one point each interval (the widget's `interval`, default 1 s) -
     * 0 for an interval with none, once the series was counted. A busy
     * source counts each event and sends a point a second
     */
    count(series: string, amount?: number): void;
    /** A series' points, or all */
    clear(series?: string): void;
    attend(options: AttendOptions): void;
  }

  /** Rows by key */
  export interface Table<R extends Row = Row> {
    upsert(key: string, row: R): void;
    remove(key: string): void;
    replace(rows: Record<string, R> | { key: string; row: R }[]): void;
    clear(): void;
    /** To the widget, a row or a row's field: a row's goes with the row */
    attend(options: RowAttendOptions): void;
  }

  /** The newest rows */
  export interface Feed<R extends Row = Row> {
    append(row: R): void;
    clear(): void;
    attend(options: AttendOptions): void;
  }

  /* --- The core types --- */

  export type Stat = Value<number | LocalizedText | null>;
  export interface Status {
    set(status: StatusLevel, text?: string | StatusSetOptions): void;
    attend(options: AttendOptions): void;
  }
  export type Chart = Series;
  export interface Cards<R extends Row = Row> extends Table<R> {
    /**
     * Registers what an action of its cards does (`actions`); a later one
     * for the same action takes its place. Until then the action is not
     * offered. Returns what removes it
     */
    onAction(name: string, handler: ActionHandler<R>): () => void;
    /**
     * Asks each action's `when` again - of a row, or of all - when it looks
     * at more than the row and that changed. A row written asks by itself
     */
    refreshActions(key?: string): void;
  }

  /* --- A card's actions --- */

  /** An action a card offers its user: the worker runs it */
  export interface CardAction<R extends Row = Row> {
    /** Its name on the widget: letters, digits, _ and - */
    name: string;
    label: LocalizedText;
    /** A name of the web UI's icon set: one not known draws none */
    icon?: string;
    /**
     * Whether a card has it: a row's field (`row.<field>`), or a function,
     * run in the worker as the row is written and again as the action is
     * run. It answers at once, not with a promise; one that throws offers
     * no action. Not given, every card has it
     */
    when?: `row.${string}` | ((context: ActionContext<R>) => boolean);
  }

  export interface ActionContext<R extends Row = Row> {
    key: string;
    /** The row as the app wrote it */
    row: R;
    /** The dashboard the widget is in */
    dashboard: any;
  }

  /** Who ran an action */
  export interface ActionUser {
    name: string;
  }

  /** An action run on a row */
  export interface ActionRun<R extends Row = Row> {
    key: string;
    /** The row as the app last wrote it; not changed while it runs */
    row: R;
    user: ActionUser;
    /** The run's id */
    id: string;
    /** Asks the user who ran it */
    ask: Ask;
  }

  export interface ActionResult {
    /** Told to the user: at most 500 characters in each language */
    message?: LocalizedText;
  }

  /** What an action does; an error it throws is told the user by its message */
  export type ActionHandler<R extends Row = Row> = (
    run: ActionRun<R>,
  ) => ActionResult | void | Promise<ActionResult | void>;

  export interface AskOptions {
    title?: LocalizedText;
    /** Shown over the fields: why what was given before was not taken */
    error?: LocalizedText;
  }

  export interface AskInputOptions<T> extends AskOptions {
    /**
     * The fields asked for: a class of `@DefineVariable`s, their labels by
     * language in the code. No secret, no list of groups; a variable
     * with an `enumSource` only with its `choices`
     */
    input: Type<T>;
    /** What the fields open with */
    values?: Partial<T>;
    /** Fields' choices as it runs, at most 1000 each: the answer is one's value */
    choices?: { [K in keyof T]?: readonly AskChoice[] };
  }

  export type AskChoice =
    | string
    | number
    | boolean
    | { value: string | number | boolean; label?: LocalizedText };

  /**
   * Asks the user who ran the action, one thing at a time: the fields'
   * values, checked by their variables - or true, where no `input` is
   * given: a yes or no question. Undefined when the user gave up or did
   * not answer in time, or the worker stops
   */
  export interface Ask {
    <T>(options: AskInputOptions<T>): Promise<T | undefined>;
    (options?: AskOptions): Promise<true | undefined>;
  }
  export type Gauge = Value<number | null>;
  export type Progress = Value<number | null>;
  /** A row per category, its key the category's */
  export interface Category extends Row {
    /** Its name shown: the key unless given */
    label?: LocalizedText;
    value: number | null;
    tone?: Tone;
    hint?: LocalizedText;
  }
  export type Bars = Table<Category>;
  export type Pie = Table<Category>;

  export interface StatOptions extends Options {
    unit?: LocalizedText;
    format?: Format;
    decimals?: number;
    /** @deprecated The worker gives a value its tone: `set(v, { tone })` */
    thresholds?: Thresholds;
  }

  export interface ChartOptions extends Options {
    /** Its lines, by name */
    series: string[];
    /** Its lines' names shown, by series; default the series' names */
    labels?: Record<string, LocalizedText>;
    /** How far back it shows: '15m', '1h', or seconds */
    window?: number | string;
    /**
     * What `count()` sums is written as a point each interval: '1s',
     * '5s', '1m', or seconds - default 1 s, at least 1 s, at most 1 h.
     * The chart then shows its points times its interval
     */
    interval?: number | string;
    /**
     * At most this many points per series - the oldest goes as one comes:
     * default 200, at most 1000
     */
    points?: number;
    unit?: LocalizedText;
    /** The axis' bounds */
    min?: number;
    max?: number;
    /**
     * line (default); area, filled under; bar, a bar a point; stacked,
     * the series' areas one on another - a total and its parts
     */
    style?: 'line' | 'area' | 'bar' | 'stacked';
  }

  /** A value against its bounds: how full, how far */
  export interface GaugeOptions extends Options {
    /** Default 0 */
    min?: number;
    max: number;
    unit?: LocalizedText;
    format?: Format;
    decimals?: number;
    /** @deprecated The worker gives a value its tone: `set(v, { tone })` */
    thresholds?: Thresholds;
  }

  /** Categories compared, each a row */
  export interface CategoryOptions extends Options {
    unit?: LocalizedText;
    format?: Format;
    decimals?: number;
    /** At most this many categories */
    max?: number;
  }

  export interface PieOptions extends CategoryOptions {
    /** A ring, the total in its middle (default), or a full pie */
    donut?: boolean;
  }

  export interface ListOptions extends Options {
    columns: Column[];
    /** The row's field holding the row's tone */
    rowTone?: string;
    /** The row's field holding the row's hint */
    rowHint?: string;
    /** At most this many rows */
    max?: number;
  }

  export interface CardsOptions<R extends Row = Row> extends Options {
    /** One card's look; its `row.<field>`s are the row's */
    template: TemplateNode;
    /**
     * A card's least width: s (default), m or l - a card of several values
     * side by side needs room. As many as fit go on a row, each widened
     * to fill it
     */
    cardWidth?: 's' | 'm' | 'l';
    /**
     * The cards' theme: default, the viewer's; light or dark, that one
     * whatever the viewer's - dark as a bedside monitor's screen
     */
    surface?: 'default' | 'light' | 'dark';
    /** A card's tone, a light on it, bound: `row.<field>` */
    cardTone?: string;
    /**
     * A card's ground: a tone, or a color as `#rrggbb` - one for every
     * card, or each card's bound: `row.<field>`, the field holding
     * either. Choose one clearly dark or clearly light: on one between,
     * not every tone can be read
     */
    cardColor?: Tone | (string & {});
    /** A card's hint, bound: `row.<field>` */
    cardHint?: string;
    /**
     * What the user can do with a card, from its menu: at most 10. What
     * each does is registered as the app starts: `cards.onAction(name, ...)`
     */
    actions?: readonly CardAction<R>[];
    /** At most this many cards */
    max?: number;
  }

  export interface CustomOptions extends Options {
    data: {
      kind: DataKind;
      max?: number;
      window?: number | string;
      interval?: number | string;
      series?: string[];
    };
    properties?: Record<string, any>;
  }

  /* --- Definitions, for @Widget and for DashboardBase.define --- */

  const base = (o: Options) =>
    omitUndefined({
      title: o.title,
      description: o.description,
      section: o.section,
      size: o.size,
      order: o.order,
      position: o.position,
    });

  /** A number or a short text, its unit, in the tone it is given */
  export function stat(o: StatOptions = {}): Definition<Stat> {
    return {
      ...base(o),
      type: 'core.stat@1',
      properties: omitUndefined({
        unit: o.unit,
        format: o.format,
        decimals: o.decimals,
        thresholds: o.thresholds,
      }),
      data: { kind: 'value' },
    };
  }

  /** A status light with its text */
  export function status(o: Options = {}): Definition<Status> {
    return { ...base(o), type: 'core.status@1', data: { kind: 'value' } };
  }

  /** Series over time: lines, areas, bars, or stacked areas */
  export function chart(o: ChartOptions): Definition<Chart> {
    return {
      ...base(o),
      type: 'core.chart@1',
      properties: omitUndefined({
        unit: o.unit,
        min: o.min,
        max: o.max,
        style: o.style,
        labels: o.labels,
      }),
      data: omitUndefined({
        kind: 'series' as const,
        series: o.series,
        max: o.points,
        window: o.window != null ? windowSeconds(o.window) : undefined,
        interval: o.interval != null ? windowSeconds(o.interval) : undefined,
      }),
    };
  }

  const list = (o: ListOptions) =>
    omitUndefined({
      columns: o.columns,
      rowTone: o.rowTone,
      rowHint: o.rowHint,
    });

  /** The newest rows under columns: a log of events, messages */
  export function feed<R extends Row = Row>(
    o: ListOptions,
  ): Definition<Feed<R>> {
    return {
      ...base(o),
      type: 'core.list@1',
      properties: list(o),
      data: omitUndefined({ kind: 'feed' as const, max: o.max }),
    };
  }

  /** Rows by key under columns: connections, devices */
  export function table<R extends Row = Row>(
    o: ListOptions,
  ): Definition<Table<R>> {
    return {
      ...base(o),
      type: 'core.list@1',
      properties: list(o),
      data: omitUndefined({ kind: 'table' as const, max: o.max }),
    };
  }

  /** A card per row: a device's card, kept by its key */
  export function cards<R extends Row = Row>(
    o: CardsOptions<R>,
  ): Definition<Cards<R>> {
    const actions = o.actions?.length ? o.actions : undefined;
    for (const { name, when } of actions || [])
      if (
        when != null &&
        typeof when !== 'function' &&
        !(typeof when === 'string' && ACTION_BINDING.test(when))
      )
        throw new TypeError(
          `The action "${name}": its when is a function or binds row.<field>`,
        );
    return {
      ...base(o),
      type: 'core.card@1',
      properties: omitUndefined({
        template: o.template,
        cardWidth: o.cardWidth,
        surface: o.surface,
        cardTone: o.cardTone,
        cardColor: o.cardColor,
        cardHint: o.cardHint,
        actions: actions?.map(a =>
          omitUndefined({ name: a.name, label: a.label, icon: a.icon }),
        ),
      }),
      data: omitUndefined({ kind: 'table' as const, max: o.max }),
      ...(actions ? { actions } : {}),
    };
  }

  const bounded = (o: GaugeOptions) =>
    omitUndefined({
      min: o.min,
      max: o.max,
      unit: o.unit,
      format: o.format,
      decimals: o.decimals,
      thresholds: o.thresholds,
    });

  /** A dial between its bounds: fill, load, a queue against its capacity */
  export function gauge(o: GaugeOptions): Definition<Gauge> {
    return {
      ...base(o),
      type: 'core.gauge@1',
      properties: bounded(o),
      data: { kind: 'value' },
    };
  }

  /** A bar between its bounds: the same as a gauge, in less room */
  export function progress(o: GaugeOptions): Definition<Progress> {
    return {
      ...base(o),
      type: 'core.progress@1',
      properties: bounded(o),
      data: { kind: 'value' },
    };
  }

  const categories = (o: CategoryOptions) =>
    omitUndefined({ unit: o.unit, format: o.format, decimals: o.decimals });

  /** Categories as bars, largest first: messages per device */
  export function bars(o: CategoryOptions = {}): Definition<Bars> {
    return {
      ...base(o),
      type: 'core.bars@1',
      properties: categories(o),
      data: omitUndefined({ kind: 'table' as const, max: o.max }),
    };
  }

  /** Categories as shares of a whole: message types */
  export function pie(o: PieOptions = {}): Definition<Pie> {
    return {
      ...base(o),
      type: 'core.pie@1',
      properties: omitUndefined({ ...categories(o), donut: o.donut }),
      data: omitUndefined({ kind: 'table' as const, max: o.max }),
    };
  }

  /** A type a plugin registers: its data's kind and its properties */
  export function custom<H = unknown>(
    type: string,
    o: CustomOptions,
  ): Definition<H> {
    const { data, properties, ...rest } = o;
    return {
      ...base(rest),
      type,
      ...(properties ? { properties } : {}),
      data: omitUndefined({
        ...data,
        window: data.window != null ? windowSeconds(data.window) : undefined,
        interval:
          data.interval != null ? windowSeconds(data.interval) : undefined,
      }),
    };
  }

  /* --- The decorators of the core types --- */

  export const Stat = (o: StatOptions = {}) => Widget(stat(o));
  export const Status = (o: Options = {}) => Widget(status(o));
  export const Chart = (o: ChartOptions) => Widget(chart(o));
  export const Feed = (o: ListOptions) => Widget(feed(o));
  export const Table = (o: ListOptions) => Widget(table(o));
  export const Cards = <R extends Row = Row>(o: CardsOptions<R>) =>
    Widget(cards(o));
  export const Gauge = (o: GaugeOptions) => Widget(gauge(o));
  export const Progress = (o: GaugeOptions) => Widget(progress(o));
  export const Bars = (o: CategoryOptions = {}) => Widget(bars(o));
  export const Pie = (o: PieOptions = {}) => Widget(pie(o));
}
