import {
  isAny,
  isBase64,
  isBigint,
  isBoolean,
  isDateString,
  isEmail,
  isHex,
  isNumber,
  isString,
  isTime,
  isURL,
  type Validator,
  validator,
  vg,
} from 'valgen';
import { SbValidationError } from '../classes/sb-error.js';
import { StackExecutor } from '../classes/stack-executor.js';
import { ZonedTime } from '../classes/zoned-time.js';
import {
  AppMetadata,
  ElementComponentMetadata,
  Profile,
  ProfileComponent,
  VariableMetadataRecord,
  VariableType,
} from '../models/index.js';
import { getModelsDocument } from '../models-document.js';
import {
  SECRET_PREFIX,
  secretDecryptor,
  secretEncryptor,
} from './encrypt-helpers.js';
import { materializeMetadataSilent } from './materialize-metadata.js';
import { parseSlotKey } from './slot-entries.js';
import { hasValueRef } from './value-refs.js';

export interface CodecOptions {
  setDefaultValues?: boolean;
  cryptoSecretKey?: string;
  /**
   * The profile's references not resolved yet (`${{ vars.NAME }}`, see
   * value-refs): a value holding one is kept as written, unchecked, of
   * whatever type its variable is - checked once resolved. A profile
   * edited or stored; never one a worker runs with.
   */
  unresolved?: boolean;
  /**
   * The version of a component the worker loads, by its uri - its
   * package's in the worker's plan: its values coded by that version's
   * settings (see materializeMetadata)
   */
  componentVersion?: (uri: string) => string | undefined;
}

/**
 * Decodes profile
 */
export function decodeProfile(
  profile: Profile,
  options?: CodecOptions,
): Profile {
  const r1 = decodeProfileSilent(profile, options);
  if (!r1.result) {
    const msg =
      'Worker profile decoding error.\n  ' +
      r1.issues
        .map(issue => `- ${issue.message}. Location: /${issue.location}`)
        .join('\n  ');
    r1.issues.forEach(issue => {
      if (issue instanceof SbValidationError) delete issue.stack;
    });
    throw new SbValidationError(msg, {
      workerId: profile.id,
      issues: r1.issues,
    });
  }
  return r1.profile;
}

export function decodeProfileSilent(
  profile: Profile,
  options?: CodecOptions,
):
  | {
      result: true;
      profile: Profile;
      metadata: AppMetadata;
      issues?: StackExecutor.Issue[];
    }
  | {
      result: false;
      issues: StackExecutor.Issue[];
    } {
  const modelsDocument = getModelsDocument();
  const r1 = materializeMetadataSilent(profile, {
    componentVersion: options?.componentVersion,
  });
  if (!r1.result) {
    return { result: false, issues: r1.issues };
  }
  const t = modelsDocument.node.getComplexType(Profile);
  const fn = t.generateCodec('decode');
  const out = fn(profile) as Profile;
  const stackExecutor = new StackExecutor();
  _codecProcessElement(stackExecutor, 'decode', r1.metadata, out, options);
  if (
    stackExecutor.issues.find(
      i => !(i.severity === 'warning' || i.severity === 'info'),
    )
  ) {
    return { result: false, issues: stackExecutor.issues };
  }
  return {
    result: true,
    profile: out,
    metadata: r1.metadata,
    issues: stackExecutor.issues,
  };
}

/**
 * Encodes profile
 */
export function encodeProfile(
  rawProfile: Profile,
  options?: CodecOptions,
): Profile {
  const r1 = encodeProfileSilent(rawProfile, options);
  if (!r1.result) {
    const msg =
      'Worker profile encoding error.\n  ' +
      r1.issues
        .map(issue => `- ${issue.message}. Location: /${issue.location}`)
        .join('\n  ');
    r1.issues.forEach(issue => {
      if (issue instanceof SbValidationError) delete issue.stack;
    });
    throw new SbValidationError(msg, {
      workerId: rawProfile.id,
      issues: r1.issues,
    });
  }
  return r1.profile;
}

/**
 * Encodes profile
 */
