import { ApiField, ArrayType, ComplexType, IntegerType } from '@opra/common';
import { LogLevel } from '../enums/log-level.js';

/**
 * Settings of a log channel, overriding its definition's defaults
 */
@ComplexType({
  description:
    'How one log channel of a worker behaves. Whatever is left out follows the default the channel was defined with.',
})
export class LogChannelSettings {
  constructor(init?: Partial<LogChannelSettings>) {
    if (init) Object.assign(this, init);
  }

  @ApiField({ description: 'Whether the channel writes records.' })
  enabled?: boolean;

  @ApiField({
    description:
      'Time at which the channel stops writing, with its UTC offset, such as 2026-12-22T23:15:00+03:00. Missing means it has no end. It does not turn on a channel that is off.',
  })
  enabledUntil?: string;

  @ApiField({
    description:
      'Least severe level a text channel writes. Records below it are dropped.',
  })
  level?: LogLevel;

  @ApiField({
    description: 'Number of days records are kept before they are deleted.',
  })
  retentionDays?: number;

  @ApiField({
    type: ArrayType(String),
    description:
      'Events the channel writes records for, such as read, write, connect or disconnect, chosen from those the channel offers. Missing means all of them.',
  })
  events?: string[];
}

/**
 * Settings of an element's log channels: channel name → settings
 */
@ComplexType({
  description: "Settings of an element's log channels",
  additionalFields: () => LogChannelSettings,
})
export class LogChannelSettingsRecord {
  [key: string]: LogChannelSettings;
}

/**
 * LogOptions
 */
@ComplexType({
  description: 'Log settings of a worker or of one of its components.',
})
export class LogOptions {
  constructor(init?: Partial<LogOptions>) {
    if (init) Object.assign(this, init);
  }

  @ApiField({
    label: 'Level',
    description:
      'Least severe level that is logged. A component without one follows its worker, and a worker without one follows the server.',
  })
  level?: LogLevel;

  @ApiField({
    label: 'Error Stack',
    description:
      "Whether errors are logged with their stack traces. It is read from the worker's own settings, and missing means the server's setting is used.",
  })
  errorStack?: boolean;

  @ApiField({
    label: 'Channels',
    description:
      'Settings of individual log channels, by channel name. A channel that is not listed keeps its defaults.',
  })
  channels?: LogChannelSettingsRecord;
}

/**
 * ProfileSettings
 */
@ComplexType({
  description:
    'Log settings of a worker, including how much disk space its log may take.',
})
export class ProfileLogOptions extends LogOptions {
  constructor(init?: Partial<ProfileLogOptions>) {
    super(init);
  }

  @ApiField({
    label: 'Pipe To Main',
    description: "No longer used. A worker's records are kept in its own log.",
  })
  pipeToMain?: boolean;

  @ApiField({
    type: new IntegerType({ minValue: 1 }),
    label: 'Max Size',
    description:
      "Largest size of the worker's log on disk, in bytes. Missing means the server's setting is used.",
  })
  maxSize?: number;
}
