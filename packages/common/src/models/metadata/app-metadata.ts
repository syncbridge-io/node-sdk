import { ApiField, ComplexType } from '@opra/common';
import { ElementMetadata } from './element-metadata.js';

@ComplexType({
  description:
    'An app that a worker can run, as its package defines it: its name, its settings and the components it needs.',
})
export class AppMetadata extends ElementMetadata {
  constructor(init?: Partial<AppMetadata>) {
    super(init);
  }

  @ApiField({
    label: 'Class Type',
    description:
      'Always app. It tells an app apart from a component or a plugin.',
    fixed: 'app',
  })
  declare classType: 'app';

  staticEvents?: Record<string, string>;
}
