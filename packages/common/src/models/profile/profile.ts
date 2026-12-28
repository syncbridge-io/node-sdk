import { ApiField, ComplexType } from '@opra/common';
import { ProfileLogOptions } from './log-options.js';
import { ProfileComponentRecord } from './profile-component.js';
import { ProfileResourceOptions } from './resource-options.js';

/**
 * ProfileSettings
 */
/**
 * ProfilePackageVersions
 */
@ComplexType({
  description:
    "The versions a worker takes of its components' packages, by package name: each a semver range",
  additionalFields: 'string',
})
export class ProfilePackageVersions {
  [packageName: string]: string;
}

@ComplexType({
  description:
    'How a worker is run: whether it starts by itself, what it logs, and how much of the machine it may use.',
})
export class ProfileSettings {
  constructor(init?: Partial<ProfileSettings>) {
    if (init) Object.assign(this, init);
  }

  @ApiField({
    label: 'Auto Start',
    description:
      'Whether the worker starts by itself when SyncBridge starts. Missing means it does not.',
  })
  autostart?: boolean;

  @ApiField({
    label: 'Logs',
    description:
      "Log settings of the worker. Missing means the server's settings are used.",
  })
  logs?: ProfileLogOptions;

  @ApiField({
    label: 'Resources',
    description:
      'Limits on the CPU, memory, disk and processes the worker may use. Missing means there are no limits.',
  })
  resources?: ProfileResourceOptions;
}

/**
 * Profile
 */
@ComplexType({
  description:
    'The configuration of a worker: the app it runs, the values of its settings and the components it is built from.',
})
export class Profile {
  constructor(init?: Partial<Profile>) {
    if (init) Object.assign(this, init);
  }

  @ApiField({
    label: 'Identity',
    description:
      'Unique id of the profile, which is also the id of its worker. It never changes.',
    required: true,
  })
  declare id: string;

  @ApiField({
    label: 'Display Name',
    description: 'Name of the worker shown to users.',
    required: true,
  })
  declare displayName: string;

  @ApiField({
    label: 'App URI',
    description:
      'URI of the app the worker runs, such as @syncbridge/builtins:IOBridge.',
    required: true,
  })
  declare appUri: string;

  @ApiField({
    label: 'App Version',
    description:
      'Version range of the app, in semver format (https://semver.npmjs.com/). The worker runs the newest installed version in this range. Missing means the newest one installed.',
  })
  declare appVersion?: string;

  @ApiField({
    label: 'Package versions',
    description:
      "Version ranges of the packages the components come from, by package name. A package that is not listed uses its newest installed version. Packages the app depends on also stay within the app's own range, and the app's own package is set by appVersion instead.",
  })
  declare packageVersions?: ProfilePackageVersions;

  @ApiField({
    label: 'Written with',
    description:
      'Version of the app the values were last saved with. SyncBridge sets it on every save, and uses it to carry the values over to a newer version.',
  })
  declare writtenWith?: string;

  @ApiField({
    label: 'Group',
    description:
      'Name of the group the worker is listed under. Missing means it belongs to no group.',
  })
  declare group?: string;

  @ApiField({
    label: 'Description',
    description: 'Notes about the worker for the people who use it.',
  })
  declare description?: string;

  @ApiField({
    label: 'Icon',
    description:
      "URL of an image shown as the worker's icon. Missing means the app's own icon is shown.",
  })
  declare iconUrl?: string;

  @ApiField({
    label: 'Values',
    description: "Values of the app's settings, by setting name.",
    type: 'object',
  })
  declare values?: Record<string, any>;

  @ApiField({
    label: 'Components',
    description:
      'Components the app is built from, by the name of the place each one is in.',
  })
  declare components?: ProfileComponentRecord;

  @ApiField({
    label: 'Settings',
    description: 'How the worker is run: autostart, logs and resource limits.',
  })
  declare settings?: ProfileSettings;
}
