import { Readable } from 'node:stream';
import {
  App,
  AppBase,
  Component,
  ComponentBase,
  type ConfigChangeRequest,
  DashboardBase,
  type DashboardOp,
  DefineVariable,
  ExtensionRegistry,
  type ILogger,
  ServiceStatus,
  UseDashboard,
  VariableType,
  Widget,
} from '@syncbridge/common';
import { expect } from 'expect';
import {
  AppWorker,
  type ComponentStatusInfo,
  type ElementLinesInfo,
} from '../src/index.js';
import {
  reportTimeoutSources,
  timeoutSources,
  trackTimeoutSources,
} from '../src/timeout-sources.js';

@Component({ className: 'PwPart' })
class PwPart extends ComponentBase {
  tell(glance?: string, activity?: string) {
    this.setGlance(glance);
    this.setActivity(activity, 'warning');
  }
}

class PwTest {
  @DefineVariable({ type: VariableType.String, required: true })
  declare code: string;
}

class PwVariables {
  @DefineVariable({
    variables: PwTest,
    isArray: true,
    hotPlug: true,
    managed: { unique: 'code' },
  })
  declare tests?: PwTest[];

  @DefineVariable({ type: VariableType.Number, default: 1, hotPlug: true })
  declare level: number;
}

class PwDashboard extends DashboardBase {
  @Widget.Chart({ title: 'Traffic', series: ['rx'], interval: 60 })
  declare readonly traffic: Widget.Chart;

  @Widget.Cards({
    template: { type: 'text', value: 'row.name' },
    actions: [{ name: 'inspect', label: 'Inspect', when: 'row.online' }],
  })
  declare readonly beds: Widget.Cards;
}

@App({ className: 'PwApp' })
class PwApp extends AppBase {
  @App.UseVariables(PwVariables)
  declare values: PwVariables;

  @UseDashboard({ title: 'PW' })
  declare readonly dash: PwDashboard;

  @App.UseComponent({ required: true })
  declare readonly part: PwPart;
}

@App({ className: 'PwOtherApp' })
class PwOtherApp extends AppBase {}

@App({ className: 'PwHotApp' })
class PwHotApp extends AppBase {
  @App.UseComponent({ uri: PwPart.uri, multiple: true, hotPlug: true })
  declare readonly parts: Record<string, PwPart>;
}

