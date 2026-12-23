import type {
  VariableMetadata,
  VariableMetadataRecord,
} from '../models/metadata/variable-metadata.js';
import type { decodeValues } from '../utils/decode-profile.js';
import { escapeValueRefs } from '../utils/value-refs.js';
import { SbError, SbValidationError } from './sb-error.js';

/** Why a worker's configuration was not changed: an SbError's `code` */
export enum ConfigChangeError {
  /** SyncBridge gives the element no way to: an older one, or a test's */
  NotSupported = 'CONFIG_CHANGE_NOT_SUPPORTED',
  /** Not a list its module marks as `managed`, or a field not in its `update` */
  NotAllowed = 'CONFIG_CHANGE_NOT_ALLOWED',
  /** The row or its values are not complete, or not valid: see its `issues` */
  Invalid = 'CONFIG_CHANGE_INVALID',
  /** The list holds as many rows as it may */
  Full = 'CONFIG_CHANGE_FULL',
  /** It could not be saved */
  Failed = 'CONFIG_CHANGE_FAILED',
}

/** The most rows a worker fills a `managed` list to that has no `maxOccurs` */
export const CONFIG_ROWS_MAX = 1000;

/**
 * A change of a worker's configuration, as plain data for the host. Its
 * values are as a profile holds them: a big integer as its digits, a text's
 * `${{` written `$${{` - so none is a reference
 */
export type ConfigChangeRequest =
  ConfigChangeRequest.Add | ConfigChangeRequest.Update;

export namespace ConfigChangeRequest {
  interface Base {
    /** The element's path, as in `components`: `hl7/parser`; '' the app's own */
    path: string;
    /** The list's name; one in a group by its dotted path: `lab.tests` */
    name: string;
  }

  export interface Add extends Base {
    op: 'add';
    /** The row, its defaults given */
    row: Record<string, any>;
  }

  export interface Update extends Base {
    op: 'update';
    /** The row's `unique` value */
    key: string | number;
    /** The fields to change, by name: null empties one */
    values: Record<string, any>;
  }
}

export interface AddConfigRowResult {
  /** Whether the row was added: false when one like it is there already */
  added: boolean;
}

export interface UpdateConfigRowResult {
  /** Whether the row is there: none is made when it is not */
  found: boolean;
  /** Whether anything changed: false when it held the same values */
  updated: boolean;
}

export type ConfigChangeResult = AddConfigRowResult | UpdateConfigRowResult;

/** Changes the worker's saved configuration: the host's part */
export type ConfigChanger = (
  request: ConfigChangeRequest,
) => Promise<ConfigChangeResult>;

/** What an element changes its lists with: given by AppFactory on every update */
export const CONFIG_ROWS_CONTEXT = Symbol.for('CONFIG_ROWS_CONTEXT');

export interface ConfigRowsContext {
  path: string;
  /** Its settings, as its slot overrides them */
  variables?: VariableMetadataRecord;
  change?: ConfigChanger;
  /** Its worker's own: `common`'s decoder, not imported by the elements */
  decode: typeof decodeValues;
}

/** What is wrong with a setting marked `managed`, by its dotted path */
export interface ManagedIssue {
  name: string;
  message: string;
}

/**
 * What is wrong with the `managed` settings of an element: each is a list
 * of groups its worker takes in as it runs, its `unique` a required text or
 * number of the row, its `update` other fields of it, none a secret
 */
export function managedIssues(
  variables: VariableMetadataRecord | undefined,
): ManagedIssue[] {
  const issues: ManagedIssue[] = [];
  const walk = (
    record: VariableMetadataRecord | undefined,
    at: string,
    live: boolean | undefined,
    inList: boolean,
  ) => {
    for (const [key, v] of Object.entries<VariableMetadata>(record || {})) {
      if (!v) continue;
      const name = at + key;
      const isLive = live ?? v.hotPlug === true;
      if (v.managed) {
        const message = inList
          ? 'it is within a list: only a list of the element itself is'
          : managedProblem(v, isLive);
        if (message)
          issues.push({ name, message: `"${name}" is managed: ${message}` });
      }
      walk(v.variables, `${name}.`, isLive, inList || !!v.isArray);
    }
  };
  walk(variables, '', undefined, false);
  return issues;
}

