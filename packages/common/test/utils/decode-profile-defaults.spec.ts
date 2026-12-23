import { expect } from 'expect';
import {
  App,
  AppBase,
  decodeProfile,
  decodeValues,
  DefineVariable,
  encodeProfile,
  ExtensionRegistry,
  secretDecryptor,
  type VariableMetadataRecord,
  VariableType,
} from '../../src/index.js';

const LANGUAGES = ['tr', 'de-AT'];

class RangeVariables {
  @DefineVariable({ type: VariableType.String, required: true })
  declare name: string;

  @DefineVariable({ type: VariableType.Number, default: 1 })
  declare step: number;
}

class DefaultsVariables {
  @DefineVariable({
    type: VariableType.Enum,
    isArray: true,
    enumValues: LANGUAGES,
    default: LANGUAGES,
  })
  declare languages: string[];

  @DefineVariable({
    variables: RangeVariables,
    isArray: true,
    required: true,
    default: [{ name: 'all' }],
  })
  declare ranges: RangeVariables[];
}

@App({ className: 'DefaultsApp' })
class DefaultsApp extends AppBase {
  @App.UseVariables(DefaultsVariables)
  declare values: DefaultsVariables;
}

describe('Defaults of a profile', () => {
  before(() => ExtensionRegistry.registerClass(DefaultsApp));

  const profile = (values?: Record<string, any>): any => ({
    id: 'defaults',
    displayName: 'Defaults',
    appUri: (DefaultsApp as any).uri,
    values,
  });

  /** The value of one variable, or what is wrong with it */
  const decode = (variable: any, values = {}, options = {}) => {
    const r = decodeValues(
      { x: variable } as VariableMetadataRecord,
      values,
      options,
    );
    return r.result ? r.values.x : r.issues.map(i => i.message);
  };

  describe('of a list', () => {
    it('should be the list left out, of values and of groups, decoded and encoded', () => {
      const expected = {
        languages: ['tr', 'de-AT'],
        ranges: [{ name: 'all', step: 1 }],
      };
      expect(decodeProfile(profile()).values).toEqual(expected);
      expect(encodeProfile(profile()).values).toEqual(expected);
      expect(decodeProfile(profile({ languages: null })).values).toEqual(
        expected,
      );
    });

    it('should leave a list given as it is, an empty one too', () => {
      const values = { languages: ['tr'], ranges: [] };
      expect(decodeProfile(profile(values)).values).toEqual(values);
      expect(encodeProfile(profile(values)).values).toEqual(values);
    });

    it('should give each profile its own copy', () => {
      const { values } = decodeProfile(profile());
      values!.languages.push('en');
      values!.ranges[0].name = 'one';
      expect(decodeProfile(profile()).values).toEqual({
        languages: ['tr', 'de-AT'],
        ranges: [{ name: 'all', step: 1 }],
      });
    });

    it('should not be set with setDefaultValues false', () => {
      const list = { type: 'string', isArray: true, default: ['a'] };
      expect(decode(list, {}, { setDefaultValues: false })).toBeUndefined();
    });

    it("should be checked by the list's rules and its items', as a value given is", () => {
      const list = { type: 'number', isArray: true, maxValue: 5, maxOccurs: 2 };
      expect(decode({ ...list, default: [1, 5] })).toEqual([1, 5]);
      expect(decode({ ...list, default: [6] })).toHaveLength(1);
      expect(decode({ ...list, default: [1, 2, 3] })).toHaveLength(1);
      /* No item's default: one of null is refused as without a default */
      expect(decode({ ...list, default: [1] }, { x: [null] })).toEqual(
        decode(list, { x: [null] }),
      );
    });
  });

  describe('of an ignored setting', () => {
    it('should be its value, left out or given', () => {
      for (const variable of [
        { type: 'string', default: 'a', other: 'b' },
        { type: 'number', default: 0, other: 1 },
        { type: 'string', isArray: true, default: ['a'], other: ['b'] },
        { type: 'number', required: true, default: 1, other: 'wrong' },
      ])
        for (const values of [{}, { x: variable.other }])
          expect(decode({ ...variable, ignored: true }, values)).toEqual(
            variable.default,
          );
      expect(
        decode({ type: 'string', ignored: true, default: null }, { x: 'a' }),
      ).toBeNull();
      expect(
        decode({ type: 'string', ignored: true }, { x: 'a' }),
      ).toBeUndefined();
    });
  });

  it('should seal the default of a secret as it is encoded', async () => {
    class SecretVars {
      @DefineVariable({
        type: VariableType.Secret,
        ignored: true,
        default: 'open',
      })
      declare key: string;
    }
    @App({ className: 'DefaultSecretApp' })
    class DefaultSecretApp extends AppBase {
      @App.UseVariables(SecretVars)
      declare values: SecretVars;
    }
    await ExtensionRegistry.registerClass(DefaultSecretApp);
    const { values } = encodeProfile(
      { ...profile({}), appUri: (DefaultSecretApp as any).uri },
      { cryptoSecretKey: 'k' },
    );
    expect(values!.key).toMatch(/^sbscrt::/);
    expect(secretDecryptor('k')(values!.key)).toBe('open');
  });
});
