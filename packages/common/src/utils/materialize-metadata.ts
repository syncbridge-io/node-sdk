import { clone, omit, omitUndefined } from '@jsopen/objects';
import { SbValidationError } from '../classes/sb-error.js';
import { StackExecutor } from '../classes/stack-executor.js';
import {
  AppMetadata,
  ElementComponentMetadata,
  ElementComponentMetadataRecord,
  Profile,
  ProfileComponent,
  VariableMetadata,
  VariableMetadataRecord,
  VariableType,
} from '../models/index.js';
import { ExtensionRegistry } from '../registry/extension-registry.js';
import { parseSlotKey } from './slot-entries.js';
import { slotInterfaces, slotTakes } from './slot-interfaces.js';
import { slotClassVariables } from './slot-variables.js';

export interface MaterializeOptions {
  returnUndefinedComponentsAsAbstract?: boolean;
  removeIgnoredVariables?: boolean;
  /**
   * The version of a component the worker loads, by its uri - its
   * package's in the worker's plan. None told: a component of the app's
   * package is of the app's version, another the first registered
   */
  componentVersion?: (uri: string) => string | undefined;
}

/**
 * Materializes metadata from profile.
 */
export function materializeMetadata(
  profile: Profile,
  options?: MaterializeOptions,
): AppMetadata {
  const r = materializeMetadataSilent(profile, options);
  if (!r.result) {
    const msg =
      'Worker profile validation error.\n  ' +
      r.issues
        .map(issue => `- ${issue.message}. Location: /${issue.location}`)
        .join('\n  ');
    r.issues.forEach(issue => {
      if (issue instanceof SbValidationError) delete issue.stack;
    });
    throw new SbValidationError(msg, {
      workerId: profile.id,
      issues: r.issues,
    });
  }
  return r.metadata;
}

/**
 *
 */
export function materializeMetadataSilent(
  profile: Profile,
  options?: MaterializeOptions,
):
  | {
      result: true;
      metadata: AppMetadata;
      issues: StackExecutor.Issue[];
    }
  | {
      result: false;
      issues: StackExecutor.Issue[];
    } {
  const stackExecutor = new StackExecutor();
  const appRec = ExtensionRegistry.getApp(profile.appUri, profile.appVersion);
  /* A component's version: as told, else its app's for one of its package */
  const told = options?.componentVersion;
  options = {
    ...options,
    componentVersion: uri =>
      told?.(uri) ??
      (uri.slice(0, uri.lastIndexOf(':')) === appRec.pkg.name
        ? appRec.version
        : undefined),
  };
  const metadata = omitUndefined<AppMetadata>(
    clone(
      {
        classType: appRec.metadata.classType,
        className: appRec.metadata.className,
        version: appRec.version,
        displayName: appRec.metadata.displayName,
        description: appRec.metadata.description,
        iconUrl: appRec.metadata.iconUrl,
        tags: appRec.metadata.tags,
        variables: appRec.metadata.variables,
        components: appRec.metadata.components,
        ...(appRec.metadata as any),
      } satisfies AppMetadata,
      { deep: 'full' },
    ),
  ) as any;
  if (metadata.variables) {
    /* Remove ignored variables */
    for (const [k, variable] of Object.entries<VariableMetadata>(
      metadata.variables!,
    )) {
      if (variable.ignored && options?.removeIgnoredVariables)
        delete metadata.variables![k];
    }
  }
  /* Materialize components */
  if (metadata.components) {
    stackExecutor.execute('components', () => {
      metadata!.components = _materializeComponents(
        stackExecutor,
        metadata.components,
        profile,
        options,
      );
    });
  }
  if (stackExecutor.issues?.length)
    return { result: false, issues: stackExecutor.issues };
  return { result: true, metadata, issues: stackExecutor.issues };
}

/**
 *
 */