export function encodeProfileSilent(
  profile: Profile,
  options?: CodecOptions,
):
  | {
      result: true;
      profile: Profile;
      issues?: StackExecutor.Issue[];
    }
  | {
      result: false;
      issues: StackExecutor.Issue[];
    } {
  const modelsDocument = getModelsDocument();
  const r1 = materializeMetadataSilent(profile, {
    componentVersion: options?.componentVersion,
  });
  if (!r1.result) {
    return { result: false, issues: r1.issues };
  }
  const t = modelsDocument.node.getComplexType(Profile);
  const fn = t.generateCodec('encode', { coerce: true });
  const out = fn({
    id: profile.id,
    appUri: profile.appUri,
    displayName: profile.displayName,
    group: profile.group,
    description: profile.description,
    iconUrl: profile.iconUrl,
    settings: {
      autostart: profile.settings?.autostart ?? false,
      logs: profile.settings?.logs ?? {},
      ...profile.settings,
    },
    values: profile.values,
    ...(profile as any),
  }) as Profile;
  const stackExecutor = new StackExecutor();
  _codecProcessElement(stackExecutor, 'encode', r1.metadata, out, options);
  if (
    stackExecutor.issues.find(
      i => !(i.severity === 'warning' || i.severity === 'info'),
    )
  ) {
    return { result: false, issues: stackExecutor.issues };
  }
  return { result: true, profile: out, issues: stackExecutor.issues };
}

/**
 *
 */
function _codecProcessElement<T extends Profile | ProfileComponent>(
  stackExecutor: StackExecutor,
  codec: 'decode' | 'encode',
  metadata: AppMetadata | ElementComponentMetadata,
  profile: T,
  options?: CodecOptions,
): void {
  _checkLogTimes(stackExecutor, profile);
  if (codec === 'decode') _checkLogChannels(stackExecutor, metadata, profile);
  profile.values = profile.values || {};
  if (metadata.variables) {
    stackExecutor.execute('values', () => {
      _decodeVariables(stackExecutor, codec, metadata, profile, options);
    });
  } else delete profile.values;

  if (metadata.components) {
    stackExecutor.execute('components', () => {
      profile.components = profile.components || {};
      for (const [k, defComponent] of Object.entries(metadata.components!)) {
        if (!profile.components![k]) {
          /* A multiple slot as it is (abstract), its entries by their keys */
          const empty =
            !defComponent.multiple ||
            !Object.keys(profile.components!).some(
              key => parseSlotKey(key).slot === k && key !== k,
            );
          if (defComponent.required && empty) {
            stackExecutor.issues.push(
              new SbValidationError(`Component "${k}" is required`),
            );
          }
          continue;
        }
        stackExecutor.execute(k, () => {
          _codecProcessElement(
            stackExecutor,
            codec,
            defComponent,
            profile.components![k],
            options,
          );
        });
      }
    });
  } else delete profile?.components;
}

/**
 * Refuses a log channel's end that is not a time with its offset. An
 * error, unlike a name not known: taken as no end, the channel would fill
 * the disk it is limited for
 */
function _checkLogTimes(
  stackExecutor: StackExecutor,
  profile: Profile | ProfileComponent,
) {
  const at = stackExecutor.stack.join('/');
  for (const [name, settings] of Object.entries(
    profile.settings?.logs?.channels || {},
  )) {
    if (settings?.enabledUntil == null) continue;
    try {
      ZonedTime.from(settings.enabledUntil);
    } catch (e) {
      const issue: any = new SbValidationError((e as Error).message);
      issue.location = `${at ? at + '/' : ''}settings/logs/channels/${name}/enabledUntil`;
      stackExecutor.issues.push(issue);
    }
  }
}

/**
 * Warns of an element's log channel settings that name what it does not
 * have: a channel, or an event its channel does not write. Warnings only:
 * a package's next version may drop either, and a worker does not stop
 * for a log setting.
 */
function _checkLogChannels(
  stackExecutor: StackExecutor,
  metadata: AppMetadata | ElementComponentMetadata,
  profile: Profile | ProfileComponent,
) {
  const settings = profile.settings?.logs?.channels;
  if (!settings) return;
  const at = stackExecutor.stack.join('/');
  const warn = (location: string, message: string) =>
    stackExecutor.issues.push({
      message,
      severity: 'warning',
      location: (at ? at + '/' : '') + location,
    } as StackExecutor.Issue);
  for (const [name, channelSettings] of Object.entries(settings)) {
    const where = `settings/logs/channels/${name}`;
    const definition = metadata.logChannels?.[name];
    if (!definition) {
      /* The app's settings keep the worker's console, defined by none */
      if (!(name === 'console' && !at))
        warn(where, `"${name}" is not a log channel of this element`);
      continue;
    }
    const unknown = (channelSettings?.events || []).filter(
      event => !definition.events?.includes(event),
    );
    if (unknown.length)
      warn(
        `${where}/events`,
        `${unknown.map(e => `"${e}"`).join(', ')} ${unknown.length === 1 ? 'is not an event' : 'are not events'} of the "${name}" channel. It has: ${definition.events?.join(', ') || 'none'}`,
      );
  }
}