/**
 * What keeps a `managed` setting from being one. `live`: whether its
 * outermost setting is `hotPlug`, as a running worker takes in changes by it
 */
function managedProblem(
  v: VariableMetadata,
  live: boolean,
): string | undefined {
  if (v.type !== 'nested' || !v.isArray || !v.variables)
    return 'it needs to be a list of groups (variables, isArray)';
  if (!live)
    return 'it needs hotPlug, on itself or, in a group, on its outermost group';
  const unique = v.managed?.unique;
  const field =
    unique && Object.hasOwn(v.variables, unique)
      ? (v.variables[unique] as VariableMetadata)
      : undefined;
  if (!field) return `its unique, "${unique ?? ''}", is not a field of its row`;
  if (!['string', 'number', 'integer'].includes(field.type!) || field.isArray)
    return `its unique, "${unique}", needs to be a text or a number`;
  if (!field.required) return `its unique, "${unique}", needs to be required`;
  for (const name of v.managed?.update || []) {
    const told = `its update names "${name}", `;
    if (name === unique) return `${told}which tells the row apart`;
    if (!Object.hasOwn(v.variables, name))
      return `${told}which is not a field of its row`;
    if (holdsSecret(v.variables[name])) return `${told}which holds a secret`;
  }
}

/** Whether a setting is a secret, or a group with one: kept sealed */
function holdsSecret(v: VariableMetadata | undefined): boolean {
  return (
    v?.type === 'secret' || Object.values(v?.variables || {}).some(holdsSecret)
  );
}

/** The setting at a dotted path, and whether changes of it apply live */
function settingAt(
  variables: VariableMetadataRecord | undefined,
  name: string,
): { setting: VariableMetadata; live: boolean } | undefined {
  let record = variables;
  let live: boolean | undefined;
  const parts = name.split('.');
  for (const [i, part] of parts.entries()) {
    if (!record || !Object.hasOwn(record, part)) return;
    const v = record[part] as VariableMetadata;
    if (!v || v.ignored) return;
    live ??= v.hotPlug === true;
    if (i === parts.length - 1) return { setting: v, live };
    if (v.type !== 'nested' || v.isArray) return;
    record = v.variables;
  }
}

/** Checks a row for an element's own list, and hands it to the host */
export async function addConfigRow(
  context: ConfigRowsContext | undefined,
  name: string,
  row: object,
): Promise<AddConfigRowResult> {
  const setting = managedList(context, name);
  const { unique } = setting.managed!;
  const given = asRecord(row, `The row for "${name}"`);
  const values = decodeFields(
    context!,
    setting.variables!,
    given,
    `The row for "${name}"`,
  );
  /* Its own, not a default: every row without one would be the same */
  if (given[unique] == null || isBlank(values[unique]))
    throw invalid(`The row for "${name}"`, [
      { message: 'A value is required', location: unique },
    ]);
  const r: Partial<AddConfigRowResult> = await change(context!, {
    op: 'add',
    path: context!.path,
    name,
    row: asWritten(values),
  });
  return { added: r?.added === true };
}

