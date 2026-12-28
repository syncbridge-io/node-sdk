import { ApiField, ComplexType } from '@opra/common';
import { LogOptions } from './log-options.js';

/**
 * WorkerComponentRecord
 */
@ComplexType({
  description: 'Components by the name of the place each one is in.',
  additionalFields: () => ProfileComponent,
})
export class ProfileComponentRecord {
  [key: string]: ProfileComponent;
}

/**
 * ProfileComponentSettings
 */
@ComplexType({
  description:
    'Settings of a component that are not its own values, such as how it logs.',
})
export class ProfileComponentSettings {
  constructor(init?: Partial<ProfileComponentSettings>) {
    if (init) Object.assign(this, init);
  }

  @ApiField({
    label: 'Logs',
    description:
      "Log settings of the component. Whatever is left out follows the worker's.",
  })
  logs?: LogOptions;
}

/**
 * ProfileComponent
 */
@ComplexType({
  description:
    "A component placed in a worker's configuration: which class it is, and the values it is given.",
})
export class ProfileComponent {
  @ApiField({
    description: "URI of the component's class.",
    examples: ['@syncbridge/net:TcpClient', '@syncbridge/serial:SerialClient'],
  })
  declare uri: string;

  @ApiField({
    label: 'Label',
    description:
      'Name a user gives the component, shown instead of the name of its place. It is meant for places that take many components, such as Bed 3 in a list of beds.',
  })
  declare label?: string;

  @ApiField({
    label: 'ID',
    description:
      'Id a user gives the component and can change, so that the app can match it with something outside, such as a device. It is unique among the components in the same place.',
  })
  declare identity?: string;

  @ApiField({
    label: 'Written with',
    description:
      'Version of the component the values were last saved with. SyncBridge sets it on every save, and uses it to carry the values over to a newer version.',
  })
  declare writtenWith?: string;

  @ApiField({
    label: 'Values',
    description: "Values of the component's settings, by setting name.",
    type: 'object',
  })
  declare values?: Record<string, any>;

  @ApiField({
    label: 'Components',
    description:
      'Components placed inside this one, by the name of the place each one is in.',
  })
  declare components?: ProfileComponentRecord;

  @ApiField({
    label: 'Settings',
    description:
      'Settings of the component that are not its own values, such as how it logs.',
  })
  declare settings?: ProfileComponentSettings;

  @ApiField({
    label: 'Disabled',
    description:
      'Whether the component is left out when the worker runs. Its configuration is kept. Missing means it is used.',
  })
  declare disabled?: boolean;
}
