import {
  App,
  AppBase,
  ExtensionRegistry,
  type ILogger,
  ServiceStatus,
} from '@syncbridge/common';
import { expect } from 'expect';
import { AppWorker } from '../src/index.js';

@App({ className: 'MpApp' })
class MpApp extends AppBase {
  told: string[] = [];
  fail?: 'sync' | 'async';

  protected onMemoryPressure(pressure: AppBase.MemoryPressure) {
    /* The level is set before it is called */
    this.told.push(`method ${pressure.level} ${this.memoryPressure}`);
    if (this.fail === 'sync') throw new Error('sync failure');
    if (this.fail === 'async')
      return Promise.reject(new Error('async failure'));
  }
}

describe('AppWorker memory pressure', () => {
  const registry = new ExtensionRegistry();
  let release: () => void;
  let errors: any[];
  const logger: ILogger = new Proxy({} as any, {
    get: (_t, key) => {
      if (key === 'level') return 'info';
      if (key === 'error') return (e: any) => (errors.push(e), logger);
      return () => logger;
    },
  });
  let worker: AppWorker;
  const profile = () =>
    ({
      id: 'mp',
      displayName: 'MP',
      appUri: (MpApp as any).uri,
      values: {},
    }) as any;

  const started = async () => {
    await worker.updateProfile(profile(), logger);
    await worker.start();
    await new Promise<void>(resolve => {
      if (worker.app!.status === ServiceStatus.started) resolve();
      else worker.on('status-change', s => s === 'started' && resolve());
    });
    return worker.app as MpApp;
  };

  before(async () => {
    release = ExtensionRegistry.use(registry);
    await registry.registerClass(MpApp);
  });

  after(() => release());

  beforeEach(() => {
    errors = [];
    worker = new AppWorker({ dataDirectory: '' });
  });

  afterEach(() => worker.stop());

  it("should hand it to the app's method, then its event", async () => {
    const app = await started();
    expect(app.memoryPressure).toBe('normal');
    app.on('memory-pressure', (p: AppBase.MemoryPressure) =>
      app.told.push(`event ${p.level} ${p.used} ${p.limit}`),
    );
    expect(
      await worker.tellMemoryPressure({
        level: 'high',
        used: 300,
        limit: 256,
      }),
    ).toBe(true);
    expect(await worker.tellMemoryPressure({ level: 'normal', used: 10 })).toBe(
      true,
    );
    expect(app.told).toEqual([
      'method high high',
      'event high 300 256',
      'method normal normal',
      'event normal 10 undefined',
    ]);
    expect(app.memoryPressure).toBe('normal');
  });

  it('should drop it before the app starts and after it stops', async () => {
    expect(await worker.tellMemoryPressure({ level: 'warning', used: 1 })).toBe(
      false,
    );
    await worker.updateProfile(profile(), logger);
    const app = worker.app as MpApp;
    expect(await worker.tellMemoryPressure({ level: 'warning', used: 1 })).toBe(
      false,
    );
    await started();
    await worker.stop();
    expect(await worker.tellMemoryPressure({ level: 'warning', used: 1 })).toBe(
      false,
    );
    expect(app.told).toEqual([]);
    expect(app.memoryPressure).toBe('normal');
  });

  it("should log an error of the app's method, and still emit the event", async () => {
    const app = await started();
    let events = 0;
    app.on('memory-pressure', () => events++);
    app.fail = 'sync';
    await worker.tellMemoryPressure({ level: 'warning', used: 1, limit: 1 });
    app.fail = 'async';
    await worker.tellMemoryPressure({ level: 'critical', used: 2, limit: 2 });
    expect(errors.map(e => e.message)).toEqual([
      'sync failure',
      'async failure',
    ]);
    expect(events).toBe(2);
    expect(app.memoryPressure).toBe('critical');
    expect(app.status).toBe(ServiceStatus.started);
  });

  it('should drop a pressure not well formed', async () => {
    const app = await started();
    for (const p of [
      { level: 'low', used: 1 },
      { level: 'high', used: '1' },
      { level: 'high', used: NaN },
      { level: 'high', used: 1, limit: 'x' },
      undefined,
    ])
      expect(await worker.tellMemoryPressure(p as any)).toBe(false);
    expect(app.told).toEqual([]);
  });

  it('should drop it for an app of an older @syncbridge/common', async () => {
    const app = await started();
    /* As an AppBase without the method */
    Object.defineProperty(app, 'tellMemoryPressure', { value: undefined });
    expect(await worker.tellMemoryPressure({ level: 'high', used: 1 })).toBe(
      false,
    );
    expect(app.told).toEqual([]);
  });
});