/** Checks the values for a row of an element's own list, and hands them on */
export async function updateConfigRow(
  context: ConfigRowsContext | undefined,
  name: string,
  key: string | number,
  values: object,
): Promise<UpdateConfigRowResult> {
  const { managed, variables } = managedList(context, name);
  const { unique, update } = managed!;
  const what = `The change of a row of "${name}"`;
  const given = Object.fromEntries(
    Object.entries(asRecord(values, what)).filter(([, v]) => v !== undefined),
  );
  for (const field of Object.keys(given))
    if (
      !update?.includes(field) ||
      (variables![field] as VariableMetadata).ignored
    )
      throw refusal(
        ConfigChangeError.NotAllowed,
        `"${field}" is not a field of "${name}" its worker may change`,
      );
  /* By the row's own type: 5 and "5" name the same one */
  const row =
    key == null
      ? {}
      : decodeFields(
          context!,
          { [unique]: variables![unique] },
          { [unique]: key },
          `The key of a row of "${name}"`,
        );
  if (isBlank(row[unique]))
    throw invalid(`The key of a row of "${name}"`, [
      { message: 'A value is required', location: unique },
    ]);
  const emptied = Object.keys(given).filter(field => given[field] === null);
  const required = emptied.filter(
    field => (variables![field] as VariableMetadata).required,
  );
  if (required.length)
    throw invalid(
      what,
      required.map(location => ({
        message: 'It is required, and cannot be emptied',
        location,
      })),
    );
  const filled = Object.keys(given).filter(field => given[field] !== null);
  const decoded = decodeFields(
    context!,
    Object.fromEntries(filled.map(field => [field, variables![field]])),
    given,
    what,
  );
  const r: Partial<UpdateConfigRowResult> = await change(context!, {
    op: 'update',
    path: context!.path,
    name,
    key: asWritten(row)[unique],
    values: {
      ...asWritten(decoded),
      ...Object.fromEntries(emptied.map(field => [field, null])),
    },
  });
  return { found: r?.found === true, updated: r?.updated === true };
}

/** An element's own list its worker may change, else refused */
function managedList(
  context: ConfigRowsContext | undefined,
  name: string,
): VariableMetadata {
  if (!context)
    throw refusal(
      ConfigChangeError.NotSupported,
      'The configuration cannot be changed from here',
    );
  const at = settingAt(context.variables, String(name));
  if (!at?.setting.managed)
    throw refusal(
      ConfigChangeError.NotAllowed,
      `"${name}" is not a managed list of the element`,
    );
  /* A slot may have changed what its class defines */
  const problem = managedProblem(at.setting, at.live);
  if (problem)
    throw refusal(
      ConfigChangeError.NotAllowed,
      `"${name}" is managed: ${problem}`,
    );
  return at.setting;
}

/** Hands a change to the host: its refusal by its code, any other as failed */
async function change(
  context: ConfigRowsContext,
  request: ConfigChangeRequest,
): Promise<any> {
  if (!context.change)
    throw refusal(
      ConfigChangeError.NotSupported,
      'This SyncBridge does not let a worker change its configuration',
    );
  try {
    return await context.change(request);
  } catch (e: any) {
    const known = Object.values<unknown>(ConfigChangeError).includes(e?.code);
    throw refusal(
      known ? e.code : ConfigChangeError.Failed,
      e instanceof Error || e?.message ? e.message : String(e),
    );
  }
}

/** Values decoded as a profile's are, or what is wrong with them thrown */
function decodeFields(
  context: ConfigRowsContext,
  variables: VariableMetadataRecord,
  values: Record<string, any>,
  what: string,
): Record<string, any> {
  const r = context.decode(variables, values);
  if (r.result) return r.values;
  throw invalid(
    what,
    r.issues
      .filter(i => i.severity !== 'warning' && i.severity !== 'info')
      .map(i => ({ message: i.message, location: String(i.location ?? '') })),
  );
}

function asRecord(value: unknown, what: string): Record<string, any> {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw invalid(what, [{ message: 'It is an object, by field' }]);
  return value;
}

function isBlank(value: unknown): boolean {
  return value == null || String(value).trim() === '';
}

/** Values as a profile holds them: plain data, none of its texts a reference */
function asWritten(values: Record<string, any>): Record<string, any> {
  return escapeValueRefs(
    JSON.parse(
      JSON.stringify(values, (_, v) => (typeof v === 'bigint' ? String(v) : v)),
    ),
  );
}

function invalid(
  what: string,
  issues: { message: string; location?: string }[],
) {
  return new SbValidationError(
    `${what} is not valid: ` +
      issues
        .map(i => (i.location ? `${i.location}: ${i.message}` : i.message))
        .join('; '),
    { code: ConfigChangeError.Invalid, issues } as any,
  );
}

function refusal(code: ConfigChangeError, message: string) {
  return new SbError(message, { code });
}
