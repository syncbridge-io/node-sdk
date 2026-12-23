import { expect } from 'expect';
import {
  App,
  AppBase,
  AppFactory,
  Component,
  ComponentBase,
  type ConfigChangeRequest,
  DefineVariable,
  escapeValueRefs,
  ExtensionRegistry,
  type Profile,
  resolveValueRefs,
  VariableType,
} from '../../src/index.js';

class Range {
  @DefineVariable({ type: VariableType.String })
  declare text?: string;
}

class TestDef {
  @DefineVariable({ type: VariableType.String, required: true })
  declare code: string;

  @DefineVariable({ type: VariableType.String })
  declare name?: string;

  @DefineVariable({ type: VariableType.Number, default: 2, required: true })
  declare digits: number;

  @DefineVariable({ type: VariableType.BigInt })
  declare serial?: bigint;

  @DefineVariable({ variables: Range, isArray: true })
  declare ranges?: Range[];
}

class DefaultCode extends TestDef {
  @DefineVariable({ type: VariableType.String, default: 'X' })
  declare code: string;
}

const managed = {
  unique: 'code',
  update: ['name', 'digits', 'serial', 'ranges'],
};
const LIST = { isArray: true, hotPlug: true, managed } as const;

class LabGroup {
  /* Its group's hotPlug is its own */
  @DefineVariable({ variables: TestDef, isArray: true, managed })
  declare tests?: TestDef[];
}

class DeviceVariables {
  @DefineVariable({ variables: TestDef, ...LIST })
  declare tests?: TestDef[];

  @DefineVariable({
    variables: DefaultCode,
    ...LIST,
    managed: { unique: 'code' },
  })
  declare defaulted?: DefaultCode[];

  @DefineVariable({ variables: LabGroup, hotPlug: true })
  declare lab?: LabGroup;

  @DefineVariable({ variables: TestDef, isArray: true, hotPlug: true })
  declare closed?: TestDef[];
}

let started: Promise<unknown> | undefined;

@Component({ className: 'AppendDevice' })
class AppendDevice extends ComponentBase {
  @Component.UseVariables(DeviceVariables)
  declare values: DeviceVariables;

  protected async _start(signal?: AbortSignal) {
    await super._start(signal);
    started = this.addConfigRow('tests', { code: 'START' });
    await started;
  }
}

@App({ className: 'AppendApp' })
class AppendApp extends AppBase {
  @App.UseVariables(DeviceVariables)
  declare values: DeviceVariables;

  @App.UseComponent({ uri: AppendDevice.uri, multiple: true, hotPlug: true })
  declare readonly devices: Record<string, AppendDevice>;

  /** Its slot turns off what the class allows */
  @App.UseComponent({ variables: { tests: { hotPlug: false } } })
  declare readonly cold?: AppendDevice;

  /** Its slot names what may be changed anew, once wrongly */
  @App.UseComponent({
    variables: {
      tests: { managed: { unique: 'code', update: ['name'] } },
      defaulted: { managed: { unique: 'none' } },
    },
  })
  declare readonly narrow?: AppendDevice;
}