function _materializeComponents(
  stackExecutor: StackExecutor,
  srcMetadata: ElementComponentMetadataRecord,
  profile?: Profile | ProfileComponent,
  options?: MaterializeOptions,
): ElementComponentMetadataRecord {
  const out: ElementComponentMetadataRecord = {};
  for (const [
    componentName,
    metadataComponent,
  ] of Object.entries<ElementComponentMetadata>(srcMetadata)) {
    if (metadataComponent.multiple) {
      _materializeEntries(
        stackExecutor,
        out,
        componentName,
        metadataComponent,
        profile,
        options,
      );
      continue;
    }
    stackExecutor.execute(componentName, () => {
      /** Check if component defined in profile */
      const profileComponent = profile?.components?.[componentName];
      if (!profileComponent) {
        if (!options?.returnUndefinedComponentsAsAbstract) {
          if (metadataComponent.required)
            throw new SbValidationError(
              `Component "${componentName}" should be configured`,
              { rule: 'required' },
            );
          return;
        }
        out[componentName] = _abstractSlot(metadataComponent);
      } else {
        out[componentName] = _materializeComponent(
          stackExecutor,
          componentName,
          metadataComponent,
          profileComponent,
          options,
        );
      }
    });
  }
  return out;
}

/**
 * A slot no component is put in, as it is: what it takes. A `multiple`
 * slot is so with its entries, for a new one to be put in it.
 */
function _abstractSlot(
  metadataComponent: ElementComponentMetadata,
): ElementComponentMetadata {
  return {
    interfaceUri: metadataComponent.interfaceUri,
    ...(metadataComponent.oneOf ? { oneOf: metadataComponent.oneOf } : {}),
    ...(metadataComponent.multiple ? { multiple: true } : {}),
    ...(metadataComponent.hotPlug ? { hotPlug: true } : {}),
    ...(metadataComponent.label !== undefined
      ? { label: metadataComponent.label }
      : {}),
    description: metadataComponent.description,
    required: metadataComponent.required,
  } satisfies ElementComponentMetadata;
}

/**
 * The entries of a `multiple` slot, each materialized as a slot's component
 * by its key: `hl7Clients[bed1]`
 */
function _materializeEntries(
  stackExecutor: StackExecutor,
  out: ElementComponentMetadataRecord,
  slot: string,
  metadataComponent: ElementComponentMetadata,
  profile: Profile | ProfileComponent | undefined,
  options: MaterializeOptions | undefined,
) {
  const keys = Object.keys(profile?.components || {});
  let entries = 0;
  /* Each entry's id its user gives it: one entry's alone */
  const identities = new Map<string, string>();
  for (const key of keys) {
    if (key === slot) {
      /* As written for a version of one component here: left as it is, for
       * the module's migrateProfile to move into an entry */
      if (options?.returnUndefinedComponentsAsAbstract) continue;
      stackExecutor.execute(key, () => {
        throw new SbValidationError(
          `"${slot}" takes several components, each by its key: "${slot}[<key>]"`,
        );
      });
      continue;
    }
    if (!key.startsWith(slot + '[')) continue;
    stackExecutor.execute(key, () => {
      if (parseSlotKey(key).slot !== slot)
        throw new SbValidationError(
          `"${key}" names no entry of "${slot}": its key is of letters, digits, "_" and "-" only`,
        );
      const profileComponent = profile!.components![key];
      if (!profileComponent) return;
      const identity = profileComponent.identity;
      if (identity !== undefined && identity !== null) {
        if (typeof identity !== 'string' || !identity.trim())
          throw new SbValidationError(`"identity" is text, not empty`);
        const other = identities.get(identity);
        if (other)
          throw new SbValidationError(
            `ID "${identity}" is given to "${other}" too: an entry's own alone`,
          );
        identities.set(identity, key);
      }
      if (!profileComponent.disabled) entries++;
      out[key] = _materializeComponent(
        stackExecutor,
        key,
        metadataComponent,
        profileComponent,
        options,
      );
    });
  }
  if (options?.returnUndefinedComponentsAsAbstract) {
    out[slot] = _abstractSlot(metadataComponent);
    return;
  }
  if (!entries && metadataComponent.required)
    stackExecutor.execute(slot, () => {
      throw new SbValidationError(
        `Component "${slot}" should be configured: one at least`,
        { rule: 'required' },
      );
    });
}

