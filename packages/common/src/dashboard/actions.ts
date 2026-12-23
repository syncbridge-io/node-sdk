import type { Type } from 'ts-gems';
import { SbError } from '../classes/sb-error.js';
import type { Widget } from '../decorators/widget.decorator.js';
import type {
  VariableMetadata,
  VariableMetadataRecord,
} from '../models/index.js';
import {
  type LocalizedText,
  localizedTextProblems,
} from '../registry/localized-text.js';
import { decodeValues } from '../utils/decode-profile.js';
import {
  normalizeVariablesMetadata,
  readVariables,
} from '../utils/normalize-metadata.js';
import { DASHBOARD_LIMITS } from './limits.js';
import { copyText, isShortText } from './texts.js';
import type { WidgetWriter } from './widget-writer.js';

/** Why an action was not done: its SbError's code */
export enum DashboardActionError {
  /** The worker does not run: before its start, or as it stops */
  NotRunning = 'DASHBOARD_ACTION_NOT_RUNNING',
  /** The widget has no such action, or the app no handler for it */
  NotFound = 'DASHBOARD_ACTION_NOT_FOUND',
  /** The row is gone */
  RowGone = 'DASHBOARD_ACTION_ROW_GONE',
  /** The row no longer has the action: its `when` */
  NotOffered = 'DASHBOARD_ACTION_NOT_OFFERED',
  /** It runs for that row already */
  Running = 'DASHBOARD_ACTION_RUNNING',
  /** Its handler failed: the message is the handler's error's */
  Failed = 'DASHBOARD_ACTION_FAILED',
}

/** An action to be run on a row, for a user */
export interface DashboardActionRequest {
  /** The widget's own path: `ops/beds`, a component's `io/device/beds` */
  widget: string;
  action: string;
  /** The row's key */
  key: string;
  user: Widget.ActionUser;
  /** The run's id */
  id: string;
}

/** What an action's handler asks of its user, as plain data */
export interface DashboardAskRequest {
  title?: LocalizedText;
  /** The handler's own text, shown over the fields */
  error?: LocalizedText;
  /** The fields asked for; none, a yes or no question */
  variables?: VariableMetadataRecord;
  /** What the fields open with */
  values?: Record<string, any>;
  /** Fields' choices, by field: the answer is a choice's value */
  choices?: Record<string, DashboardAskChoice[]>;
  /** What was wrong with the answer before, `values` holding it */
  issues?: DashboardAskIssue[];
}

export interface DashboardAskChoice {
  value: string | number | boolean;
  label?: LocalizedText;
}

export interface DashboardAskIssue {
  /** The field, one within a group by its dotted path; a list's as a whole */
  field: string;
  message: string;
}

/**
 * Asks the user who ran an action: their answer - the fields' values, or
 * true where none is asked for - or nothing when they gave up
 */
export type DashboardAsk = (request: DashboardAskRequest) => Promise<unknown>;

/**
 * A widget's actions as its worker runs: its last rows, the handlers its
 * app registered, and which actions each row has. An action with no
 * handler is not offered
 */
export class CardActions {
  /** Its rows as the app wrote them, oldest first */
  readonly rows = new Map<
    string,
    { row: Record<string, any>; actions: string[] }
  >();
  readonly handlers = new Map<string, Widget.ActionHandler<any>>();

  constructor(
    readonly declared: readonly Widget.CardAction<any>[],
    /** The dashboard it is in: given to each `when` */
    readonly dashboard: unknown,
    /** At most this many rows, as the engine keeps them */
    readonly max: number,
    /** Tells an action's `when` that failed, once an action */
    protected _failed: (action: string, why: string) => void,
  ) {}

  /** Keeps a row, the oldest going past the bound; returns its actions */
  put(key: string, row: Record<string, any>): string[] {
    const kept = { ...row };
    const actions = this._offered(key, kept);
    this.rows.set(key, { row: kept, actions });
    for (const oldest of this.rows.keys()) {
      if (this.rows.size <= this.max) break;
      this.rows.delete(oldest);
    }
    return actions;
  }

