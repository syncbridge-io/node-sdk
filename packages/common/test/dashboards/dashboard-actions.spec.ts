import { expect } from 'expect';
import {
  App,
  AppBase,
  AppFactory,
  Component,
  ComponentBase,
  coreWidgetType,
  DashboardActions,
  type DashboardAskRequest,
  DashboardBase,
  type DashboardOp,
  DashboardSections,
  DefineVariable,
  EnumSource,
  ExtensionRegistry,
  type Profile,
  UseDashboard,
  VariableType,
  Widget,
  widgetIssues,
  widgetMetadataOf,
} from '../../src/index.js';

const template = { type: 'text' as const, value: 'row.name' };

/* One constant for several widgets */
const SHARED: readonly Widget.CardAction[] = Object.freeze([
  Object.freeze({
    name: 'inspect',
    label: Object.freeze({ en: 'Inspect', tr: 'İncele' }) as any,
    icon: 'search',
    when: ({ row }: Widget.ActionContext) => row.online === true,
  }),
  Object.freeze({
    name: 'erase',
    label: 'Erase',
    when: 'row.canErase' as const,
  }),
]);

interface Bed extends Widget.Row {
  name: string;
  online?: boolean;
  canErase?: boolean;
  seen?: Date;
}

@DashboardSections([{ id: 'more', dynamic: true }])
class ActionsDashboard extends DashboardBase {
  locked = false;

  @Widget.Cards({ template, actions: SHARED, max: 3 })
  declare readonly beds: Widget.Cards<Bed>;

  @Widget.Cards({ template, actions: SHARED })
  declare readonly rooms: Widget.Cards;

  @Widget.Cards({
    template,
    actions: [
      {
        name: 'unlock',
        label: 'Unlock',
        when: ({ dashboard }) => dashboard.locked,
      },
      {
        name: 'broken',
        label: 'Broken',
        when: () => {
          throw new Error('No such device');
        },
      },
      {
        name: 'late',
        label: 'Late',
        when: (async () => Promise.reject(new Error('late'))) as any,
      },
      { name: 'always', label: 'Always' },
    ],
  })
  declare readonly doors: Widget.Cards;

  @Widget.Cards({ template })
  declare readonly plain: Widget.Cards;
}

/** Its cards of the base's widget defined anew, with no action */
class QuietDashboard extends ActionsDashboard {
  @Widget.Cards({ template })
  declare readonly rooms: Widget.Cards;
}

@Component({ displayName: 'Actions component' })
class ActionsComponent extends ComponentBase {
  @UseDashboard({ title: 'Device' })
  declare readonly device: ActionsDashboard;
}

@App({ displayName: 'Actions app' })
class ActionsApp extends AppBase {
  @UseDashboard({
    title: 'Operations',
    include: [{ component: 'io', widgets: ['beds'] }],
  })
  declare readonly ops: ActionsDashboard;

  @UseDashboard({ title: 'Quiet' })
  declare readonly quiet: QuietDashboard;

  @App.UseComponent({ required: true })
  declare readonly io: ActionsComponent;
}

class DeviceInput {
  @DefineVariable({ type: VariableType.String, required: true })
  declare name: string;

  @DefineVariable({ type: VariableType.Number, minValue: 1 })
  declare port?: number;

  @DefineVariable({ type: VariableType.String })
  declare unit?: string;
}

class TextInput {
  @DefineVariable({ type: VariableType.Number, isArray: true })
  declare list?: number[];

  @DefineVariable({ type: VariableType.Number, isArray: true })
  declare chosenList?: number[];

  @DefineVariable({ type: VariableType.Number })
  declare chosen?: number;

  @DefineVariable({ type: VariableType.Boolean })
  declare flag?: boolean;

  @DefineVariable({ type: VariableType.Enum, enumValues: [1, 2] as any })
  declare level?: string;
}

class LimitVariables {
  @DefineVariable({ type: VariableType.Number, maxValue: 9 })
  declare tries?: number;

  @DefineVariable({ type: VariableType.Number, integer: true })
  declare count?: number;
}

