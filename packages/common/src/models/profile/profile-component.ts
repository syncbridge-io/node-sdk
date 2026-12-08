import { ApiField, ComplexType } from '@opra/common';
import { LogOptions } from './log-options.js';

/**
 * WorkerComponentRecord
 */
@ComplexType({
  description: 'Container for profile components',
  additionalFields: () => ProfileComponent,
})
export class ProfileComponentRecord {
  [key: string]: ProfileComponent;
}

/**
 * ProfileComponentSettings
 */
@ComplexType()
export class ProfileComponentSettings {
  constructor(init?: Partial<ProfileComponentSettings>) {
    if (init) Object.assign(this, init);
  }

  @ApiField({
    label: 'Logs',
    description: 'Log settings of the component',
  })
  logs?: LogOptions;
}

/**
 * ProfileComponent
 */
@ComplexType({
  description: 'User defined variable definition',
})
export class ProfileComponent {
  @ApiField({
    description: 'URI of the component',
    examples: ['@syncbridge/net:TcpClient', '@syncbridge/serial:SerialClient'],
  })
  declare uri: string;

  @ApiField({
    label: 'Label',
    description:
      'The name its user gives it, shown in its place: an entry of a multiple slot\'s ("Bed 3"), its key kept apart and never shown',
  })
  declare label?: string;

  @ApiField({
    label: 'ID',
    description:
      "An id its user gives it and may change, for the module to match it by - a device's own id: one entry's alone in a multiple slot. Its key is apart, never changed",
  })
  declare identity?: string;

  @ApiField({
    label: 'Written with',
    description:
      "The version of its component its values were last written with: the engine's to set, on every save - what a migration starts from",
  })
  declare writtenWith?: string;

  @ApiField({
    label: 'Values',
    description: 'Values of user defined variables',
    type: 'object',
  })
  declare values?: Record<string, any>;

  @ApiField({
    label: 'Components',
    description: 'Sub components',
  })
  declare components?: ProfileComponentRecord;

  @ApiField({
    label: 'Settings',
    description: 'Settings of the component',
  })
  declare settings?: ProfileComponentSettings;

  @ApiField({
    label: 'Disabled',
    description: 'Determine if the component is disabled or not',
  })
  declare disabled?: boolean;
}