  /** Asks each `when` anew: the rows whose actions changed, or one's */
  refresh(key?: string): { key: string; actions: string[] }[] {
    const changed: { key: string; actions: string[] }[] = [];
    for (const k of key != null ? [key] : [...this.rows.keys()]) {
      const entry = this.rows.get(k);
      if (!entry) continue;
      const actions = this._offered(k, entry.row);
      if (
        actions.length === entry.actions.length &&
        actions.every((a, i) => a === entry.actions[i])
      )
        continue;
      entry.actions = actions;
      changed.push({ key: k, actions });
    }
    return changed;
  }

  protected _offered(key: string, row: Record<string, any>): string[] {
    return this.declared
      .filter(a => this.handlers.has(a.name) && this._holds(a, key, row))
      .map(a => a.name);
  }

  protected _holds(
    action: Widget.CardAction<any>,
    key: string,
    row: Record<string, any>,
  ): boolean {
    const { when } = action;
    if (when == null) return true;
    if (typeof when === 'string') return !!row[when.slice('row.'.length)];
    try {
      const holds: any = when({
        key,
        row: { ...row },
        dashboard: this.dashboard,
      });
      if (typeof holds?.then === 'function') {
        /* A promise is always truthy: it would offer the action always */
        Promise.resolve(holds).catch(() => undefined);
        throw new TypeError('it answers at once, not with a promise');
      }
      return !!holds;
    } catch (e) {
      this._failed(action.name, textOf(e));
      return false;
    }
  }
}

/**
 * The actions of a worker's cards (`Widget.CardsOptions.actions`), run on
 * its host's word: made by the runtime of a host that knows them. Without
 * it, no action is told of nor kept
 */
export class DashboardActions {
  protected _writers = new Set<WidgetWriter>();
  protected _open = false;
  /**
   * The runs going, by widget, action and row: kept here, as a widget
   * defined anew or a component put in anew does not end them
   */
  protected _running = new Set<string>();
  /** Ends the asks waiting for an answer */
  protected _asks = new Set<() => void>();

  /** The worker runs: actions are taken */
  open() {
    this._open = true;
  }

  /** The worker stops: none is taken, each ask waiting answered undefined */
  close() {
    this._open = false;
    for (const end of [...this._asks]) end();
  }

  /** A widget with actions, made or pointed at this */
  add(writer: WidgetWriter) {
    this._writers.add(writer);
  }

  delete(writer: WidgetWriter) {
    this._writers.delete(writer);
  }

  /** The widgets of a component taken away, and of its own */
  drop(component: string) {
    for (const w of this._writers)
      if (w.path.startsWith(component + '/')) this._writers.delete(w);
  }

  /**
   * Runs an action on a row: its `when` asked again, then its handler.
   * Refused, or failed, with an SbError of a DashboardActionError code
   */
  async run(
    request: DashboardActionRequest,
    options: { ask?: DashboardAsk } = {},
  ): Promise<Widget.ActionResult> {
    const { widget, action, key, user, id } = request;
    if (!this._open)
      throw refusal(DashboardActionError.NotRunning, 'The worker does not run');
    const writer = [...this._writers].find(w => w.path === widget && !w.silent);
    const actions = writer?.actions;
    const handler = actions?.handlers.get(action);
    if (!writer || !actions || !handler)
      throw refusal(
        DashboardActionError.NotFound,
        `Dashboard widget "${widget}" has no action "${action}"`,
      );
    if (!actions.rows.has(key))
      throw refusal(DashboardActionError.RowGone, 'The row is gone');
    /* Its answer told too, where it changed */
    writer.refreshActions(key);
    const entry = actions.rows.get(key);
    if (!entry) throw refusal(DashboardActionError.RowGone, 'The row is gone');
    if (!entry.actions.includes(action))
      throw refusal(
        DashboardActionError.NotOffered,
        `The row no longer has the action "${action}"`,
      );
    const run = `${widget}\0${action}\0${key}`;
    if (this._running.has(run))
      throw refusal(
        DashboardActionError.Running,
        `The action "${action}" runs for the row already`,
      );
    this._running.add(run);
    const asker = new Asker(options.ask, end => this._waitClosed(end));
    try {
      const result = await handler({
        key,
        row: { ...entry.row },
        user: { ...user },
        id,
        ask: asker.ask,
      });
      const message = result?.message;
      if (message == null || message === '') return {};
      if (isShortText(message)) return { message: copyText(message) };
      writer.tellOnce(
        `the message of its action "${action}" was dropped: it is a text of at most ${DASHBOARD_LIMITS.hintLength} characters, or text by language, ${DASHBOARD_LIMITS.itemBytes} bytes in all`,
      );
      return {};
    } catch (e) {
      throw new SbError(textOf(e), {
        code: DashboardActionError.Failed,
        cause: e instanceof Error ? e : undefined,
      });
    } finally {
      asker.ended = true;
      this._running.delete(run);
    }
  }