class PlainInput {
  @DefineVariable({
    type: VariableType.BigInt,
    default: 5n as any,
    minValue: 2n as any,
  })
  declare serial: bigint;

  @DefineVariable({ type: VariableType.String, pattern: /^[A-Z]+$/ as any })
  declare code?: string;

  @DefineVariable({})
  declare limits?: LimitVariables;
}

class ListInput {
  @DefineVariable({ variables: LimitVariables, isArray: true })
  declare limits?: LimitVariables[];
}

class NestedListInput {
  @DefineVariable({})
  declare group?: ListInput;
}

class SecretInput {
  @DefineVariable({ type: VariableType.Secret })
  declare password: string;
}

class SourceInput {
  @DefineVariable({
    type: VariableType.Enum,
    enumSource: EnumSource.SerialPorts,
  })
  declare port?: string;
}

/** A helper handed the cards of any row */
function handle(cards: Widget.Cards, name: string, done: () => void) {
  return cards.onAction(name, () => done());
}

describe("A card's actions", () => {
  let sent: DashboardOp[];
  let warned: string[];
  let actions: DashboardActions;
  let app: ActionsApp;

  before(async () => {
    await ExtensionRegistry.registerClass(ActionsComponent);
    await ExtensionRegistry.registerClass(ActionsApp);
  });

  beforeEach(async () => {
    sent = [];
    warned = [];
    actions = new DashboardActions();
    actions.open();
    const logger: any = { warn: (m: string) => warned.push(m) };
    logger.child = () => logger;
    app = await AppFactory.createApp<ActionsApp>(
      {
        id: 'p1',
        displayName: 'Actions',
        appUri: (ActionsApp as any).uri,
        components: { io: { uri: (ActionsComponent as any).uri } },
      } as unknown as Profile,
      {
        logger,
        dashboardSink: op => sent.push(op),
        dashboardActions: actions,
      },
    );
  });

  const run = (
    action: string,
    key = 'b1',
    ask?: (r: DashboardAskRequest) => unknown,
    widget = 'ops/beds',
  ) =>
    actions.run(
      { widget, action, key, user: { name: 'ayse' }, id: 'r1' },
      ask ? { ask: async r => ask(r) } : {},
    );

  const actionsOf = (op: DashboardOp) =>
    op.op === 'upsert' ? op.actions : undefined;

  describe('defined', () => {
    it('should tell their names, labels and icons in the metadata, never their functions', () => {
      const beds = app[AppFactory.METADATA_KEY].dashboards.ops.widgets.find(
        (w: any) => w.id === 'beds',
      );
      const told = [
        {
          name: 'inspect',
          label: { en: 'Inspect', tr: 'İncele' },
          icon: 'search',
        },
        { name: 'erase', label: 'Erase' },
      ];
      expect(beds.properties.actions).toEqual(told);
      expect(beds.actions).toBeUndefined();
      const defined = Widget.cards({ template, actions: SHARED });
      const metadata = widgetMetadataOf('x', defined);
      expect(metadata.properties?.actions).toEqual(told);
      expect(JSON.parse(JSON.stringify(metadata))).toEqual({ ...metadata });
      expect(widgetIssues(metadata, coreWidgetType(metadata.type))).toEqual([]);
    });

    it('should refuse a name twice or not one, no label, an icon not a name, more than 10, a when not a binding', () => {
      const issues = (list: any[]) => {
        const cards = Widget.cards({ template, actions: list });
        return widgetIssues(
          widgetMetadataOf('x', cards),
          coreWidgetType(cards.type),
        );
      };
      expect(
        issues([
          { name: 'a', label: 'A' },
          { name: 'a', label: { english: 'A' } },
          { name: 'b c', label: 'B' },
          { name: 'd', icon: 5 },
        ]),
      ).toEqual([
        'the action "a" is named twice',
        'the action "a" needs a label: a text, or text by language',
        '"b c" is not an action\'s name: letters, digits, _ and -',
        'the action "d" needs a label: a text, or text by language',
        'the action "d": its icon is a name',
      ]);
      expect(
        issues(
          Array.from({ length: 11 }, (_, i) => ({ name: `a${i}`, label: 'A' })),
        ),
      ).toEqual(['at most 10 actions']);
      expect(() => issues([{ name: 'a', label: 'A', when: 'online' }])).toThrow(
        /"a": its when is a function or binds row\.<field>/,
      );
    });
  });

  describe('offered', () => {
    it('should send each row with those whose when holds and that have a handler, a handler coming or going telling them anew', () => {
      const { beds } = app.ops;
      beds.upsert('b1', { name: 'A', online: true, canErase: true });
      beds.upsert('b2', { name: 'B', online: false });
      expect(sent.map(actionsOf)).toEqual([[], []]);
      sent.length = 0;
      const remove = beds.onAction('inspect', () => undefined);
      beds.onAction('erase', () => undefined);
      expect(sent).toEqual([
        {
          op: 'actions',
          widget: 'ops/beds',
          rows: [{ key: 'b1', actions: ['inspect'] }],
        },
        {
          op: 'actions',
          widget: 'ops/beds',
          rows: [{ key: 'b1', actions: ['inspect', 'erase'] }],
        },
      ]);
      sent.length = 0;
      beds.replace({ b2: { name: 'B', online: true } });
      remove();
      remove();
      expect(sent).toEqual([
        {
          op: 'replace',
          widget: 'ops/beds',
          rows: [
            {
              key: 'b2',
              row: { name: 'B', online: true },
              actions: ['inspect'],
            },
          ],
        },
        {
          op: 'actions',
          widget: 'ops/beds',
          rows: [{ key: 'b2', actions: [] }],
        },
      ]);
      expect(warned).toEqual([]);
    });

    it('should keep the widgets of one constant apart, and take a handler from a helper', () => {
      let done = 0;
      const remove = handle(app.ops.beds, 'inspect', () => done++);
      app.ops.beds.upsert('b1', { name: 'A', online: true });
      app.ops.rooms.upsert('b1', { online: true });
      expect(sent.map(actionsOf)).toEqual([['inspect'], []]);
      remove();
      expect(sent.at(-1)).toMatchObject({ op: 'actions', widget: 'ops/beds' });
      /* A widget defined anew with none has none of its base's */
      app.quiet.rooms.upsert('r1', { online: true });
      expect(sent.at(-1)).not.toHaveProperty('actions');
      app.quiet.beds.upsert('b1', { name: 'A', online: true });
      expect(actionsOf(sent.at(-1)!)).toEqual([]);
    });

    it('should ask again when told, sending only the rows that changed, and none for a when that throws or promises, told once', () => {
      const { doors } = app.ops;
      for (const name of ['unlock', 'broken', 'late', 'always'])
        doors.onAction(name, () => undefined);
      doors.upsert('d1', { name: 'A' });
      doors.upsert('d2', { name: 'B' });
      expect(sent.map(actionsOf)).toEqual([['always'], ['always']]);
      sent.length = 0;
      doors.refreshActions();
      expect(sent).toEqual([]);
      app.ops.locked = true;
      doors.refreshActions('d2');
      doors.refreshActions();
      expect(sent).toEqual(
        ['d2', 'd1'].map(key => ({
          op: 'actions',
          widget: 'ops/doors',
          rows: [{ key, actions: ['unlock', 'always'] }],
        })),
      );
      expect(warned).toEqual([
        'Dashboard widget "ops/doors": whether to offer its action "broken" failed: No such device',
        'Dashboard widget "ops/doors": whether to offer its action "late" failed: it answers at once, not with a promise',
      ]);
    });

    it('should tell nothing of actions where the widget declares none, and refuse a handler for one it has not', () => {
      app.ops.plain.upsert('p1', { name: 'A' });
      expect(sent).toEqual([
        { op: 'upsert', widget: 'ops/plain', key: 'p1', row: { name: 'A' } },
      ]);
      app.ops.plain.onAction('inspect', () => undefined)();
      app.ops.beds.onAction('fly', () => undefined);
      expect(warned).toEqual([
        'Dashboard widget "ops/plain": it has no action "inspect" to handle',
        'Dashboard widget "ops/beds": it has no action "fly" to handle',
      ]);
    });
  });

  describe('run', () => {
    it('should hand the handler the row as written, its user and its id, and give its message', async () => {
      const seen = new Date('2026-12-23T10:00:00Z');
      let got: any;
      app.ops.beds.onAction('inspect', async r => {
        got = r;
        return { message: { en: 'Done', tr: 'Tamam' } };
      });
      app.ops.beds.upsert('b1', { name: 'A', online: true, seen });
      expect(await run('inspect')).toEqual({
        message: { en: 'Done', tr: 'Tamam' },
      });
      expect(got).toMatchObject({
        key: 'b1',
        row: { name: 'A', online: true, seen },
        user: { name: 'ayse' },
        id: 'r1',
      });
      /* None, or one too long: done all the same */
      app.ops.beds.onAction('inspect', () => undefined);
      expect(await run('inspect')).toEqual({});
      app.ops.beds.onAction('inspect', () => ({ message: 'x'.repeat(501) }));
      expect(await run('inspect')).toEqual({});
      expect(warned).toHaveLength(1);
    });

    it('should refuse by code: no such action, no handler, the row gone, not offered, running, failed, closed', async () => {
      const { beds } = app.ops;
      const code = (c: string) => ({ code: `DASHBOARD_ACTION_${c}` });
      let end!: () => void;
      beds.onAction('inspect', () => new Promise<void>(r => (end = r)));
      for (const key of ['b0', 'b1', 'b2', 'b3'])
        beds.upsert(key, { name: key, online: true, canErase: true });
      await expect(run('fly')).rejects.toMatchObject(code('NOT_FOUND'));
      await expect(run('erase')).rejects.toMatchObject(code('NOT_FOUND'));
      await expect(
        run('inspect', 'b1', undefined, 'ops/none'),
      ).rejects.toMatchObject(code('NOT_FOUND'));
      /* Past the widget's three rows, the oldest went */
      await expect(run('inspect', 'b0')).rejects.toMatchObject(
        code('ROW_GONE'),
      );
      const first = run('inspect');
      await expect(run('inspect')).rejects.toMatchObject(code('RUNNING'));
      end();
      expect(await first).toEqual({});
      const again = run('inspect');
      end();
      await again;
      beds.upsert('b1', { name: 'b1', online: false });
      await expect(run('inspect')).rejects.toMatchObject(code('NOT_OFFERED'));
      beds.onAction('erase', () => {
        throw new Error('The printer is off');
      });
      await expect(run('erase', 'b2')).rejects.toMatchObject({
        ...code('FAILED'),
        message: 'The printer is off',
      });
      beds.remove('b2');
      await expect(run('erase', 'b2')).rejects.toMatchObject(code('ROW_GONE'));
      actions.close();
      await expect(run('erase', 'b3')).rejects.toMatchObject(
        code('NOT_RUNNING'),
      );
    });

    it("should run a component's by its own path where its owner shows it, and none it does not, nor once taken away", async () => {
      for (const cards of [app.io.device.beds, app.io.device.rooms]) {
        cards.onAction('inspect', () => ({ message: 'Done' }));
        cards.upsert('b1', { name: 'A', online: true });
      }
      const at = (id: string) =>
        run('inspect', 'b1', undefined, `io/device/${id}`);
      expect(await at('beds')).toEqual({ message: 'Done' });
      await expect(at('rooms')).rejects.toMatchObject({
        code: 'DASHBOARD_ACTION_NOT_FOUND',
      });
      actions.drop('io');
      await expect(at('beds')).rejects.toMatchObject({
        code: 'DASHBOARD_ACTION_NOT_FOUND',
      });
    });

    it('should run those of a widget defined as the worker runs, defined anew keeping its rows', async () => {
      const define = () =>
        app.ops.define(
          'extra',
          Widget.cards({ template, actions: SHARED, section: 'more' }),
        );
      const first = define();
      first.onAction('inspect', () => ({ message: 'First' }));
      first.upsert('b1', { online: true });
      sent.length = 0;
      const second = define();
      second.onAction('inspect', () => ({ message: 'Second' }));
      expect(sent.map(op => op.op)).toEqual(['define', 'actions', 'actions']);
      expect(sent.slice(1)).toMatchObject([
        { rows: [{ key: 'b1', actions: [] }] },
        { rows: [{ key: 'b1', actions: ['inspect'] }] },
      ]);
      expect(await run('inspect', 'b1', undefined, 'ops/extra')).toEqual({
        message: 'Second',
      });
      /* One going as it is defined anew is still the row's */
      let end!: () => void;
      second.onAction('inspect', () => new Promise<void>(r => (end = r)));
      const going = run('inspect', 'b1', undefined, 'ops/extra');
      define().onAction('inspect', () => ({ message: 'Third' }));
      await expect(
        run('inspect', 'b1', undefined, 'ops/extra'),
      ).rejects.toMatchObject({ code: 'DASHBOARD_ACTION_RUNNING' });
      end();
      await going;
      expect(await run('inspect', 'b1', undefined, 'ops/extra')).toEqual({
        message: 'Third',
      });
      app.ops.undefine('extra');
      await expect(
        run('inspect', 'b1', undefined, 'ops/extra'),
      ).rejects.toMatchObject({ code: 'DASHBOARD_ACTION_NOT_FOUND' });
    });
  });

  describe('asking', () => {
    /** Runs a handler that asks, and gives what it was answered */
    const asking = async (
      ask: (ask: Widget.Ask) => Promise<unknown>,
      answer: (r: DashboardAskRequest) => unknown,
    ) => {
      let got: unknown;
      app.ops.beds.onAction('inspect', async r => {
        got = await ask(r.ask);
      });
      app.ops.beds.upsert('b1', { name: 'A', online: true });
      await run('inspect', 'b1', answer);
      return got;
    };

    it('should ask a yes or no question with no input: true, or undefined', async () => {
      const requests: DashboardAskRequest[] = [];
      const question = (ask: Widget.Ask) => ask({ title: 'Sure?' });
      const say = (a: unknown) => (r: DashboardAskRequest) => {
        requests.push(r);
        return a;
      };
      expect(await asking(question, say(true))).toBe(true);
      expect(await asking(question, say(undefined))).toBeUndefined();
      expect(await asking(question, say(false))).toBeUndefined();
      expect(requests[0]).toEqual({ title: 'Sure?' });
    });

    it('should send the fields as plain data, and give their values by type', async () => {
      let request!: DashboardAskRequest;
      const got = await asking(
        ask =>
          ask({
            title: { en: 'Device', tr: 'Cihaz' },
            error: 'Taken',
            input: DeviceInput,
            values: { name: 'A', other: 1 } as any,
            choices: { unit: ['mm', { value: 'cm', label: { en: 'cm' } }] },
          }),
        r => {
          request = r;
          return { name: 'B', port: '80', unit: 'cm', extra: 1 };
        },
      );
      expect(got).toEqual({ name: 'B', port: 80, unit: 'cm' });
      expect(request).toMatchObject({
        title: { en: 'Device', tr: 'Cihaz' },
        error: 'Taken',
        values: { name: 'A' },
        choices: {
          unit: [{ value: 'mm' }, { value: 'cm', label: { en: 'cm' } }],
        },
      });
      expect(Object.keys(request.variables!)).toEqual(['name', 'port', 'unit']);
      expect(JSON.parse(JSON.stringify(request))).toEqual(request);
    });

    it('should send big integers, patterns and groups as JSON carries them, and check by them', async () => {
      const requests: DashboardAskRequest[] = [];
      const got = await asking(
        ask => ask({ input: PlainInput, values: { serial: 7n } }),
        r => {
          requests.push(JSON.parse(JSON.stringify(r)));
          expect(requests.at(-1)).toEqual(r);
          return requests.length === 1
            ? { serial: '1', code: 'a', limits: { tries: 10, count: 2.5 } }
            : { serial: '12', code: 'A', limits: { tries: '3', count: 2 } };
        },
      );
      expect(requests[0].values).toEqual({ serial: '7' });
      expect(requests[0].variables).toMatchObject({
        serial: { type: 'bigint', default: '5', minValue: '2' },
        code: { pattern: '/^[A-Z]+$/' },
        limits: {
          type: 'nested',
          variables: { tries: { maxValue: 9 }, count: { integer: true } },
        },
      });
      expect(requests[1].issues!.map(i => i.field)).toEqual([
        'serial',
        'code',
        'limits.tries',
        'limits.count',
      ]);
      expect(got).toEqual({
        serial: 12n,
        code: 'A',
        limits: { tries: 3, count: 2 },
      });
    });

    it("should turn an answer given as text into its field's type, a choice into its own value, a list's items too", async () => {
      const requests: DashboardAskRequest[] = [];
      const got = await asking(
        ask =>
          ask({
            input: TextInput,
            choices: { chosen: [5, 6], chosenList: [{ value: 5 }, 6] },
          }),
        r => {
          requests.push(r);
          return requests.length === 1
            ? { list: ['5', 'x'], chosen: '7' }
            : {
                list: ['5', '6'],
                chosenList: ['6'],
                chosen: '5',
                flag: 'true',
                level: '2',
              };
        },
      );
      expect(requests[1].issues!.map(i => i.field)).toEqual(['list']);
      /* An enum's values are text, as a setting's are */
      expect(got).toEqual({
        list: [5, 6],
        chosenList: [6],
        chosen: 5,
        flag: true,
        level: '2',
      });
    });

    it('should ask again with what was given and why, until it is right or given up', async () => {
      const requests: DashboardAskRequest[] = [];
      const answers = [
        { port: 0, unit: 'mm' },
        { name: 'A', unit: 'inch' },
        { name: 'A', unit: 'mm' },
      ];
      const got = await asking(
        ask =>
          ask({ input: DeviceInput, choices: { unit: ['mm'] }, error: 'Own' }),
        r => {
          requests.push(r);
          return answers[requests.length - 1];
        },
      );
      expect(got).toMatchObject({ name: 'A', unit: 'mm' });
      expect(requests[0].issues).toBeUndefined();
      expect(requests[1]).toMatchObject({
        error: 'Own',
        values: { port: 0, unit: 'mm' },
      });
      expect(requests[1].issues!.map(i => i.field)).toEqual(['name', 'port']);
      expect(requests[2]).toMatchObject({
        values: { name: 'A', unit: 'inch' },
        issues: [{ field: 'unit', message: 'It is not one of the choices' }],
      });
    });

    it('should fail for a secret, for choices of no field, for a server list without choices, for a list of groups, for two at once', async () => {
      const fails = (ask: (ask: Widget.Ask) => Promise<unknown>) =>
        expect(asking(ask, () => ({}))).rejects;
      await fails(ask => ask({ input: SecretInput })).toThrow(
        /ask takes no secret: "password"/,
      );
      await fails(ask =>
        ask({ input: DeviceInput, choices: { nope: [] } as any }),
      ).toThrow(/choices are for "nope", which is not a field/);
      await fails(ask => ask({ choices: { nope: [1] } } as any)).toThrow(
        /which it has no input for/,
      );
      await fails(ask => ask({ input: SourceInput })).toThrow(
        /needs choices for "port"/,
      );
      await fails(ask => ask({ input: ListInput })).toThrow(
        /ask takes no list of groups: "limits"/,
      );
      await fails(ask => ask({ input: NestedListInput })).toThrow(
        /ask takes no list of groups: "group\.limits"/,
      );
      await fails(ask =>
        ask({
          input: DeviceInput,
          choices: { unit: Array.from({ length: 1001 }, (_, i) => i) },
        }),
      ).toThrow(/at most 1000/);
      await fails(ask => Promise.all([ask(), ask()])).toThrow(
        /one thing at a time/,
      );
      expect(
        await asking(
          ask => ask({ input: SourceInput, choices: { port: ['/dev/x'] } }),
          () => ({ port: '/dev/x' }),
        ),
      ).toEqual({ port: '/dev/x' });
    });
  });
});
