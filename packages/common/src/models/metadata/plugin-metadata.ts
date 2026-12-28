import { ApiField, ArrayType, ComplexType, StringType } from '@opra/common';
import type { LocalizedText } from '../../registry/localized-text.js';
import { PluginPermission } from '../enums/plugin-permission.enum.js';
import { VariableMetadataRecord } from './variable-metadata.js';

/**
 * A plugin as its class defines it (`@Plugin` of `@syncbridge/plugin-api`):
 * what extends SyncBridge itself, in its main process
 */
@ComplexType({
  description:
    'A plugin that extends SyncBridge itself, as its package defines it: its settings, and the permissions an administrator has to approve.',
})
export class PluginMetadata {
  constructor(init?: Partial<PluginMetadata>) {
    if (init) Object.assign(this, init);
  }

  @ApiField({
    label: 'Class Type',
    description:
      'Always plugin. It tells a plugin apart from an app or a component.',
    fixed: 'plugin',
  })
  declare classType: 'plugin';

  @ApiField({
    label: 'Name',
    description:
      'Name the plugin is configured under, as in plugins.<name>. No two installed packages can use the same one.',
    required: true,
    type: new StringType({ pattern: /^[a-z][a-z0-9-]*$/ }),
  })
  declare name: string;

  @ApiField({
    label: 'Class Name',
    description: "Name of the class in its package's code.",
    required: true,
  })
  declare className: string;

  @ApiField({
    label: 'Title',
    description:
      "Name shown to users. Either one text, or an object with a text per language such as { en: '...', tr: '...' }.",
    type: 'any',
  })
  declare title?: LocalizedText;

  @ApiField({
    label: 'Description',
    description:
      "Longer explanation of what the plugin does. Either one text, or an object with a text per language such as { en: '...', tr: '...' }.",
    type: 'any',
  })
  declare description?: LocalizedText;

  @ApiField({
    label: 'README',
    description:
      "Path of the plugin's README among its package's documents, such as docs/AuditPlugin/README.md. It is read from the package registry and is not part of an installed package.",
  })
  declare readme?: string;

  @ApiField({
    label: 'Settings',
    description:
      'Settings the plugin takes, by their names. Their values are kept under plugins.<name>.',
  })
  declare settings?: VariableMetadataRecord;

  @ApiField({
    label: 'Permissions',
    description:
      'What the plugin needs beyond its own data directory. Administrators see the list, and nothing on it is given before they approve it.',
    type: ArrayType(PluginPermission),
  })
  declare permissions?: PluginPermission[];

  @ApiField({
    label: 'Hosts',
    description:
      'Network hosts the plugin says it connects to. Administrators see and approve them, but connections to other hosts are not blocked yet.',
    type: ArrayType('string'),
  })
  declare hosts?: string[];
}
