import { EnumType } from '@opra/common';

export enum ServiceStatus {
  stopped = 'stopped',
  starting = 'starting',
  started = 'started',
  unhealthy = 'unhealthy',
  stopping = 'stopping',
  invalid = 'invalid',
  /** Its packages are not installed for its configuration; init installs them */
  needsInit = 'needs-init',
  /** Its packages are being installed */
  initializing = 'initializing',
  /**
   * Its configuration lacks what only its user can give - a setting or a
   * component required, with no default: it waits for it
   */
  needsConfig = 'needs-config',
}

EnumType(ServiceStatus, {
  name: 'ServiceStatus',
  description:
    'Where a worker, or one of its components, is between being stopped and running, and what keeps it from running.',
  meanings: {
    stopped: 'It is not running.',
    starting:
      'It is on its way up, or is connecting again after it lost its connection.',
    started: 'It is running and has no known problem.',
    unhealthy:
      'It is running, but something it needs does not work. The status message tells what.',
    stopping: 'It is shutting down.',
    invalid:
      'It cannot start, because its configuration has a mistake or its setup failed. The status message tells why.',
    needsInit:
      'Packages its configuration needs are not installed yet. Initializing the worker installs them.',
    initializing: 'The packages it needs are being installed.',
    needsConfig:
      'It cannot start until a user fills in a required setting or component.',
  },
});