/**
 * Whether an issue of a profile is a value only its user can give: a
 * setting or a component required, not given and with no default
 */
export function isMissingValue(issue: unknown): boolean {
  return (issue as { rule?: unknown } | undefined)?.rule === 'required';
}

/**
 * Decodes values by the variables that define them - checks each against
 * its type and rules and sets the defaults - as a profile's values are.
 * Values no variable defines are left out. Issues are located by the
 * values' keys, below `location` when one is given.
 */
export function decodeValues(
  variables: VariableMetadataRecord,
  values: Record<string, any> | undefined,
  options?: CodecOptions & { location?: string },
):
  | { result: true; values: Record<string, any>; issues: StackExecutor.Issue[] }
  | { result: false; issues: StackExecutor.Issue[] } {
  const stackExecutor = new StackExecutor();
  let out: Record<string, any> = {};
  const run = () => {
    out = _codecValues(stackExecutor, 'decode', variables, values, options);
  };
  if (options?.location) stackExecutor.execute(options.location, run);
  else run();
  if (
    stackExecutor.issues.find(
      i => !(i.severity === 'warning' || i.severity === 'info'),
    )
  )
    return { result: false, issues: stackExecutor.issues };
  return { result: true, values: out, issues: stackExecutor.issues };
}

function _decodeVariables<T extends Profile | ProfileComponent>(
  stackExecutor: StackExecutor,
  codec: 'decode' | 'encode',
  metadata: AppMetadata | ElementComponentMetadata,
  profile: T,
  options?: CodecOptions,
) {
  if (!metadata.variables) {
    delete profile.values;
    return;
  }
  profile.values = _codecValues(
    stackExecutor,
    codec,
    metadata.variables,
    profile.values,
    options,
  );
}

/**
 * Whether a group is switched off: a Boolean variable `<name>_enabled`
 * beside it whose value, else its default, is not true. A switch that is a
 * reference, or no boolean at all, is not off.
 */
function _isSwitchedOff(
  defs: VariableMetadataRecord,
  name: string,
  values: any,
): boolean {
  const key = `${name}_enabled`;
  const def = Object.hasOwn(defs, key) ? defs[key] : undefined;
  if (def?.type !== VariableType.Boolean || def.isArray) return false;
  const value = (def.ignored ? undefined : values?.[key]) ?? def.default;
  if (value == null) return true;
  try {
    return isBoolean(value, { coerce: true }) === false;
  } catch {
    return false;
  }
}

/**
 * A value of a switched-off group that its type does not take: as written,
 * so that saving a profile loses nothing of what its user typed. A secret
 * is neither handed on sealed nor stored in clear: left out, and told
 */
function _uncheckedValue(
  stackExecutor: StackExecutor,
  codec: 'decode' | 'encode',
  isSecret: boolean,
  value: any,
): any {
  if (!isSecret || value == null) return value;
  const sealed = (v: any) =>
    typeof v === 'string' && v.startsWith(SECRET_PREFIX);
  if (codec === 'encode' && [value].flat().every(sealed)) return value;
  stackExecutor.issues.push({
    message: 'A secret of a switched-off group cannot be read and is left out',
    severity: 'warning',
    location: stackExecutor.stack.join('/'),
  } as StackExecutor.Issue);
  return undefined;
}

/**
 * The values the variables define, decoded or encoded. Those of a group
 * switched off are coded where they can be and checked by no rule
 */