describe('AppWorker', () => {
  const registry = new ExtensionRegistry();
  let release: () => void;
  /* Silent: the app logs its configuration changes */
  const logger: ILogger = new Proxy({} as any, {
    get: (_t, key) => (key === 'level' ? 'info' : () => logger),
  });
  let worker: AppWorker;

  const profile = (values: Record<string, any> = {}, uri?: string) =>
    ({
      id: 'pw',
      displayName: 'PW',
      appUri: uri || (PwApp as any).uri,
      values,
      components: { part: { uri: (PwPart as any).uri } },
    }) as any;

  before(async () => {
    release = ExtensionRegistry.use(registry);
    await registry.registerClass(PwPart);
    await registry.registerClass(PwApp);
    await registry.registerClass(PwOtherApp);
    await registry.registerClass(PwHotApp);
  });

  after(() => release());

  beforeEach(() => {
    worker = new AppWorker({ dataDirectory: '' });
  });

  afterEach(() => worker.stop());

  it("should note where its timers are made when its logger is at debug: endWorker's report", async () => {
    const debugged: string[] = [];
    const debugLogger: ILogger = new Proxy({} as any, {
      get: (_t, key) =>
        key === 'level'
          ? 'debug'
          : key === 'debug'
            ? (m: string) => debugged.push(m)
            : () => debugLogger,
    });
    const timer = setTimeout(() => undefined, 0);
    clearTimeout(timer);
    expect(timeoutSources()).toBeUndefined();
    await worker.updateProfile(profile(), debugLogger);
    const left = setTimeout(() => undefined, 87_654);
    try {
      reportTimeoutSources();
      const mine = debugged.filter(m => m.includes('87654'));
      expect(mine.length).toBe(1);
      expect(mine[0]).toContain('app-worker.spec.');
    } finally {
      clearTimeout(left);
      trackTimeoutSources()();
    }
  });

  it('should note nothing when its logger is not at debug', async () => {
    await worker.updateProfile(profile(), logger);
    expect(timeoutSources()).toBeUndefined();
  });

  it('should create the app from a profile and report its status', async () => {
    const statuses: string[] = [];
    const components: ComponentStatusInfo[] = [];
    worker.on('status-change', s => statuses.push(s));
    worker.on('component-status-change', (_c, info) => components.push(info));

    const r = await worker.updateProfile(profile({ level: 3 }), logger);
    expect(r.issues || []).toEqual([]);
    expect(worker.app).toBeInstanceOf(PwApp);
    expect(worker.app!.values.level).toBe(3);

    await worker.start();
    await new Promise<void>(resolve => {
      if (worker.app!.status === ServiceStatus.started) resolve();
      else worker.on('status-change', s => s === 'started' && resolve());
    });
    expect(statuses).toContain('started');
    expect(components).toContainEqual(
      expect.objectContaining({
        componentName: 'part',
        path: expect.stringContaining('part'),
        status: 'started',
      }),
    );
  });

  it('should give the app the packet capture it is given, and none without it', async () => {
    const capture = async () => Readable.from([]);
    const given = new AppWorker({ dataDirectory: '', packetCapture: capture });
    try {
      await given.updateProfile(profile(), logger);
      expect(given.app!.packetCapture).toBe(capture);
      /* Its profile changed: still the same */
      await given.updateProfile(profile({ level: 2 }), logger);
      expect(given.app!.packetCapture).toBe(capture);
    } finally {
      await given.stop();
    }
    await worker.updateProfile(profile(), logger);
    expect(worker.app!.packetCapture).toBeUndefined();
  });

  it("should hand the elements' network requests to its host, by their paths", async () => {
    const asked: any[] = [];
    const given = new AppWorker({
      dataDirectory: '',
      requestNetwork: async request => {
        asked.push(request);
      },
    });
    const listen = { port: 2575 };
    const targets = [
      { direction: 'in', protocol: 'tcp', address: 'any', port: '2575' },
    ];
    try {
      await given.updateProfile(profile(), logger);
      await given.start();
      await new Promise(r => setTimeout(r, 50));
      const app = given.app as PwApp;
      await app.requestNetwork({ listen });
      /* Its profile changed: still so */
      await given.updateProfile(profile({ level: 2 }), logger);
      await app.part.requestNetwork({ listen, reason: 'Results' });
      expect(asked).toEqual([
        { path: '', targets },
        { path: app.part.path, targets, reason: 'Results' },
      ]);
    } finally {
      await given.stop();
    }
  });

  it("should tell a component's lines: at once, then at most once a second", async () => {
    const told: ElementLinesInfo[] = [];
    worker.on('lines-change', info => told.push(info));
    await worker.updateProfile(profile(), logger);
    await worker.start();
    await new Promise(r => setTimeout(r, 50));
    const part = (worker.app as PwApp).part as PwPart;
    /* The glance told at once; the activity, set in the same second, waits */
    part.tell('lis.local:2575', 'Queue 1');
    expect(told).toEqual([
      { path: part.path, glance: { text: 'lis.local:2575' } },
    ]);
    /* Within the second: the last of them, once it is over */
    part.tell('lis.local:2575', 'Queue 2');
    part.tell('lis.local:2575', 'Queue 3');
    await new Promise(r => setTimeout(r, 1100));
    expect(told).toHaveLength(2);
    expect(told[1].activity).toEqual({ text: 'Queue 3', tone: 'warning' });
  }).slow(2000);

  it('should tell a change waiting as it stops', async () => {
    const told: ElementLinesInfo[] = [];
    worker.on('lines-change', info => told.push(info));
    await worker.updateProfile(profile(), logger);
    await worker.start();
    await new Promise(r => setTimeout(r, 50));
    const part = (worker.app as PwApp).part as PwPart;
    part.tell('a');
    part.tell('b');
    await worker.stop();
    expect(told.map(t => t.glance?.text)).toEqual(['a', 'b']);
  });

  it('should tell an entry of a hot-plug slot put in and taken away, its lines forgotten', async () => {
    const hot = (keys: string[]) =>
      ({
        id: 'pw',
        displayName: 'PW',
        appUri: (PwHotApp as any).uri,
        components: Object.fromEntries(
          keys.map(k => [`parts[${k}]`, { uri: (PwPart as any).uri }]),
        ),
      }) as any;
    const added: string[] = [];
    const removed: string[] = [];
    const told: ElementLinesInfo[] = [];
    worker.on('component-added', info => added.push(info.path));
    worker.on('component-removed', info => removed.push(info.path));
    worker.on('lines-change', info => told.push(info));
    await worker.updateProfile(hot(['a']), logger);
    await worker.start();
    await new Promise(r => setTimeout(r, 50));
    expect(
      (await worker.updateProfile(hot(['a', 'b']), logger)).issues,
    ).toEqual([]);
    expect(added).toEqual(['parts[b]']);
    const app = worker.app as PwHotApp;
    /* Its lines told; a change waiting dropped as it is taken away */
    app.parts.b.tell('x');
    app.parts.b.tell('y');
    await worker.updateProfile(hot(['a']), logger);
    expect(removed).toEqual(['parts[b]']);
    await new Promise(r => setTimeout(r, 1100));
    expect(told.map(t => t.glance?.text)).toEqual(['x']);
    /* Put in again by the same key: told at once */
    await worker.updateProfile(hot(['a', 'b']), logger);
    app.parts.b.tell('z');
    expect(told.map(t => t.glance?.text)).toEqual(['x', 'z']);
  }).slow(2000);

  it('should apply profile updates one after another', async () => {
    const hot = (b: Record<string, any>) =>
      ({
        id: 'pw',
        displayName: 'PW',
        appUri: (PwHotApp as any).uri,
        components: {
          'parts[a]': { uri: (PwPart as any).uri },
          'parts[b]': { uri: (PwPart as any).uri, ...b },
        },
      }) as any;
    await worker.updateProfile(hot({}), logger);
    await worker.start();
    await new Promise(r => setTimeout(r, 50));
    const app = worker.app as PwHotApp;
    const b = app.parts.b;
    /* Its stop takes a while: the next update waits for it */
    (b as any)._stop = () => new Promise(r => setTimeout(r, 50));
    /* Disabled, then enabled, neither waited for */
    const updates = [
      worker.updateProfile(hot({ disabled: true }), logger),
      worker.updateProfile(hot({}), logger),
    ];
    await Promise.all(updates);
    expect(b.status).toBe(ServiceStatus.stopped);
    expect(app.parts.b).toBeInstanceOf(PwPart);
    expect(app.parts.b).not.toBe(b);
    expect(app.components['parts[b]']).toBe(app.parts.b);
    /* The profile it runs by: the last one, not the one that finished last */
    expect(worker.profile!.components!['parts[b]'].disabled).toBeFalsy();
  });

  it('should update the app it created', async () => {
    await worker.updateProfile(profile({ level: 3 }), logger);
    const created = worker.app;
    const r = await worker.updateProfile(profile({ level: 5 }), logger);
    expect(r.issues || []).toEqual([]);
    expect(worker.app).toBe(created);
    expect(worker.app!.values.level).toBe(5);
  });

  it('should refuse a profile of another app class', async () => {
    await worker.updateProfile(profile(), logger);
    await expect(
      worker.updateProfile(profile({}, (PwOtherApp as any).uri), logger),
    ).rejects.toThrow(/App class can not be changed/);
  });

  it('should return the issues of an invalid profile', async () => {
    const r = await worker.updateProfile(profile({ level: 'high' }), logger);
    expect(r.issues?.[0]?.message).toBeDefined();
    expect(worker.app).toBeUndefined();
  });

  describe('a row added to its configuration', () => {
    it('should hand it to the host, still where the profile changed, and refuse it without one', async () => {
      const asked: ConfigChangeRequest[] = [];
      worker = new AppWorker({
        dataDirectory: '',
        changeConfig: async request => {
          asked.push(request);
          return { added: true };
        },
      });
      await worker.updateProfile(profile(), logger);
      const app = worker.app as PwApp;
      expect(await app.addConfigRow('tests', { code: 'GLU' })).toEqual({
        added: true,
      });
      await worker.updateProfile(profile(), logger);
      await app.addConfigRow('tests', { code: 'HGB' });
      expect(await app.updateConfigRow('tests', 'HGB', {})).toEqual({
        found: false,
        updated: false,
      });
      expect(asked).toEqual([
        { op: 'add', path: '', name: 'tests', row: { code: 'GLU' } },
        { op: 'add', path: '', name: 'tests', row: { code: 'HGB' } },
        { op: 'update', path: '', name: 'tests', key: 'HGB', values: {} },
      ]);
      worker = new AppWorker({ dataDirectory: '' });
      await worker.updateProfile(profile(), logger);
      await expect(
        worker.app!.addConfigRow('tests', { code: 'GLU' }),
      ).rejects.toMatchObject({ code: 'CONFIG_CHANGE_NOT_SUPPORTED' });
    });
  });

  describe("a card's actions", () => {
    const run = (action = 'inspect') => ({
      widget: 'dash/beds',
      action,
      key: 'b1',
      user: { name: 'ayse' },
      id: 'r1',
    });
    const rowsSent = (sent: DashboardOp[][]) =>
      sent.flat().filter(op => op.op === 'upsert' || op.op === 'actions');

    it('should send none to a host that does not know them, nor run one', async () => {
      const sent: DashboardOp[][] = [];
      worker = new AppWorker({
        dataDirectory: '',
        dashboardSink: ops => sent.push(ops),
      });
      await worker.updateProfile(profile(), logger);
      await worker.start();
      const { beds } = (worker.app as PwApp).dash;
      beds.onAction('inspect', () => undefined);
      beds.upsert('b1', { online: true });
      beds.refreshActions();
      await expect(worker.runDashboardAction(run())).rejects.toThrow(
        /started without dashboard actions/,
      );
      await worker.stop();
      expect(rowsSent(sent)).toEqual([
        {
          op: 'upsert',
          widget: 'dash/beds',
          key: 'b1',
          row: { online: true },
        },
      ]);
    });

    it('should send them with the rows and run one, from start until stop, an ask waiting then ended', async () => {
      const sent: DashboardOp[][] = [];
      worker = new AppWorker({
        dataDirectory: '',
        dashboardActions: true,
        dashboardSink: ops => sent.push(ops),
      });
      await worker.updateProfile(profile(), logger);
      const { beds } = (worker.app as PwApp).dash;
      beds.upsert('b1', { online: true });
      const answers: unknown[] = [];
      beds.onAction('inspect', async ({ user, ask }) => {
        answers.push(await ask({ title: 'Sure?' }));
        return { message: `Done for ${user.name}` };
      });
      await expect(worker.runDashboardAction(run())).rejects.toMatchObject({
        code: 'DASHBOARD_ACTION_NOT_RUNNING',
      });
      await worker.start();
      expect(
        await worker.runDashboardAction(run(), { ask: async () => true }),
      ).toEqual({ message: 'Done for ayse' });
      /* Never answered: the stop ends it */
      const waiting = worker.runDashboardAction(run(), {
        ask: () => new Promise(() => undefined),
      });
      await new Promise(r => setTimeout(r, 20));
      await worker.stop();
      expect(await waiting).toEqual({ message: 'Done for ayse' });
      expect(answers).toEqual([true, undefined]);
      await expect(worker.runDashboardAction(run())).rejects.toMatchObject({
        code: 'DASHBOARD_ACTION_NOT_RUNNING',
      });
      expect(rowsSent(sent)).toEqual([
        {
          op: 'upsert',
          widget: 'dash/beds',
          key: 'b1',
          row: { online: true },
          actions: ['inspect'],
        },
      ]);
    });
  });

  it("should keep a chart's counts in the worker, sending what was counted as it stops", async () => {
    const sent: DashboardOp[][] = [];
    worker = new AppWorker({
      dataDirectory: '',
      dashboardSink: ops => sent.push(ops),
    });
    await worker.updateProfile(profile(), logger);
    await worker.start();
    const app = worker.app as PwApp;
    for (let i = 0; i < 500; i++) app.dash.traffic.count('rx', 2);
    await new Promise(r => setTimeout(r, 1200));
    /* Its interval a minute: nothing sent yet */
    expect(sent.flat().filter(op => op.op === 'point')).toEqual([]);
    await worker.stop();
    expect(sent.flat().filter(op => op.op === 'point')).toEqual([
      expect.objectContaining({
        widget: 'dash/traffic',
        series: 'rx',
        value: 1000,
      }),
    ]);
  });
});
