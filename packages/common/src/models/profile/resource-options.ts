import { ApiField, ComplexType, IntegerType } from '@opra/common';

/**
 * What a worker may use of its machine's CPU, memory, disk and processes.
 * Each one left out is not limited: a worker without them runs as it always
 * has. A limit holds a worker over it back, never ends it - but for
 * memoryMax, the last resort.
 */
@ComplexType()
export class ProfileResourceOptions {
  constructor(init?: Partial<ProfileResourceOptions>) {
    if (init) Object.assign(this, init);
  }

  @ApiField({
    type: new IntegerType({ minValue: -19, maxValue: 19 }),
    label: 'Nice',
    description:
      'Its nice value, as Linux has it: 0 normal, 19 the lowest priority, -19 the highest. Never above SyncBridge itself, which runs at -20; other systems are given its nearest of their own',
  })
  nice?: number;

  @ApiField({
    type: new IntegerType({ minValue: 1 }),
    label: 'CPU quota',
    description:
      "The most CPU it may use, as systemd's CPUQuota: in percent of one core, 100 a whole core, 150 one and a half. Over it, it runs slower",
  })
  cpuQuota?: number;

  @ApiField({
    type: new IntegerType({ minValue: 1 }),
    label: 'Memory high',
    description:
      "The memory, in bytes, over which it is slowed down and its memory taken back, as systemd's MemoryHigh: it is never ended for it",
  })
  memoryHigh?: number;

  @ApiField({
    type: new IntegerType({ minValue: 1 }),
    label: 'Memory warning',
    description:
      'Its memory, in bytes, over which its users are told: nothing else is done',
  })
  memoryWarning?: number;

  @ApiField({
    type: new IntegerType({ minValue: 1 }),
    label: 'Hard memory limit',
    description:
      "The memory, in bytes, at which it is ended, as systemd's MemoryMax: the last resort, off unless set",
  })
  memoryMax?: number;

  @ApiField({
    type: new IntegerType({ minValue: 1, maxValue: 10000 }),
    label: 'Disk priority',
    description:
      "Its share of the disk while the disk is busy, as systemd's IOWeight: 100 normal, 1 the lowest, 10000 the highest. Honoured only where the disk's scheduler weighs it (BFQ); elsewhere kept and not applied",
  })
  ioWeight?: number;

  @ApiField({
    type: new IntegerType({ minValue: 32 }),
    label: 'Process limit',
    description:
      "The most processes and threads it may have, as systemd's TasksMax. Over it, a new one is refused; the running ones go on. At least 32: a Node worker runs 10-30 threads",
  })
  tasksMax?: number;
}