describe('Configuration rows', () => {
  let asked: ConfigChangeRequest[];
  let app: AppendApp;
  let answer: () => Promise<any>;

  before(async () => {
    await ExtensionRegistry.registerClass(AppendDevice);
    await ExtensionRegistry.registerClass(AppendApp);
  });

  const profile = (...keys: string[]) =>
    ({
      id: 'a1',
      displayName: 'Append',
      appUri: (AppendApp as any).uri,
      components: Object.fromEntries(
        keys.map(k => [k, { uri: (AppendDevice as any).uri }]),
      ),
    }) as unknown as Profile;

  const options = {
    changeConfig: async (request: ConfigChangeRequest) => {
      asked.push(request);
      return answer();
    },
  };

  beforeEach(async () => {
    asked = [];
    started = undefined;
    answer = async () => ({ added: true });
    app = await AppFactory.createApp<AppendApp>(
      profile('devices[a]', 'cold', 'narrow'),
      options,
    );
  });

  afterEach(() => app.stop());

  const code = (c: string) => ({ code: `CONFIG_CHANGE_${c}` });

  it("should hand the host the element's path, the list, and the row checked, as a profile holds it", async () => {
    expect(
      await app.addConfigRow('tests', {
        code: 5,
        serial: 12n,
        ranges: [{ text: '1-2' }],
        other: 1,
      }),
    ).toEqual({ added: true });
    answer = async () => ({ added: false });
    expect(
      await app.devices.a.addConfigRow('lab.tests', { code: 'A', digits: 0 }),
    ).toEqual({ added: false });
    expect(asked).toEqual([
      {
        op: 'add',
        path: '',
        name: 'tests',
        row: {
          code: '5',
          digits: 2,
          serial: '12',
          ranges: [{ text: '1-2' }],
        },
      },
      {
        op: 'add',
        path: 'devices[a]',
        name: 'lab.tests',
        row: { code: 'A', digits: 0 },
      },
    ]);
  });

  it('should write a text that looks like a reference so that it stays that text', async () => {
    const texts = ['${{ secrets.KEY }}', 'a ${{ b $${{ c', '$$${{ vars.X }}'];
    await app.addConfigRow('tests', {
      code: texts[0],
      name: texts[1],
      ranges: [{ text: texts[2] }],
    });
    const { row } = asked[0] as ConfigChangeRequest.Add;
    expect(row.code).toBe('$${{ secrets.KEY }}');
    const read = resolveValueRefs(
      { values: { row } } as unknown as Profile,
      () => 'LEAKED',
    );
    expect(read.errors).toEqual([]);
    expect(read.profile.values!.row).toMatchObject({
      code: texts[0],
      name: texts[1],
      ranges: [{ text: texts[2] }],
    });
    expect(escapeValueRefs({ a: ['x', 1, null, true] })).toEqual({
      a: ['x', 1, null, true],
    });
  });

  it('should refuse a row not complete or not valid, telling where, before the host is asked', async () => {
    const issues = async (row: any, list = 'tests') => {
      const e: any = await app.addConfigRow(list, row).then(
        () => undefined,
        err => err,
      );
      expect(e).toMatchObject(code('INVALID'));
      return e.issues.map((i: any) => i.location);
    };
    expect(await issues({ name: 'A' })).toEqual(['code']);
    expect(await issues({ code: '' })).toEqual(['code']);
    expect(await issues({ code: ' ' })).toEqual(['code']);
    expect(await issues({ code: 'A', digits: 'x' })).toEqual(['digits']);
    /* A default is no row's own */
    expect(await issues({ name: 'A' }, 'defaulted')).toEqual(['code']);
    for (const row of [undefined, null, 'A', [{ code: 'A' }]])
      expect(await issues(row)).toEqual([undefined]);
    expect(asked).toEqual([]);
  });

  it('should refuse what is not an managed list, or no longer as its slot has it', async () => {
    for (const name of [
      'closed',
      'none',
      'lab',
      'lab.none',
      'tests.ranges',
      'constructor',
      '',
    ])
      await expect(app.addConfigRow(name, { code: 'A' })).rejects.toMatchObject(
        code('NOT_ALLOWED'),
      );
    await expect(
      (app as any).cold.addConfigRow('tests', { code: 'A' }),
    ).rejects.toMatchObject({
      ...code('NOT_ALLOWED'),
      message: expect.stringContaining('hotPlug'),
    });
    expect(asked).toEqual([]);
  });

  it('should keep to the managed its slot gives', async () => {
    const narrow = app.narrow!;
    answer = async () => ({ found: true, updated: true });
    await narrow.updateConfigRow('tests', 'A', { name: 'B' });
    expect(asked).toMatchObject([{ path: 'narrow', values: { name: 'B' } }]);
    await expect(
      narrow.updateConfigRow('tests', 'A', { digits: 3 }),
    ).rejects.toMatchObject(code('NOT_ALLOWED'));
    await expect(
      narrow.addConfigRow('defaulted', { code: 'A' }),
    ).rejects.toMatchObject({
      ...code('NOT_ALLOWED'),
      message: expect.stringContaining('"none", is not a field'),
    });
    /* The class's own is as it was */
    await app.devices.a.updateConfigRow('tests', 'A', { digits: 3 });
    expect(asked).toHaveLength(2);
  });

  it('should keep every digit of a big integer', async () => {
    const serial = 9007199254740993n;
    await app.addConfigRow('tests', { code: 'A', serial });
    await app.addConfigRow('tests', { code: 'B', serial: String(serial) });
    await app.updateConfigRow('tests', 'A', { serial: -serial });
    expect(asked).toMatchObject([
      { row: { serial: '9007199254740993' } },
      { row: { serial: '9007199254740993' } },
      { values: { serial: '-9007199254740993' } },
    ]);
  });

  it("should tell the host's refusal by its code, any other failure as failed, and none given as not supported", async () => {
    const fails = (error: unknown) => {
      answer = async () => {
        throw error;
      };
      return expect(app.addConfigRow('tests', { code: 'A' })).rejects;
    };
    await fails({ code: 'CONFIG_CHANGE_FULL', message: 'Full' }).toMatchObject({
      ...code('FULL'),
      message: 'Full',
    });
    await fails(
      Object.assign(new Error('Closed'), { code: 'EPIPE' }),
    ).toMatchObject({ ...code('FAILED'), message: 'Closed' });
    await fails('gone').toMatchObject({ ...code('FAILED'), message: 'gone' });
    const other = await AppFactory.createApp<AppendApp>(profile());
    await expect(
      other.addConfigRow('tests', { code: 'A' }),
    ).rejects.toMatchObject(code('NOT_SUPPORTED'));
  });

  it('should add from an entry put in as the app runs, from its own start', async () => {
    app = await AppFactory.createApp<AppendApp>(profile('devices[a]'), options);
    await app.start();
    asked = [];
    started = undefined;
    await AppFactory.updateApp(
      app,
      profile('devices[a]', 'devices[b]'),
      options,
    );
    while (!started) await new Promise(r => setTimeout(r, 5));
    expect(await started).toEqual({ added: true });
    expect(asked.map(r => r.path)).toEqual(['devices[b]']);
  });

  describe('changing a row', () => {
    beforeEach(() => {
      answer = async () => ({ found: true, updated: true });
    });

    it('should hand the host the fields given alone, checked, as a profile holds them, null for one emptied', async () => {
      expect(
        await app.devices.a.updateConfigRow('lab.tests', 'A', {
          name: '${{ secrets.KEY }}',
          digits: '3',
          serial: 12n,
          ranges: undefined,
        }),
      ).toEqual({ found: true, updated: true });
      answer = async () => ({ found: false, updated: false });
      expect(
        await app.updateConfigRow('tests', 5, { name: null, ranges: [{}] }),
      ).toEqual({ found: false, updated: false });
      expect(asked).toEqual([
        {
          op: 'update',
          path: 'devices[a]',
          name: 'lab.tests',
          key: 'A',
          values: { name: '$${{ secrets.KEY }}', digits: 3, serial: '12' },
        },
        {
          op: 'update',
          path: '',
          name: 'tests',
          /* As the row's own type is */
          key: '5',
          values: { ranges: [{}], name: null },
        },
      ]);
    });

    it('should find a row by a key written as its unique is', async () => {
      await app.updateConfigRow('tests', '${{ vars.X }}', { name: 'A' });
      await app.addConfigRow('tests', { code: '${{ vars.X }}' });
      const [update, add] = asked as any[];
      expect(update.key).toBe(add.row.code);
    });

    it('should refuse a field its module does not name, a value not valid, a required one emptied, no key', async () => {
      const fails = (key: any, values: any, list = 'tests') =>
        expect(app.updateConfigRow(list, key, values)).rejects;
      for (const values of [
        { code: 'B' },
        { other: 1 },
        { name: 'B', code: 'B' },
      ])
        await fails('A', values).toMatchObject(code('NOT_ALLOWED'));
      await fails('A', { name: 'B' }, 'closed').toMatchObject(
        code('NOT_ALLOWED'),
      );
      /* Rows are only added where no field is named */
      await fails('A', { name: 'B' }, 'defaulted').toMatchObject(
        code('NOT_ALLOWED'),
      );
      await fails('A', { digits: 'x' }).toMatchObject({
        ...code('INVALID'),
        issues: [{ location: 'digits', message: expect.any(String) }],
      });
      await fails('A', { digits: null }).toMatchObject({
        ...code('INVALID'),
        issues: [{ location: 'digits', message: expect.any(String) }],
      });
      for (const key of [undefined, null, '', ' '])
        await fails(key, { name: 'B' }).toMatchObject(code('INVALID'));
      for (const values of [undefined, null, 'B', ['B']])
        await fails('A', values).toMatchObject(code('INVALID'));
      expect(asked).toEqual([]);
    });
  });

  describe('its definition', () => {
    it('should be in the metadata of the class', () => {
      const { metadata } = ExtensionRegistry.getApp((AppendApp as any).uri);
      expect(metadata.variables!.tests.managed).toEqual(managed);
      expect(JSON.parse(JSON.stringify(metadata)).variables.lab).toMatchObject({
        hotPlug: true,
        variables: { tests: { managed } },
      });
    });

    it('should refuse the class where the list could not take rows', async () => {
      class Login {
        @DefineVariable({ type: VariableType.Secret })
        declare password?: string;
      }
      class Values {
        @DefineVariable({
          type: VariableType.String,
          isArray: true,
          required: true,
        })
        declare list?: string[];

        @DefineVariable({ type: VariableType.String })
        declare optional?: string;

        @DefineVariable({ type: VariableType.Boolean, required: true })
        declare flag?: boolean;

        @DefineVariable({ type: VariableType.String, required: true })
        declare code: string;

        @DefineVariable({ type: VariableType.Secret })
        declare key?: string;

        @DefineVariable({ variables: Login })
        declare login?: Login;
      }
      class ColdGroup {
        @DefineVariable({
          variables: Values,
          ...LIST,
          managed: { unique: 'code' },
        })
        declare rows?: Values[];
      }
      const refused = async (define: any) => {
        class Vars {}
        DefineVariable(define)(Vars.prototype, 'x');
        class Refused extends AppBase {}
        App.UseVariables(Vars)(Refused.prototype, 'values');
        App({ className: 'Refused' })(Refused);
        return ExtensionRegistry.registerClass(Refused).then(
          () => 'taken',
          (e: any) => e.message,
        );
      };
      const LISTED = { ...LIST, managed: { unique: 'code' } };
      const list = { ...LISTED, variables: Values };
      expect(await refused(list)).toBe('taken');
      class Numbered {
        @DefineVariable({ type: VariableType.Integer, required: true })
        declare code: number;
      }
      expect(await refused({ ...LISTED, variables: Numbered })).toBe('taken');
      for (const [define, why] of [
        [{ ...list, isArray: false }, /"x" is managed: .*list of groups/],
        [
          { type: 'string', isArray: true, hotPlug: true, managed },
          /list of groups/,
        ],
        [{ ...list, hotPlug: undefined }, /it needs hotPlug/],
        /* Itself hotPlug, in a group that is not: never taken in live */
        [{ variables: ColdGroup }, /"x\.rows" is managed: it needs hotPlug/],
        [
          { variables: ColdGroup, isArray: true, hotPlug: true },
          /it is within a list/,
        ],
        [{ ...list, managed: { unique: 'none' } }, /"none", is not a field/],
        [{ ...list, managed: { unique: 'list' } }, /a text or a number/],
        [{ ...list, managed: { unique: 'flag' } }, /a text or a number/],
        [{ ...list, managed: { unique: 'optional' } }, /to be required/],
        ...(
          [
            ['code', /its update names "code", which tells the row apart/],
            ['none', /"none", which is not a field/],
            ['login.password', /which is not a field/],
            ['key', /"key", which holds a secret/],
            ['login', /"login", which holds a secret/],
          ] as const
        ).map(([field, told]) => [
          { ...list, managed: { unique: 'code', update: ['optional', field] } },
          told,
        ]),
      ] as [any, RegExp][])
        expect(await refused(define)).toMatch(why);
      expect(await refused({ variables: ColdGroup, hotPlug: true })).toBe(
        'taken',
      );
    });
  });
});
