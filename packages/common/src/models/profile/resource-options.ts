import { ApiField, ComplexType, IntegerType } from '@opra/common';

/**
 * What a worker may use of its machine's CPU, memory, disk and processes.
 * Each one left out is not limited: a worker without them runs as it always
 * has. A limit holds a worker over it back, never ends it - but for
 * memoryMax, the last resort.
 */
@ComplexType({
  description:
    'Limits on what a worker may use of its machine. A limit that is left out does not apply. A worker that goes over a limit is slowed down or refused more, and only memoryMax ends it.',
})
export class ProfileResourceOptions {
  constructor(init?: Partial<ProfileResourceOptions>) {
    if (init) Object.assign(this, init);
  }

  @ApiField({
    type: new IntegerType({ minValue: -19, maxValue: 19 }),
    label: 'Nice',
    description:
      'CPU priority of the worker as a Linux nice value, from -19 (highest) to 19 (lowest). 0 is normal. Other systems use their closest priority. SyncBridge itself always comes first.',
  })
  nice?: number;

  @ApiField({
    type: new IntegerType({ minValue: 1 }),
    label: 'CPU quota',
    description:
      'Most CPU time the worker may use, in percent of one core. 100 is one full core and 150 is one and a half. The worker runs slower when it reaches it.',
  })
  cpuQuota?: number;

  @ApiField({
    type: new IntegerType({ minValue: 1 }),
    label: 'Memory high',
    description:
      'Memory use, in bytes, above which the worker is slowed down and pushed to free memory. It is not ended for going over it.',
  })
  memoryHigh?: number;

  @ApiField({
    type: new IntegerType({ minValue: 1 }),
    label: 'Memory warning',
    description:
      'Memory use, in bytes, above which users are warned. Nothing else happens.',
  })
  memoryWarning?: number;

  @ApiField({
    type: new IntegerType({ minValue: 1 }),
    label: 'Hard memory limit',
    description:
      'Memory use, in bytes, at which the worker is ended. Meant as a last resort.',
  })
  memoryMax?: number;

  @ApiField({
    type: new IntegerType({ minValue: 1, maxValue: 10000 }),
    label: 'Disk priority',
    description:
      'Share of the disk the worker gets while the disk is busy, from 1 (lowest) to 10000 (highest). 100 is normal. It only has an effect where the disk scheduler supports weights, such as BFQ on Linux.',
  })
  ioWeight?: number;

  @ApiField({
    type: new IntegerType({ minValue: 32 }),
    label: 'Process limit',
    description:
      'Most processes and threads the worker may have. New ones are refused above it, and those already running go on. It is at least 32, as a worker needs 10 to 30 threads to run.',
  })
  tasksMax?: number;
}
