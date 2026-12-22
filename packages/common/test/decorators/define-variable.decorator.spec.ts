import 'reflect-metadata';
import { expect } from 'expect';
import { CLASS_METADATA, VARIABLE_CONTAINER } from '../../src/constants.js';
import { Component, ComponentBase, DefineVariable } from '../../src/index.js';

describe('DefineVariable', () => {
  class BaseVars {
    @DefineVariable({ default: '04:00', label: 'Base', description: 'Daily' })
    declare runAt: string;

    @DefineVariable({ default: 5 })
    declare retries: number;
  }

  class SubVars extends BaseVars {
    @DefineVariable({ default: '03:00', label: 'Sub' })
    declare runAt: string;

    @DefineVariable({ default: 1 })
    declare other: number;

    @DefineVariable({ default: 2 })
    declare another: number;
  }

  const of = (cls: any) =>
    Reflect.getOwnMetadata(VARIABLE_CONTAINER, cls.prototype);

  it("should keep a subclass's override when other settings are declared after it", () => {
    expect(of(SubVars).runAt).toMatchObject({
      default: '03:00',
      label: 'Sub',
      /* Not told again: the base's */
      description: 'Daily',
    });
    expect(of(SubVars).retries).toMatchObject({ default: 5 });
    expect(of(SubVars).other).toMatchObject({ default: 1 });
    expect(of(SubVars).another).toMatchObject({ default: 2 });
  });

  it('should leave the base as it is', () => {
    expect(Object.keys(of(BaseVars))).toEqual(['runAt', 'retries']);
    expect(of(BaseVars).runAt).toMatchObject({
      default: '04:00',
      label: 'Base',
    });
  });

  it("should tell the override in a component's metadata", () => {
    @Component({ className: 'DvPart' })
    class DvPart extends ComponentBase {
      @Component.UseVariables()
      declare values: SubVars;
    }
    const metadata = Reflect.getMetadata(CLASS_METADATA, DvPart);
    expect(metadata.variables.runAt).toMatchObject({
      default: '03:00',
      label: 'Sub',
    });
  });
});