  /** Calls back as this closes, at once if it is; returns what forgets it */
  protected _waitClosed(end: () => void): () => void {
    if (!this._open) end();
    else this._asks.add(end);
    return () => this._asks.delete(end);
  }
}

/** One run's `ask` */
class Asker {
  ended = false;
  protected _asking = false;

  constructor(
    protected _ask: DashboardAsk | undefined,
    protected _waitClosed: (end: () => void) => () => void,
  ) {}

  readonly ask = (async (
    options: Partial<Widget.AskInputOptions<any>> = {},
  ) => {
    if (this.ended) throw new Error('An action asks its user while it runs');
    if (this._asking)
      throw new Error('An action asks its user one thing at a time');
    if (!this._ask) throw new Error('Nobody can be asked here');
    this._asking = true;
    try {
      const definitions = await inputVariables(options);
      let request = askRequest(options, definitions);
      for (;;) {
        const answer = await this._answer(request);
        if (answer == null || answer === false) return undefined;
        if (!definitions) return true;
        const checked = checkAnswer(definitions, request.choices, answer);
        if (checked.values) return checked.values;
        /* The browser checks first: seldom refused here, then asked again */
        request = {
          ...request,
          values: plainFields(definitions, answer),
          issues: checked.issues,
        };
      }
    } finally {
      this._asking = false;
    }
  }) as Widget.Ask;

  /** The user's answer; undefined once the worker stops */
  protected _answer(request: DashboardAskRequest): Promise<unknown> {
    return new Promise((resolve, reject) => {
      let closed = false;
      const forget = this._waitClosed(() => {
        closed = true;
        resolve(undefined);
      });
      if (closed) return;
      Promise.resolve()
        .then(() => this._ask!(request))
        .then(resolve, reject)
        .finally(forget);
    });
  }
}

/**
 * The variables of what a handler asks for, as they check its answer; a
 * mistake in them is the module's, thrown
 */
async function inputVariables({
  input,
  choices,
}: Partial<Widget.AskInputOptions<any>>): Promise<
  VariableMetadataRecord | undefined
> {
  const chosen = Object.keys(choices || {}).filter(k => choices![k] != null);
  if (!input) {
    if (chosen.length)
      throw new TypeError(
        `ask's choices are for "${chosen[0]}", which it has no input for`,
      );
    return;
  }
  const read =
    typeof input === 'function' ? readVariables(input as Type) : undefined;
  if (!read || !Object.keys(read).length)
    throw new TypeError("ask's input is a class with @DefineVariable fields");
  const variables = await normalizeVariablesMetadata(read);
  for (const field of chosen) {
    const variable = variables[field];
    if (!variable || variable.type === 'nested')
      throw new TypeError(
        `ask's choices are for "${field}", which is not a field of its input`,
      );
    /* Its choices are those given, not the ones it is defined with */
    delete variable.enumSource;
    delete variable.enumValues;
    if (variable.type === 'enum') variable.enumStrict = false;
  }
  refuseVariables(variables);
  return variables;
}

/** What a handler asks, as plain data for the host */
function askRequest(
  { title, error, values, choices }: Partial<Widget.AskInputOptions<any>>,
  variables: VariableMetadataRecord | undefined,
): DashboardAskRequest {
  const request: DashboardAskRequest = {};
  for (const [name, text] of Object.entries({ title, error })) {
    if (text == null || text === '') continue;
    const [problem] = localizedTextProblems(text, `ask's ${name}`);
    if (problem) throw new TypeError(problem);
    request[name as 'title' | 'error'] = copyText(text);
  }
  if (!variables) return request;
  request.variables = plain(variables);
  for (const [field, list] of Object.entries(choices || {}))
    if (list != null) (request.choices ??= {})[field] = choicesOf(field, list);
  const opens = plainFields(variables, values);
  if (Object.keys(opens).length) request.values = opens;
  return request;
}

