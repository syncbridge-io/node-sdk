import { expect } from 'expect';
import {
  App,
  AppBase,
  AppFactory,
  Component,
  ComponentBase,
  DefineVariable,
  ExtensionRegistry,
  materializeMetadataSilent,
  type Profile,
  ServiceStatus,
} from '../../src/index.js';

class HotBedVariables {
  @DefineVariable({ default: 2575 })
  declare port: number;

  @DefineVariable({ hotPlug: true })
  declare note?: string;
}

/** What each bed did, in order: `start:<key>`, `stop:<key>` */
const done: string[] = [];

@Component({ className: 'HotBed' })
class HotBed extends ComponentBase {
  @Component.UseVariables(HotBedVariables)
  declare values: HotBedVariables;

  protected async _start(): Promise<void> {
    done.push('start:' + this.name);
  }

  protected async _stop(): Promise<void> {
    done.push('stop:' + this.name);
  }

  sick(message: string) {
    this.setStatus(ServiceStatus.unhealthy, message);
  }
}

@Component({ className: 'HotMonitor' })
class HotMonitor extends HotBed {}

@Component({ className: 'HotProbeA' })
class HotProbeA extends ComponentBase {}

@Component({ className: 'HotProbeB' })
class HotProbeB extends ComponentBase {}

/** An entry with a component of its own */
@Component({ className: 'HotHub' })
class HotHub extends HotBed {
  @Component.UseComponent({ oneOf: [HotProbeA, HotProbeB] })
  declare probe?: HotProbeA | HotProbeB;
}

@App({ className: 'HotWardApp' })
class HotWardApp extends AppBase {
  @App.UseComponent({
    oneOf: [HotBed, HotMonitor, HotHub],
    multiple: true,
    hotPlug: true,
  })
  declare beds: Record<string, HotBed>;
}

@App({ className: 'HotRequiredWardApp' })
class HotRequiredWardApp extends AppBase {
  @App.UseComponent({
    uri: HotBed.uri,
    multiple: true,
    hotPlug: true,
    required: true,
  })
  declare beds: Record<string, HotBed>;
}

const profile = (
  components: Record<string, any> = {},
  appUri = HotWardApp.uri,
): Profile =>
  ({ id: 'w', displayName: 'W', appUri, components }) as unknown as Profile;

const bed = (extra: Record<string, any> = {}) => ({
  uri: HotBed.uri,
  ...extra,
});

/** Waits until `ready` holds, a little at a time */
async function until(ready: () => boolean): Promise<void> {
  for (let i = 0; i < 100 && !ready(); i++)
    await new Promise(r => setTimeout(r, 5));
  expect(ready()).toBe(true);
}

async function running(components: Record<string, any>) {
  const app = (await AppFactory.createApp(profile(components))) as HotWardApp;
  await app.start();
  return app;
}

