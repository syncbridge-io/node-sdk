import { ApiField, ArrayType, ComplexType } from '@opra/common';
import type { LocalizedText } from '../../registry/localized-text.js';
import type { ModuleSummary } from '../../registry/module-catalog.js';
import { WorkerPermission } from '../enums/worker-permission.enum.js';
import { DashboardMetadataRecord } from './dashboard-metadata.js';
import type { ElementComponentMetadataRecord } from './element-component-metadata.js';
import { LogChannelMetadataRecord } from './log-channel-metadata.js';
import { VariableMetadataRecord } from './variable-metadata.js';

/**
 *
 */
@ComplexType({
  description:
    'What an app and a component have in common: how a class of an extension package presents itself, which settings it takes and which components it can hold.',
})
export class ElementMetadata {
  constructor(init?: Partial<ElementMetadata>) {
    if (init) Object.assign(this, init);
  }

  abstract?: boolean;

  @ApiField({
    description:
      "Address of the class, made of its package's name and its class name.",
    examples: ['@syncbridge/net:TcpClient', '@syncbridge/serial:SerialClient'],
  })
  declare uri: string;

  @ApiField({
    label: 'Class Name',
    description: "Name of the class in its package's code.",
    required: true,
  })
  declare className: string;

  @ApiField({
    label: 'Formerly',
    description:
      'Names the class had in earlier versions of its package. A profile that uses one of them is read as if it used the current name. Names of the class it extends are not listed.',
    type: ArrayType('string'),
  })
  declare formerly?: string[];

  @ApiField({
    label: 'Version',
    description: 'Version of the package the class comes from.',
    examples: ['0.2.1', '2.1.5', '1.18.1-alpha.1'],
    required: true,
  })
  declare version: string;

  @ApiField({
    label: 'Name',
    description:
      "Name shown to users, in their own language when there is one. Either one text, or an object with a text per language such as { en: '...', tr: '...' }.",
    required: true,
    type: 'any',
  })
  declare displayName: LocalizedText;

  @ApiField({
    label: 'Icon',
    description:
      'Icon of the class as an image URL, usually a data: URL. An SVG drawn only in currentColor takes the color of the page. Missing when the package brings no icon.',
  })
  declare iconUrl?: string;

  @ApiField({
    label: 'Description',
    description:
      "Longer explanation of what the class does. Either one text, or an object with a text per language such as { en: '...', tr: '...' }.",
    type: 'any',
  })
  declare description?: LocalizedText;

  @ApiField({
    label: 'README',
    description:
      "Path of the class's README among its package's documents, such as docs/TcpClient/README.md. It is read from the package registry and is not part of an installed package.",
  })
  declare readme?: string;

  @ApiField({
    label: 'Variables',
    description: 'Settings a user can give a value to, by their names.',
  })
  declare variables?: VariableMetadataRecord;

  @ApiField({
    type: async () =>
      (await import('./element-component-metadata.js'))
        .ElementComponentMetadataRecord,
    label: 'Components',
    description:
      'Places for components inside this one, by their names. Each tells which components fit in it.',
  })
  declare components?: ElementComponentMetadataRecord;

  @ApiField({
    label: 'Log channels',
    description:
      "Log channels the class writes to besides the worker's main log, by their names.",
  })
  declare logChannels?: LogChannelMetadataRecord;

  @ApiField({
    label: 'Dashboards',
    description:
      'Dashboards of the class, by their names. Each is shown as a tab of its own.',
  })
  declare dashboards?: DashboardMetadataRecord;

  @ApiField({
    label: 'Summary',
    description:
      "What the class is for in one sentence, used on Marketplace cards and in search. Either one text, or an object with a text per language such as { en: '...', tr: '...' }.",
    type: 'any',
  })
  declare summary?: ModuleSummary;

  @ApiField({
    label: 'Screenshots',
    description:
      "Images shown on the class's Marketplace page, as paths among its package's documents. At most 8, and not part of an installed package.",
    type: ArrayType('string'),
  })
  declare screenshots?: string[];

  @ApiField({
    label: 'Tags',
    description: 'Words the class is found and grouped by.',
    type: ArrayType('string'),
  })
  declare tags: string[];

  @ApiField({
    label: 'Permissions',
    description:
      "What the class needs on the server beyond its worker's own directory. A worker that uses it is given these, along with those of the classes it extends.",
    type: ArrayType(WorkerPermission),
  })
  declare permissions?: WorkerPermission[];
}