/** A component put in a slot, materialized: its class's metadata */
function _materializeComponent(
  stackExecutor: StackExecutor,
  componentName: string,
  metadataComponent: ElementComponentMetadata,
  profileComponent: ProfileComponent,
  options: MaterializeOptions | undefined,
): ElementComponentMetadata {
  /** istanbul ignore next */
  if (!profileComponent.uri)
    throw new SbValidationError(`"uri" property required`);
  const version = options?.componentVersion?.(profileComponent.uri);
  const reg =
    (version &&
      ExtensionRegistry.findComponent(profileComponent.uri, version)) ||
    ExtensionRegistry.getComponent(profileComponent.uri);
  if (
    !slotTakes(metadataComponent, profileComponent.uri, reg.metadata.interfaces)
  )
    throw new SbValidationError(
      `Selected component "${profileComponent.uri}" do not implement ${slotInterfaces(metadataComponent).join(' or ')}.`,
    );
  /* A multiple slot required takes one at least: an entry may be disabled */
  if (
    profileComponent.disabled &&
    metadataComponent.required &&
    !metadataComponent.multiple
  ) {
    throw new SbValidationError(
      `Component "${componentName}" is disabled but it is required.`,
    );
  }
  const materializedComponent: ElementComponentMetadata = {
    classUri: profileComponent.uri,
    version: reg.version,
    ...omit(metadataComponent, [
      'classUri',
      'variables',
      'variablesOf',
      'version',
    ]),
  };
  /* Its class's settings, as the slot overrides them for it */
  materializedComponent.variables = slotClassVariables(
    metadataComponent,
    profileComponent.uri,
    reg.metadata.variables,
    reg.metadata.interfaces,
  );
  materializedComponent.variables = sortVariables(
    materializedComponent.variables,
  );
  if (reg.metadata.logChannels)
    materializedComponent.logChannels = clone(reg.metadata.logChannels, {
      deep: 'full',
    });
  if (reg.metadata.dashboards)
    materializedComponent.dashboards = clone(reg.metadata.dashboards, {
      deep: 'full',
    });
  /** Remove ignored variables */
  for (const [k, variable] of Object.entries<VariableMetadata>(
    materializedComponent.variables!,
  )) {
    if (variable.ignored && options?.removeIgnoredVariables)
      delete materializedComponent.variables![k];
  }

  if (reg.metadata.components) {
    stackExecutor.execute('components', () => {
      materializedComponent.components = _materializeComponents(
        stackExecutor,
        reg.metadata.components!,
        profileComponent,
        options,
      );
    });
  }
  return materializedComponent;
}

function sortVariables(
  variables?: VariableMetadataRecord,
): VariableMetadataRecord | undefined {
  if (!variables) return;
  const keys = Object.keys(variables);
  return [...keys]
    .sort((a, b) => {
      const va = variables[a];
      const vb = variables[b];
      const indexA = va.index ?? Number.MAX_SAFE_INTEGER;
      const indexB = vb.index ?? Number.MAX_SAFE_INTEGER;
      if (indexA > indexB) return 1;
      if (indexA < indexB) return -1;
      if (va.type === VariableType.Nested && vb.type !== VariableType.Nested)
        return 1;
      if (vb.type === VariableType.Nested && va.type !== VariableType.Nested)
        return -1;
      return keys.indexOf(a) > keys.indexOf(b) ? 1 : -1;
    })
    .reduce((a, k) => {
      a[k] = variables[k];
      return a;
    }, {});
}