describe('A hot-plug slot: entries put in and taken away as it runs', () => {
  before(async () => {
    for (const cls of [
      HotBed,
      HotMonitor,
      HotProbeA,
      HotProbeB,
      HotHub,
      HotWardApp,
      HotRequiredWardApp,
    ])
      await ExtensionRegistry.registerClass(cls as any);
  });

  beforeEach(() => {
    done.length = 0;
  });

  it('should be a multiple slot alone, and tell so in its metadata', () => {
    expect(() => {
      @App({ className: 'HotSingle' })
      class HotSingle extends AppBase {
        @App.UseComponent({ uri: HotBed.uri, hotPlug: true })
        declare bed: HotBed;
      }
      return HotSingle;
    }).toThrow(/hotPlug is for a multiple slot/);
    const r = materializeMetadataSilent(profile({ 'beds[a]': bed() }), {
      returnUndefinedComponentsAsAbstract: true,
    });
    const components = (r as any).metadata.components;
    expect(components.beds).toMatchObject({ multiple: true, hotPlug: true });
    expect(components['beds[a]']).toMatchObject({
      multiple: true,
      hotPlug: true,
    });
  });

  it('should start an entry added, telling its owner first', async () => {
    const app = await running({ 'beds[a]': bed() });
    const told: string[] = [];
    app.on('component-added', (c: ComponentBase) =>
      told.push(`${c.name}:${c.status}:${app.beds.b === c}`),
    );
    const statuses: string[] = [];
    app.on('component-status-change', (c: ComponentBase, s: string) =>
      statuses.push(`${c.name}:${s}`),
    );
    const a = app.beds.a;
    await AppFactory.updateApp(
      app,
      profile({ 'beds[a]': bed(), 'beds[b]': bed({ label: 'Bed 2' }) }),
    );
    expect(app.beds.a).toBe(a);
    expect(app.beds.b).toBeInstanceOf(HotBed);
    expect(app.beds.b.label).toBe('Bed 2');
    expect(app.components['beds[b]']).toBe(app.beds.b);
    /* Told initialized, before it started */
    expect(told).toEqual(['beds[b]:stopped:true']);
    await until(() => app.beds.b.status === ServiceStatus.started);
    expect(done).toEqual(['start:beds[a]', 'start:beds[b]']);
    expect(statuses).toContain('beds[b]:started');
    await app.stop();
    expect(done).toContain('stop:beds[b]');
  });

  it('should stop an entry removed, out of its slot when its owner is told', async () => {
    const app = await running({ 'beds[a]': bed(), 'beds[b]': bed() });
    const b = app.beds.b;
    const told: string[] = [];
    app.on('component-removed', (c: ComponentBase) =>
      told.push(`${c.name}:${c.status}:${'b' in app.beds}`),
    );
    await AppFactory.updateApp(app, profile({ 'beds[a]': bed() }));
    expect(told).toEqual(['beds[b]:started:false']);
    expect(b.status).toBe(ServiceStatus.stopped);
    expect(app.components['beds[b]']).toBeUndefined();
    expect(done).toContain('stop:beds[b]');
    expect(done).not.toContain('stop:beds[a]');
    /* No longer listened to */
    const statuses: string[] = [];
    app.on('component-status-change', (c: ComponentBase) =>
      statuses.push(c.name),
    );
    b.sick('gone');
    expect(statuses).toEqual([]);
    await app.stop();
  });

  it('should count an entry removed no more in its owner status', async () => {
    const app = await running({ 'beds[a]': bed(), 'beds[b]': bed() });
    app.beds.b.sick('No answer');
    expect(app.status).toBe(ServiceStatus.unhealthy);
    await AppFactory.updateApp(app, profile({ 'beds[a]': bed() }));
    expect(app.status).toBe(ServiceStatus.started);
    await app.stop();
  });

  it('should stop an entry disabled, its settings kept, and start it enabled again', async () => {
    const app = await running({
      'beds[a]': bed(),
      'beds[b]': bed({ values: { port: 3000 } }),
    });
    const b = app.beds.b;
    await AppFactory.updateApp(
      app,
      profile({
        'beds[a]': bed(),
        'beds[b]': bed({ disabled: true, values: { port: 3000 } }),
      }),
    );
    expect(b.status).toBe(ServiceStatus.stopped);
    expect(app.beds.b).toBeUndefined();
    await AppFactory.updateApp(
      app,
      profile({ 'beds[a]': bed(), 'beds[b]': bed({ values: { port: 3000 } }) }),
    );
    expect(app.beds.b).not.toBe(b);
    expect(app.beds.b.values.port).toBe(3000);
    await until(() => app.beds.b.status === ServiceStatus.started);
    expect(done.filter(d => d.endsWith('[b]'))).toEqual([
      'start:beds[b]',
      'stop:beds[b]',
      'start:beds[b]',
    ]);
    await app.stop();
  });

  it('should restart an entry alone when a setting not hot-plug changes', async () => {
    const app = await running({ 'beds[a]': bed(), 'beds[b]': bed() });
    const { a, b } = app.beds;
    await AppFactory.updateApp(
      app,
      profile({ 'beds[a]': bed(), 'beds[b]': bed({ values: { port: 3000 } }) }),
    );
    expect(app.beds.a).toBe(a);
    expect(app.beds.b).not.toBe(b);
    expect(app.beds.b.values.port).toBe(3000);
    await until(() => app.beds.b.status === ServiceStatus.started);
    /* The old one stopped before the new one started */
    expect(done.slice(2)).toEqual(['stop:beds[b]', 'start:beds[b]']);
    await app.stop();
  });

  it('should keep an entry running when a hot-plug setting, its label or its ID changes', async () => {
    const app = await running({ 'beds[a]': bed() });
    const a = app.beds.a;
    const updated: string[][] = [];
    a.on('values-updated', (p: string[]) => updated.push(p));
    await AppFactory.updateApp(
      app,
      profile({
        'beds[a]': bed({
          label: 'Bed 1',
          identity: 'BED-01',
          values: { note: 'window' },
        }),
      }),
    );
    expect(app.beds.a).toBe(a);
    expect(a.label).toBe('Bed 1');
    expect(a.identity).toBe('BED-01');
    expect(a.values.note).toBe('window');
    expect(updated).toEqual([['note']]);
    expect(done).toEqual(['start:beds[a]']);
    await app.stop();
  });

  it('should put an entry of another class of its oneOf in anew', async () => {
    const app = await running({ 'beds[a]': bed() });
    await AppFactory.updateApp(
      app,
      profile({ 'beds[a]': { uri: HotMonitor.uri } }),
    );
    expect(app.beds.a).toBeInstanceOf(HotMonitor);
    await until(() => app.beds.a.status === ServiceStatus.started);
    await app.stop();
  });

  it("should put an entry in anew when its own component's class changes", async () => {
    const hub = (probe: any) => ({
      uri: HotHub.uri,
      components: { probe: { uri: probe.uri } },
    });
    const app = await running({ 'beds[a]': hub(HotProbeA) });
    const a = app.beds.a as HotHub;
    expect(a.probe).toBeInstanceOf(HotProbeA);
    await AppFactory.updateApp(app, profile({ 'beds[a]': hub(HotProbeB) }));
    expect(app.beds.a).not.toBe(a);
    expect((app.beds.a as HotHub).probe).toBeInstanceOf(HotProbeB);
    await app.stop();
  });

  it('should keep one entry at least when required', async () => {
    const p = (components: Record<string, any>) =>
      profile(components, HotRequiredWardApp.uri);
    const app = await AppFactory.createApp(p({ 'beds[a]': bed() }));
    await expect(
      AppFactory.updateApp(app, p({ 'beds[a]': bed({ disabled: true }) })),
    ).rejects.toThrow(/one at least/);
    expect((app as HotRequiredWardApp).beds.a).toBeInstanceOf(HotBed);
  });

  it('should leave an entry to its owner start when it has not started', async () => {
    const app = (await AppFactory.createApp(
      profile({ 'beds[a]': bed() }),
    )) as HotWardApp;
    const told: string[] = [];
    app.on('component-added', (c: ComponentBase) => told.push(c.name));
    await AppFactory.updateApp(
      app,
      profile({ 'beds[a]': bed(), 'beds[b]': bed() }),
    );
    expect(told).toEqual([]);
    expect(done).toEqual([]);
    await app.start();
    expect(done).toEqual(['start:beds[a]', 'start:beds[b]']);
    await app.stop();
  });

  it('should leave the entries of a slot not hot-plug for a restart', async () => {
    @App({ className: 'HotColdWardApp' })
    class HotColdWardApp extends AppBase {
      @App.UseComponent({ uri: HotBed.uri, multiple: true })
      declare beds: Record<string, HotBed>;
    }
    await ExtensionRegistry.registerClass(HotColdWardApp as any);
    const p = (components: Record<string, any>) =>
      profile(components, HotColdWardApp.uri);
    const app = (await AppFactory.createApp(
      p({ 'beds[a]': bed(), 'beds[b]': bed() }),
    )) as HotColdWardApp;
    await app.start();
    const b = app.beds.b;
    await AppFactory.updateApp(app, p({ 'beds[a]': bed() }));
    expect(app.beds.b).toBe(b);
    expect(b.status).toBe(ServiceStatus.started);
    await app.stop();
  });
});
