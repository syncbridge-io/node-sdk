import { expect } from 'expect';
import {
  App,
  AppBase,
  decodeProfileSilent,
  decodeValues,
  DefineVariable,
  encodeProfile,
  ExtensionRegistry,
  secretDecryptor,
  secretEncryptor,
  VariableType,
} from '../../src/index.js';

const KEY = 'my-secret-key';

class AuthVariables {
  @DefineVariable({ required: true })
  declare user: string;

  @DefineVariable({ type: VariableType.Secret, required: true })
  declare password: string;
}

class ProxyVariables {
  @DefineVariable({ required: true })
  declare host: string;

  @DefineVariable({
    type: VariableType.Integer,
    required: true,
    minValue: 1,
    maxValue: 65535,
  })
  declare port: number;

  @DefineVariable({ type: VariableType.Enum, enumValues: ['http', 'socks5'] })
  declare kind?: string;

  @DefineVariable({ type: VariableType.Secret })
  declare token?: string;

  @DefineVariable({ default: 30 })
  declare timeout: number;

  /* No switch beside it, and one with a switch of its own */
  @DefineVariable({ variables: AuthVariables })
  declare auth?: AuthVariables;

  @DefineVariable({ default: false })
  declare tls_enabled: boolean;

  @DefineVariable({ variables: AuthVariables })
  declare tls?: AuthVariables;
}

class RowVariables {
  @DefineVariable()
  declare proxy_enabled: boolean;

  @DefineVariable({ variables: ProxyVariables })
  declare proxy?: ProxyVariables;
}

class SwitchVariables {
  @DefineVariable({ default: false })
  declare proxy_enabled: boolean;

  @DefineVariable({ variables: ProxyVariables, required: true })
  declare proxy: ProxyVariables;

  @DefineVariable({ default: true })
  declare auth_enabled: boolean;

  @DefineVariable({ variables: AuthVariables })
  declare auth?: AuthVariables;

  @DefineVariable({ default: false })
  declare hops_enabled: boolean;

  @DefineVariable({ variables: ProxyVariables, isArray: true, minOccurs: 2 })
  declare hops?: ProxyVariables[];

  @DefineVariable({ variables: RowVariables, isArray: true })
  declare rows?: RowVariables[];
}

@App({ className: 'SwitchApp' })
class SwitchApp extends AppBase {
  @App.UseVariables(SwitchVariables)
  declare values: SwitchVariables;
}

