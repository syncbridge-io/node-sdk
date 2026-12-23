import { expect } from 'expect';
import {
  App,
  AppBase,
  decodeProfile,
  decodeValues,
  DefineVariable,
  ExtensionRegistry,
  VariableType,
} from '../../src/index.js';

class RangeVariables {
  @DefineVariable({
    type: VariableType.Number,
    required: true,
    default: 24005,
    minValue: 1,
    maxValue: 65535,
  })
  declare port: number;

  @DefineVariable({ type: VariableType.Number, minValue: 0 })
  declare offset?: number;

  @DefineVariable({ type: VariableType.String, pattern: '^[a-z]+$' })
  declare code?: string;

  @DefineVariable({
    type: VariableType.Number,
    isArray: true,
    minOccurs: 2,
    maxOccurs: 3,
  })
  declare ports?: number[];

  @DefineVariable({ type: VariableType.Number, integer: true, minValue: -5 })
  declare count?: number;

  @DefineVariable({ type: VariableType.Number, integer: true, isArray: true })
  declare counts?: number[];
}

@App({ displayName: 'Range' })
class RangeApp extends AppBase {
  @App.UseVariables(RangeVariables)
  declare values: RangeVariables;
}

function decode(values: Record<string, any>) {
  return decodeProfile({
    id: 'range',
    displayName: 'Range',
    appUri: (RangeApp as any).uri,
    values,
  }).values!;
}

describe('Profile Decode, variables with value rules', () => {
  before(async () => {
    await ExtensionRegistry.registerClass(RangeApp);
  });

  it('should apply the default before checking the range', () => {
    expect(decode({}).port).toBe(24005);
  });

  it('should coerce the value before checking the range', () => {
    expect(decode({ port: '8080' }).port).toBe(8080);
  });

  it('should accept the bounds themselves', () => {
    expect(decode({ port: 1 }).port).toBe(1);
    expect(decode({ port: 65535 }).port).toBe(65535);
  });

  it('should refuse values out of range', () => {
    expect(() => decode({ port: 0 })).toThrow(/greater than or equal to 1/);
    expect(() => decode({ port: 65536 })).toThrow(/65535/);
  });

  it('should check a minValue of 0', () => {
    expect(decode({ offset: 0 }).offset).toBe(0);
    expect(() => decode({ offset: -1 })).toThrow(/greater than or equal to 0/);
  });

  it('should leave an optional variable with rules unset', () => {
    const values = decode({});
    expect(values.offset).toBeUndefined();
    expect(values.code).toBeUndefined();
  });

  it('should check a pattern after the type', () => {
    expect(decode({ code: 'abc' }).code).toBe('abc');
    expect(() => decode({ code: 'ABC' })).toThrow();
  });

  it('should check the number of items and still validate each', () => {
    expect(decode({ ports: ['1', '2'] }).ports).toEqual([1, 2]);
    expect(() => decode({ ports: [1] })).toThrow();
    expect(() => decode({ ports: [1, 2, 3, 4] })).toThrow();
    expect(() => decode({ ports: [1, 'x'] })).toThrow();
  });

  describe('whole numbers only', () => {
    const REFUSED = /integer/;

    it('should take a whole number, written as a text too', () => {
      for (const [given, count] of [
        [7, 7],
        [0, 0],
        [-5, -5],
        ['5000', 5000],
        ['5.0', 5],
      ] as const)
        expect(decode({ count: given }).count).toBe(count);
      expect(decode({}).count).toBeUndefined();
    });

    it('should refuse a fraction, not round it, and check its range still', () => {
      for (const count of [5000.5, '5000.5', -0.1, Infinity])
        expect(() => decode({ count })).toThrow(REFUSED);
      expect(() => decode({ count: -6 })).toThrow(/greater than or equal/);
    });

    it('should check each item of a list', () => {
      expect(decode({ counts: [1, '2'] }).counts).toEqual([1, 2]);
      expect(() => decode({ counts: [1, 2.5] })).toThrow(REFUSED);
    });

    it('should take a fraction where it is not asked for, or turned off', () => {
      expect(decode({ offset: 3.5 }).offset).toBe(3.5);
      const number = { type: VariableType.Number, integer: false };
      expect(decodeValues({ n: number }, { n: 3.5 })).toMatchObject({
        result: true,
        values: { n: 3.5 },
      });
    });

    it('should check a default as a value given', () => {
      const number = { type: VariableType.Number, integer: true, default: 2.5 };
      expect(decodeValues({ n: number }, {}).result).toBe(false);
    });

    it('should be in the metadata, as its range is', () => {
      const { metadata } = ExtensionRegistry.getApp((RangeApp as any).uri);
      const { count, counts, offset } = JSON.parse(
        JSON.stringify(metadata),
      ).variables;
      expect(count).toMatchObject({ integer: true, minValue: -5 });
      expect(counts).toMatchObject({ integer: true, isArray: true });
      expect(offset).not.toHaveProperty('integer');
    });
  });
});