function choicesOf(field: string, list: unknown): DashboardAskChoice[] {
  if (!Array.isArray(list))
    throw new TypeError(`ask's choices for "${field}" are a list`);
  if (list.length > DASHBOARD_LIMITS.askChoices)
    throw new TypeError(
      `ask's choices for "${field}" are at most ${DASHBOARD_LIMITS.askChoices}`,
    );
  return list.map(c => {
    const choice = c !== null && typeof c === 'object' ? c : { value: c };
    if (!['string', 'number', 'boolean'].includes(typeof choice.value))
      throw new TypeError(
        `ask's choices for "${field}" are texts, numbers or booleans, or { value, label }`,
      );
    if (choice.label == null || choice.label === '')
      return { value: choice.value };
    const [problem] = localizedTextProblems(
      choice.label,
      `The label of a choice for "${field}"`,
    );
    if (problem) throw new TypeError(problem);
    return { value: choice.value, label: copyText(choice.label) };
  });
}

/**
 * A secret is not asked for, nor what only a server's list could fill, nor
 * a list of groups: the web UI's window draws none
 */
function refuseVariables(variables: VariableMetadataRecord, at = '') {
  for (const [name, v] of Object.entries<VariableMetadata>(variables)) {
    if (v.type === 'secret')
      throw new TypeError(`ask takes no secret: "${at}${name}"`);
    if (v.enumSource)
      throw new TypeError(
        `ask needs choices for "${at}${name}": its values come from the server`,
      );
    if (v.type === 'nested' && v.isArray)
      throw new TypeError(
        `ask takes no list of groups: "${at}${name}"; a single group it does`,
      );
    if (v.variables) refuseVariables(v.variables, `${at}${name}.`);
  }
}

/** An answer by its variables and choices: its values, or what is wrong */
function checkAnswer(
  variables: VariableMetadataRecord,
  choicesBy: DashboardAskRequest['choices'],
  answer: unknown,
):
  | { values: Record<string, any>; issues?: undefined }
  | { values?: undefined; issues: DashboardAskIssue[] } {
  const r = decodeValues(variables, plainFields(variables, answer));
  if (!r.result)
    return {
      issues: r.issues
        .filter(i => i.severity !== 'warning' && i.severity !== 'info')
        .map(i => ({
          /* An item's is its list's field: the message tells which item */
          field: String(i.location ?? '')
            .replace(/\/<Array>.*$/, '')
            .replaceAll('/', '.'),
          message: i.message,
        })),
    };
  const issues: DashboardAskIssue[] = [];
  const { values } = r;
  for (const [field, choices] of Object.entries(choicesBy || {})) {
    const value = values[field];
    if (value == null) continue;
    const chosen = (Array.isArray(value) ? value : [value]).map(v =>
      choices.find(c => String(c.value) === String(v)),
    );
    if (chosen.includes(undefined))
      issues.push({ field, message: 'It is not one of the choices' });
    else {
      const own = chosen.map(c => c!.value);
      values[field] = Array.isArray(value) ? own : own[0];
    }
  }
  return issues.length ? { issues } : { values };
}

/** The variables' values as plain data: as they go to the host and back */
function plainFields(
  variables: VariableMetadataRecord,
  values: unknown,
): Record<string, any> {
  if (!values || typeof values !== 'object') return {};
  return plain(
    Object.fromEntries(
      Object.entries(values).filter(([k]) => Object.hasOwn(variables, k)),
    ),
  );
}

/** As JSON carries it: a big integer as its digits */
function plain<T>(value: T): T {
  return JSON.parse(
    JSON.stringify(value, (_, v) => (typeof v === 'bigint' ? String(v) : v)),
  );
}

function refusal(code: DashboardActionError, message: string) {
  return new SbError(message, { code });
}

function textOf(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}
