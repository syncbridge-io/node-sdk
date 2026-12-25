import { expect } from 'expect';
import {
  compareMetadata,
  type ElementDefinition,
  isMajorChange,
} from '../src/commands/compare-published.js';

const app = (def: Partial<ElementDefinition>): ElementDefinition => ({
  classType: 'app',
  className: 'Gw',
  ...def,
});

describe('A version compared with the last published one', () => {
  it('should pass what is declared: a class, a slot, a setting, a choice renamed', () => {
    const before = [
      app({
        className: 'OldGw',
        variables: {
          address: { type: 'string' as any },
          mode: { type: 'enum' as any, enumValues: ['tcp', 'udp'] },
        },
        components: { conn: { interfaceUri: 'p:Io', required: true } },
      }),
    ];
    const now = [
      app({
        formerly: ['OldGw'],
        variables: {
          host: { type: 'string' as any, formerly: ['address'] },
          mode: {
            type: 'enum' as any,
            enumValues: ['tcp-client', 'udp'],
            formerlyValues: { tcp: 'tcp-client' },
          },
          timeout: { type: 'number' as any, required: true, default: 30 },
        },
        components: {
          link: { interfaceUri: 'p:Io', required: true, formerly: ['conn'] },
        },
      }),
    ];
    expect(compareMetadata(before, now, { major: false })).toEqual({
      errors: [],
      warnings: [],
    });
  });

  it('should refuse what a profile cannot be carried across, in a version not a major', () => {
    const before = [
      app({
        variables: {
          port: { type: 'number' as any },
          mode: { type: 'enum' as any, enumValues: ['tcp', 'udp'] },
          tls: {
            type: 'nested' as any,
            variables: { cert: { type: 'string' as any } },
          },
        },
        components: { conn: { interfaceUri: 'p:Io' } },
      }),
      { classType: 'component', className: 'Gone' },
      { classType: 'plugin', className: 'NotCompared' },
    ];
    const now = [
      app({
        variables: {
          mode: { type: 'enum' as any, enumValues: ['udp'] },
          tls: { type: 'nested' as any, variables: {} },
          user: { type: 'string' as any, required: true },
        },
        components: { sink: { interfaceUri: 'p:Io', required: true } },
      }),
    ];
    const minor = compareMetadata(before, now, { major: false });
    expect(minor.warnings).toEqual([]);
    expect(minor.errors).toEqual([
      'Gw.mode: choice "tcp" no longer there - declare what it is now with formerlyValues',
      'Gw.tls.cert: a setting no longer there - its values are dropped; declare its new name with formerly',
      'Gw.user: a setting newly required with no default - a worker written before has no value for it',
      'Gw.port: a setting no longer there - its values are dropped; declare its new name with formerly',
      'Gw.sink: a component newly required - a worker written before has none',
      'Gw.conn: a component slot no longer there - declare its new name with formerly',
      'Gone: no longer in the package - a worker taking it cannot be carried; declare its new name with formerly',
    ]);
    /* A major tells them */
    const major = compareMetadata(before, now, { major: true });
    expect(major.errors).toEqual([]);
    expect(major.warnings).toEqual(minor.errors);
  });

  it("should tell, not refuse, what a group requires that was published without its settings' definitions", () => {
    const group = (variables?: any, type: any = 'nested') => ({
      type,
      variables,
    });
    const host = { type: 'string' as any, required: true };
    const compare = (was: any, now: any, major = false) =>
      compareMetadata(
        [app({ variables: was ? { proxy: was } : {} })],
        [app({ variables: { proxy: now } })],
        { major },
      );
    const told = (at: string) =>
      `Gw.proxy.${at}: required with no default, in a group published without its settings' definitions - whether it is new is not known, and a worker written before may have no value for it`;
    const now = group({
      host,
      port: { type: 'number', required: true, default: 1080 },
      user: { type: 'string' },
      auth: group({ name: host }),
    });
    /* As an `import type` leaves it: no type, no variables */
    for (const was of [{}, group(), group({})])
      for (const major of [false, true])
        expect(compare(was, now, major)).toEqual({
          errors: [],
          warnings: [told('host'), told('auth.name')],
        });

    const refused = (at: string) =>
      `Gw.proxy.${at}: a setting newly required with no default - a worker written before has no value for it`;
    /* Known settings: a new one is refused, and one of a new group in it */
    expect(compare(group({ user: { type: 'string' } }), now)).toEqual({
      errors: [refused('host'), refused('auth.name')],
      warnings: [],
    });
    /* A group itself new, and one that was a plain setting */
    expect(compare(undefined, now).errors).toEqual([
      refused('host'),
      refused('auth.name'),
    ]);
    expect(compare({ type: 'string' }, now).errors).toEqual([
      refused('host'),
      refused('auth.name'),
    ]);
    /* What is wrong with the version itself is refused still */
    expect(
      compare(
        {},
        group({
          host: { type: 'string', formerly: ['address'] },
          address: { type: 'string' },
        }),
      ).errors,
    ).toEqual(['Gw.proxy.host: formerly "address", a setting still']);
  });

  it('should refuse a former name still in use, in any version', () => {
    const now = [
      app({
        formerly: ['Other'],
        variables: {
          host: { type: 'string' as any, formerly: ['port'] },
          port: { type: 'number' as any },
          mode: {
            type: 'enum' as any,
            enumValues: ['a', 'b'],
            formerlyValues: { a: 'b' },
          },
        },
      }),
      { classType: 'component', className: 'Other' },
    ];
    expect(compareMetadata([], now, { major: true }).errors).toEqual([
      'Gw: formerly "Other", a class of the package still',
    ]);
    expect(compareMetadata([app({})], now, { major: true }).errors).toEqual([
      'Gw: formerly "Other", a class of the package still',
      'Gw.host: formerly "port", a setting still',
      'Gw.mode: formerlyValues "a", a choice still',
    ]);
  });

  it('should not compare the choices of a list that only suggests them', () => {
    const before = [
      app({
        variables: {
          device: { type: 'enum' as any, enumValues: ['/dev/ttyS0'] },
        },
      }),
    ];
    const now = [
      app({
        variables: {
          device: {
            type: 'enum' as any,
            enumValues: ['/dev/ttyS1'],
            enumStrict: false,
          },
        },
      }),
    ];
    expect(compareMetadata(before, now, { major: false }).errors).toEqual([]);
  });

  it("should compare a slot's settings by class, as it overrides them for one class of its oneOf", () => {
    const before = [
      app({
        components: { mirror: { interfaceUri: 'p:Io', required: true } },
      }),
    ];
    const slot = (variablesOf: any) => [
      app({
        components: {
          mirror: { interfaceUri: 'p:Io', required: true, variablesOf },
        },
      }),
    ];
    /* A default for one class, added in a minor */
    expect(
      compareMetadata(
        before,
        slot({ PacketCapture: { filter: { default: 'udp port 24000' } } }),
        { major: false },
      ),
    ).toEqual({ errors: [], warnings: [] });
    /* A former name still in use, told at the class it is for */
    expect(
      compareMetadata(
        before,
        slot({
          PacketCapture: {
            filter: { default: 'udp', formerly: ['expr'] },
            expr: { default: 'tcp' },
          },
        }),
        { major: true },
      ).errors,
    ).toEqual([
      'Gw.mirror.PacketCapture.filter: formerly "expr", a setting still',
    ]);
  });

  it('should refuse a slot turned multiple, or single, in a version not a major', () => {
    const before = [
      app({
        components: {
          bed: { interfaceUri: 'p:Io' },
          beds: { interfaceUri: 'p:Io', multiple: true },
        },
      }),
    ];
    const now = [
      app({
        components: {
          bedList: { interfaceUri: 'p:Io', multiple: true, formerly: ['bed'] },
          beds: { interfaceUri: 'p:Io' },
        },
      }),
    ];
    expect(compareMetadata(before, now, { major: false }).errors).toEqual([
      'Gw.bedList: now takes several components, by key - a worker written before is moved by migrateProfile',
      'Gw.beds: now takes one component, not several - a worker written before is moved by migrateProfile',
    ]);
  });

  it('should tell a major version, a 0.x minor as one', () => {
    expect(isMajorChange('1.4.2', '2.0.0')).toBe(true);
    expect(isMajorChange('1.4.2', '1.5.0')).toBe(false);
    expect(isMajorChange('0.3.1', '0.4.0')).toBe(true);
    expect(isMajorChange('0.3.1', '0.3.2')).toBe(false);
  });
});
