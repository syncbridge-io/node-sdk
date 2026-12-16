import { ApiField, ComplexType, IntegerType, NumberType } from '@opra/common';

/**
 * What a worker may use of its machine's CPU and memory. Each one left out
 * is not limited: a worker without them runs as it always has. A limit
 * slows a worker over it, never ends it - but for memoryMax, the last
 * resort.
 */
@ComplexType()
export class ProfileResourceOptions {
  constructor(init?: Partial<ProfileResourceOptions>) {
    if (init) Object.assign(this, init);
  }

  @ApiField({
    type: new IntegerType({ minValue: -10, maxValue: 10 }),
    label: 'CPU priority',
    description:
      'Its turn at the CPU while the machine is busy: -10 the lowest, 0 normal, 10 the highest. Whatever the system, never above SyncBridge itself',
  })
  priority?: number;

  @ApiField({
    type: new NumberType({ minValue: 0.01 }),
    label: 'CPU limit',
    description:
      'The most CPU it may use, in cores (0.5 is half of one): over it, it runs slower',
  })
  cpuLimit?: number;

  @ApiField({
    type: new IntegerType({ minValue: 1 }),
    label: 'Memory limit',
    description:
      'The memory it may hold, in bytes: over it, memory is taken back from it and it runs slower, never ended',
  })
  memoryLimit?: number;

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
      'The memory, in bytes, at which it is ended: the last resort, off unless set',
  })
  memoryMax?: number;
}