function _codecValues(
  stackExecutor: StackExecutor,
  codec: 'decode' | 'encode',
  variables: VariableMetadataRecord,
  oldValues: Record<string, any> | undefined,
  options?: CodecOptions,
): Record<string, any> {
  const values: Record<string, any> = {};
  const process = (
    defs: VariableMetadataRecord,
    target: any,
    oldVals: any,
    inSwitchedOff: boolean,
  ) => {
    for (const [k, defVariable] of Object.entries(defs)) {
      stackExecutor.execute(k, () => {
        if (defVariable == null) return;
        /* A reference not resolved yet: kept as written */
        const given = oldVals?.[k];
        if (
          options?.unresolved &&
          (hasValueRef(given) ||
            (Array.isArray(given) && given.some(hasValueRef)))
        ) {
          target[k] = given;
          return;
        }
        let valueFn: Validator = isAny;
        /* If variable is ignored and no default value is set, field should be
         * undefined: left out - not the validator itself, as it was */
        if (defVariable.ignored && defVariable.default === undefined) return;
        /* If variable is ignored and a default value is set, field should be
         * set to default value, whatever is given: coded as a value is */
        if (defVariable.ignored && defVariable.default === null) {
          target[k] = null;
          return;
        }
        const isGroup = defVariable.type === VariableType.Nested;
        const unchecked =
          inSwitchedOff || (isGroup && _isSwitchedOff(defs, k, oldVals));
        let value = defVariable.ignored ? defVariable.default : given;
        /* Its rows that are none, as the list would be refused for them */
        if (unchecked && isGroup && Array.isArray(value))
          value = value.filter(row => row && typeof row === 'object');
        switch (defVariable.type) {
          case VariableType.String: {
            switch (defVariable.format) {
              case 'hex':
                valueFn = isHex;
                break;
              case 'base64':
                valueFn = isBase64;
                break;
              case 'url':
                valueFn = isURL;
                break;
              case 'email':
                valueFn = isEmail;
                break;
              case 'date':
                valueFn = vg.isDateString({
                  precisionMin: 'day',
                  precisionMax: 'day',
                  trim: true,
                });
                break;
              case 'date-time':
                valueFn = isDateString;
                break;
              case 'time':
                valueFn = isTime;
                break;
              default:
                valueFn = isString;
            }
            break;
          }
          case VariableType.Secret: {
            valueFn = isString;
            if (options?.cryptoSecretKey) {
              if (codec === 'decode')
                valueFn = secretDecryptor(options.cryptoSecretKey);
              else valueFn = secretEncryptor(options.cryptoSecretKey);
            }
            break;
          }
          case VariableType.Number: {
            valueFn = isNumber;
            break;
          }
          case VariableType.Integer: {
            /* A fraction refused, not rounded: a port or an id rounded is
             * another one */
            valueFn = vg.isInteger();
            break;
          }
          case VariableType.BigInt: {
            valueFn = isBigint;
            break;
          }
          case VariableType.Boolean: {
            valueFn = isBoolean;
            break;
          }
          case VariableType.Enum: {
            /* Not strict: enumValues are suggestions and any other value
             * is accepted - as a string, like the listed ones, which the
             * metadata keeps as strings */
            valueFn =
              defVariable.enumStrict === false
                ? isString
                : vg.isEnum(defVariable.enumValues);
            break;
          }
          case VariableType.Nested: {
            if (!defVariable.variables) {
              delete target[k];
            } else {
              valueFn = validator(old => {
                if (!old) return;
                const v = {};
                process(defVariable.variables!, v, old, unchecked);
                return v;
              });
            }
            break;
          }
        }
        /* Validation rules for each data value. They run after the type
         * codec, on the value it produces, so they are piped after valueFn
         * rather than replacing it */
        if (codec === 'decode' && !unchecked) {
          const fns: Validator[] = [];
          if (defVariable.type === VariableType.String) {
            if (defVariable.pattern) fns.push(vg.matches(defVariable.pattern));
          }
          if (defVariable.minValue != null)
            fns.push(vg.isGte(defVariable.minValue));
          if (defVariable.maxValue != null)
            fns.push(vg.isLte(defVariable.maxValue));
          if (fns.length) valueFn = vg.pipe([valueFn, ...fns]);
        }

        if (defVariable.isArray) {
          valueFn = vg.isArray(valueFn);
          /* Validation rules for each array  */
          if (codec === 'decode' && !unchecked) {
            const fns: Validator[] = [];
            if (defVariable.minOccurs != null)
              fns.push(vg.lengthMin(defVariable.minOccurs));
            if (defVariable.maxOccurs != null)
              fns.push(vg.lengthMax(defVariable.maxOccurs));
            if (fns.length) valueFn = vg.pipe([valueFn, ...fns]);
          }
        }
        /* The default, of a list the list whole, not each item's: coded and
         * checked as a value given is */
        let hasDefault = false;
        if (
          defVariable.default !== undefined &&
          (options?.setDefaultValues ?? true)
        ) {
          hasDefault = true;
          valueFn = vg.required(valueFn, { default: defVariable.default });
        }
        /* A required value that is missing is told as such, not as a value
         * of the wrong type */
        const required = defVariable.required && !unchecked;
        if (required && !hasDefault && codec === 'decode')
          valueFn = vg.required(valueFn);
        if (!required && !hasDefault) {
          valueFn = defVariable.nullable
            ? vg.nullable(valueFn)
            : vg.optional(valueFn);
        }
        if (!unchecked) {
          target[k] = valueFn(value, { coerce: true });
          return;
        }
        try {
          target[k] = valueFn(value, { coerce: true });
        } catch {
          target[k] = _uncheckedValue(
            stackExecutor,
            codec,
            defVariable.type === VariableType.Secret,
            value,
          );
        }
      });
    }
  };
  process(variables, values, oldValues, false);
  return values;
}
