import { ApiField, ArrayType, ComplexType } from '@opra/common';
import { ElementMetadata } from './element-metadata.js';

/**
 *
 */
@ComplexType({
  description:
    'A component that can be placed in an app or in another component, as its package defines it.',
})
export class ComponentMetadata extends ElementMetadata {
  constructor(init?: Partial<ComponentMetadata>) {
    super(init);
  }

  @ApiField({
    label: 'Class Type',
    description:
      'Always component. It tells a component apart from an app or a plugin.',
    fixed: 'component',
  })
  declare classType: 'component';

  @ApiField({
    label: 'Interfaces',
    description:
      'URIs of the components this one can stand in for. It fits wherever one of them is asked for.',
    type: ArrayType('string'),
  })
  declare interfaces: string[];

  /** Its static methods SyncBridge runs, by what for: migrateProfile */
  staticEvents?: Record<string, string>;
}