describe('A group switched off', () => {
  before(() => ExtensionRegistry.registerClass(SwitchApp));

  const profile = (values?: Record<string, any>): any => ({
    id: 'switch',
    displayName: 'Switch',
    appUri: (SwitchApp as any).uri,
    values,
  });
  const decode = (values: any, options = {}) => {
    const r = decodeProfileSilent(profile(values), {
      cryptoSecretKey: KEY,
      ...options,
    });
    return {
      values: r.result ? (r.profile.values as any) : undefined,
      issues: (r.issues || []).map((i: any) => `${i.location}: ${i.message}`),
    };
  };
  const encode = (values: any, options = {}): any =>
    encodeProfile(profile(values), { cryptoSecretKey: KEY, ...options }).values;
  const at = (issues: string[]) => issues.map(i => i.split(':')[0]).sort();

  it('should refuse nothing, its required settings missing or its values wrong', () => {
    for (const given of [
      {},
      { proxy: {} },
      { proxy: null },
      { proxy_enabled: false, proxy: {} },
      { proxy_enabled: null, proxy: { host: 'h' } },
      { proxy_enabled: 'false', proxy: { host: 'h' } },
      { proxy_enabled: false, proxy: { kind: '' } },
      { proxy_enabled: false, proxy: { port: 'abc' } },
      { proxy_enabled: false, proxy: { port: 0 } },
      { proxy_enabled: false, proxy: { auth: {} } },
      { proxy_enabled: false, proxy: { tls_enabled: true, tls: {} } },
      { hops: [] },
      { hops: [{}, null] },
    ])
      expect(decode(given).issues).toEqual([]);
  });

  it('should be checked as before while its switch is on', () => {
    expect(at(decode({ proxy_enabled: true, proxy: {} }).issues)).toEqual([
      'values/proxy/host',
      'values/proxy/port',
    ]);
    expect(at(decode({ proxy_enabled: true }).issues)).toEqual([
      'values/proxy',
    ]);
    /* On by its default */
    expect(at(decode({ auth: { user: 'u' } }).issues)).toEqual([
      'values/auth/password',
    ]);
    expect(decode({ auth_enabled: false, auth: { user: 'u' } }).issues).toEqual(
      [],
    );
    /* One inside it by its own switch */
    const proxy = { host: 'h', port: 1080 };
    expect(
      decode({ proxy_enabled: true, proxy: { ...proxy, tls: {} } }).issues,
    ).toEqual([]);
    expect(
      at(
        decode({
          proxy_enabled: true,
          proxy: { ...proxy, tls_enabled: true, tls: {} },
        }).issues,
      ),
    ).toEqual(['values/proxy/tls/password', 'values/proxy/tls/user']);
    /* A switch that is no boolean is refused, and its group checked */
    expect(at(decode({ proxy_enabled: 'x', proxy: proxy }).issues)).toEqual([
      'values/proxy_enabled',
    ]);
  });

  it('should go by the switch of each row', () => {
    expect(
      at(
        decode({
          rows: [
            { proxy_enabled: false, proxy: {} },
            { proxy: { host: 'h' } },
            { proxy_enabled: true, proxy: { host: 'h' } },
          ],
        }).issues,
      ),
    ).toEqual(['values/rows/proxy/port']);
  });

  it('should be a switch only as a Boolean defined beside the group', () => {
    const group = {
      type: VariableType.Nested,
      variables: { a: { type: VariableType.String, required: true } },
    };
    const result = (defs: any, values: any) =>
      decodeValues({ g: group, ...defs }, values).result;
    expect(result({}, { g_enabled: false, g: {} })).toBe(false);
    expect(
      result({ g_enabled: { type: VariableType.String } }, { g: {} }),
    ).toBe(false);
    /* Of a plugin's or a card action's values alike */
    expect(
      result({ g_enabled: { type: VariableType.Boolean } }, { g: {} }),
    ).toBe(true);
    /* One the app fixed is as it is fixed, whatever is given */
    const fixed = (value: boolean) => ({
      g_enabled: { type: VariableType.Boolean, ignored: true, default: value },
    });
    expect(result(fixed(true), { g_enabled: false, g: {} })).toBe(false);
    expect(result(fixed(false), { g_enabled: true, g: {} })).toBe(true);
  });

  it('should pass its values on: of their types where they can be, else as written', () => {
    expect(
      decode({ proxy: { host: 'h', port: '1080', kind: '' } }).values.proxy,
    ).toMatchObject({ host: 'h', port: 1080, kind: '', timeout: 30 });
    expect(decode({ proxy: { port: 'abc' } }).values.proxy.port).toBe('abc');
    expect(decode({ hops: [{ port: '1' }] }).values.hops).toMatchObject([
      { port: 1 },
    ]);
  });

  it('should keep its values through a save: decoded, encoded and decoded again', () => {
    const written = {
      proxy_enabled: false,
      proxy: {
        host: 'h',
        port: 'abc',
        kind: '',
        token: 't0ken',
        auth: { password: 'pass' },
      },
      hops: [{ token: 'hop' }],
      rows: [{ proxy_enabled: false, proxy: { token: 'row' } }],
    };
    const stored = encode(decode(written).values);
    /* No secret in clear */
    for (const secret of ['t0ken', 'pass', 'hop', 'row'])
      expect(JSON.stringify(stored)).not.toContain(`"${secret}"`);
    expect(secretDecryptor(KEY)(stored.proxy.token)).toBe('t0ken');
    expect(secretDecryptor(KEY)(stored.proxy.auth.password)).toBe('pass');
    /* None handed on sealed */
    const again = decode(stored);
    expect(again.issues).toEqual([]);
    expect(again.values).toMatchObject(written);
    /* Encoded as written, without a decode before */
    const direct = encode(written);
    expect(JSON.stringify(direct)).not.toContain('"t0ken"');
    expect(decode(direct).values).toMatchObject(written);
  });

  it('should leave out a secret that cannot be read, telling it', () => {
    const token = secretEncryptor('another-key')('t');
    const r = decode({ proxy: { host: 'h', token: 'sbscrt::AAAA' } });
    expect(r.values.proxy).toMatchObject({ host: 'h' });
    expect(r.values.proxy.token).toBe(undefined);
    expect(r.issues).toEqual([
      'values/proxy/token: A secret of a switched-off group cannot be read and is left out',
    ]);
    /* Stored, one sealed stays sealed and one not a text is not kept clear */
    expect(encode({ proxy: { token: 'sbscrt::AAAA' } }).proxy.token).toBe(
      'sbscrt::AAAA',
    );
    expect(encode({ proxy: { token: { a: 'clear' } } }).proxy.token).toBe(
      undefined,
    );
    /* Switched on, it is refused as before */
    expect(
      at(
        decode({ proxy_enabled: true, proxy: { host: 'h', port: 1, token } })
          .issues,
      ),
    ).toEqual(['values/proxy/token']);
  });

  it('should not take a switch that is a reference not resolved yet as off', () => {
    const options = { unresolved: true };
    const ref = '${{ vars.PROXY }}';
    expect(
      at(decode({ proxy_enabled: ref, proxy: {} }, options).issues),
    ).toEqual(['values/proxy/host', 'values/proxy/port']);
    /* One inside a switched-off group stays as written */
    const values = { proxy: { host: ref, token: ref } };
    expect(decode(values, options).values.proxy).toMatchObject(values.proxy);
    expect(encode(values, options).proxy).toMatchObject(values.proxy);
  });
});
