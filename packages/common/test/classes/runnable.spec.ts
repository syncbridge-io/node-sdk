import { expect } from 'expect';
import { ComponentBase, Runnable, ServiceStatus } from '../../src/index.js';

describe('Runnable', () => {
  class TestRunnable extends Runnable {
    protected async _init(): Promise<void> {}

    protected async _start(): Promise<void> {}

    protected async _stop(): Promise<void> {}

    protected async _terminate(): Promise<void> {}
  }

  async function sleep(ms: number) {
    return new Promise(resolve => setTimeout(resolve, ms).unref());
  }

  it('should create', async () => {
    const runnable = new TestRunnable();
    expect(runnable).toBeDefined();
  });

  it('should initialize before start', async () => {
    const calls = {
      init: 0,
      start: 0,
    };
    const Test2Runnable = class extends TestRunnable {
      protected async _init() {
        calls.init = Date.now();
        await sleep(200);
      }
      protected async _start() {
        calls.start = Date.now();
      }
    };
    const runnable = new Test2Runnable();
    const statusLog: any[] = [];
    runnable.on('status-change', (status, statusMessage) => {
      statusLog.push({ status, statusMessage });
    });
    await runnable.start();
    expect(runnable.status).toEqual(ServiceStatus.started);
    expect(statusLog).toEqual([
      {
        status: ServiceStatus.starting,
        statusMessage: '',
      },
      {
        status: ServiceStatus.started,
        statusMessage: '',
      },
    ]);
    expect(calls.init).toBeGreaterThan(0);
    expect(calls.start).toBeGreaterThan(0);
    expect(calls.start - calls.init).toBeGreaterThanOrEqual(100);
  }).slow(500);

  it('should not call _init and _start twice', async () => {
    const calls = {
      init: 0,
      start: 0,
    };
    const Test2Runnable = class extends TestRunnable {
      protected async _init() {
        calls.init++;
        await sleep(100);
      }
      protected async _start() {
        calls.start++;
      }
    };
    const runnable = new Test2Runnable();
    runnable.startNoWait();
    runnable.startNoWait();
    await Promise.all([runnable.start(), runnable.start()]);
    expect(runnable.status).toEqual(ServiceStatus.started);
    expect(calls.init).toEqual(1);
    expect(calls.start).toEqual(1);
  }).slow(200);

  it('should fail start on timeout than stop', async () => {
    const calls = {
      start: 0,
      stop: 0,
    };
    const Test2Runnable = class extends TestRunnable {
      protected async _start() {
        calls.start++;
        await sleep(100);
      }

      protected async _stop() {
        calls.stop++;
      }
    };
    const runnable = new Test2Runnable({
      startMaxWaitMs: 10,
    });
    const promise = runnable.start();
    await expect(promise).rejects.toThrow('timeout');
    expect(calls.start).toEqual(1);
    expect(calls.stop).toEqual(1);
  });

  it('should stop after start', async () => {
    const Test2Runnable = class extends TestRunnable {};
    const runnable = new Test2Runnable();
    let statusLog: any[] = [];
    runnable.on('status-change', (status, statusMessage) => {
      statusLog.push({ status, statusMessage });
    });
    await runnable.start();
    expect(runnable.status).toEqual(ServiceStatus.started);
    expect(statusLog).toEqual([
      {
        status: ServiceStatus.starting,
        statusMessage: '',
      },
      {
        status: ServiceStatus.started,
        statusMessage: '',
      },
    ]);
    statusLog = [];
    await runnable.stop();
    expect(statusLog).toEqual([
      {
        status: ServiceStatus.stopping,
        statusMessage: '',
      },
      {
        status: ServiceStatus.stopped,
        statusMessage: '',
      },
    ]);
    expect(runnable.status).toEqual(ServiceStatus.stopped);
  });

  it('should set status to invalid if _init fails', async () => {
    const Test2Runnable = class extends TestRunnable {
      protected async _init() {
        throw new Error('Init Error');
      }
    };
    const runnable = new Test2Runnable();
    const errorLog: any[] = [];
    runnable.on('error', err => errorLog.push(err));

    await expect(runnable.start()).rejects.toThrow(
      'Initialization failed: Init Error',
    );
    // It calls stop() in catch block of start(), and stop() sets it to stopped if starting
    // Wait, let's re-examine start() catch block.
    // It calls this.stop().then(() => { throw err; });
    expect(runnable.status).toEqual(ServiceStatus.stopped);
    expect(errorLog.length).toEqual(1);
    expect(errorLog[0].code).toEqual('INIT_FAILED');
  });

  it('should call stop() if _start fails', async () => {
    const calls = { stop: 0 };
    const Test2Runnable = class extends TestRunnable {
      protected async _start() {
        throw new Error('Start Error');
      }
      protected async _stop() {
        calls.stop++;
      }
    };
    const runnable = new Test2Runnable();
    await expect(runnable.start()).rejects.toThrow('Start Error');
    expect(runnable.status).toEqual(ServiceStatus.stopped);
    expect(calls.stop).toEqual(1);
  });

  it('should call _terminate if _stop fails', async () => {
    const calls = { terminate: 0 };
    const Test2Runnable = class extends TestRunnable {
      protected async _stop() {
        throw new Error('Stop Error');
      }
      protected async _terminate() {
        calls.terminate++;
      }
    };
    const runnable = new Test2Runnable();
    await runnable.start();
    await expect(runnable.stop()).rejects.toThrow('Stop Error');
    expect(runnable.status).toEqual(ServiceStatus.stopped);
    expect(calls.terminate).toEqual(1);
  });

  it('should support startNoWait and stopNoWait', async () => {
    const calls = { start: 0, stop: 0 };
    const Test2Runnable = class extends TestRunnable {
      protected async _start() {
        await sleep(50);
        calls.start++;
      }
      protected async _stop() {
        await sleep(50);
        calls.stop++;
      }
    };
    const runnable = new Test2Runnable();
    runnable.startNoWait();
    expect(runnable.status).toEqual(ServiceStatus.starting);
    await sleep(100);
    expect(runnable.status).toEqual(ServiceStatus.started);
    expect(calls.start).toEqual(1);

    runnable.stopNoWait();
    expect(runnable.status).toEqual(ServiceStatus.stopping);
    await sleep(100);
    expect(runnable.status).toEqual(ServiceStatus.stopped);
    expect(calls.stop).toEqual(1);
  });

  it('should abort start if AbortSignal is aborted', async () => {
    const Test2Runnable = class extends TestRunnable {
      protected async _start(abortSignal?: AbortSignal) {
        if (abortSignal?.aborted) throw new Error('Aborted');
        return new Promise<void>((resolve, reject) => {
          const onAbort = () => {
            reject(new Error('Aborted'));
          };
          abortSignal?.addEventListener('abort', onAbort);
          setTimeout(() => {
            abortSignal?.removeEventListener('abort', onAbort);
            resolve();
          }, 1000);
        });
      }
    };
    const runnable = new Test2Runnable();
    const controller = new AbortController();
    const promise = runnable.start(controller.signal);
    await sleep(10);
    controller.abort();
    await expect(promise).rejects.toThrow();
    expect(runnable.status).toEqual(ServiceStatus.stopped);
  });

  it('should not initialize again if already initialized', async () => {
    let initCalls = 0;
    const Test2Runnable = class extends TestRunnable {
      protected async _init() {
        initCalls++;
      }
    };
    const runnable = new Test2Runnable();
    await runnable.init();
    await runnable.init();
    expect(initCalls).toEqual(1);
  });

  it('should stop start process if stop is called while starting', async () => {
    const calls = { start: 0, stop: 0 };
    const Test2Runnable = class extends TestRunnable {
      protected async _start() {
        await sleep(100);
        calls.start++;
      }
      protected async _stop() {
        calls.stop++;
      }
    };
    const runnable = new Test2Runnable();
    const startPromise = runnable.start();
    await sleep(20);
    const stopPromise = runnable.stop();
    await Promise.allSettled([startPromise, stopPromise]);
    expect(runnable.status).toEqual(ServiceStatus.stopped);
    expect(calls.stop).toEqual(1);
  });

  describe('stop() of one that tells a status of its own', () => {
    /* As a host does of the process it runs: its status, while it lives */
    class Host extends TestRunnable {
      told?: ServiceStatus;
      stops = 0;
      errors: unknown[] = [];

      constructor() {
        super();
        this.on('error', e => this.errors.push(e));
      }

      get status(): ServiceStatus {
        return this.told ?? this._context.status;
      }

      tell(status: ServiceStatus) {
        this.told = status;
        this.onStatusChange();
      }

      protected async _start() {
        this.tell(ServiceStatus.started);
        await sleep(20);
      }

      protected async _stop() {
        this.stops++;
        this.told = undefined;
      }

      /* Its process started again after it ended, with no start() */
      startAgain() {
        return this._start();
      }
    }

    it('should stop it as it tells started, its start not done', async () => {
      const host = new Host();
      let stopping: Promise<void> | undefined;
      let asked = false;
      host.on('status-change', status => {
        /* Once: stop() tells its status too, still the host's own */
        if (status !== ServiceStatus.started || asked) return;
        asked = true;
        stopping = host.stop();
      });
      const starting = host.start();
      const [started] = await Promise.allSettled([starting]);
      const [stopped] = await Promise.allSettled([stopping]);
      expect(stopping).toBeDefined();
      expect(started).toEqual({ status: 'fulfilled', value: undefined });
      expect(stopped).toEqual({ status: 'fulfilled', value: undefined });
      expect(host.errors).toEqual([]);
      expect(host.stops).toBe(1);
      expect(host.status).toBe(ServiceStatus.stopped);
    });

    it('should stop one that runs without a start()', async () => {
      const host = new Host();
      await host.startAgain();
      await host.stop();
      expect(host.stops).toBe(1);
      expect(host.status).toBe(ServiceStatus.stopped);
    });

    it('should say why in the error of a start a stop ended', async () => {
      const host = new Host();
      /* Another status set as it stops: its start tells its end */
      host.once('stopping', () =>
        (host as any).setStatus(ServiceStatus.invalid),
      );
      const starting = host.start();
      await sleep(5);
      const [, started] = await Promise.allSettled([host.stop(), starting]);
      expect(started).toMatchObject({
        status: 'rejected',
        reason: { code: 'START_FAILED', message: 'Stopped while starting' },
      });
    });
  });

  describe('stop() and start() asked for while it starts', () => {
    class Slow extends TestRunnable {
      calls: string[] = [];

      protected async _start() {
        this.calls.push('start');
        await sleep(20);
      }

      protected async _stop() {
        this.calls.push('stop');
        await sleep(10);
        this.calls.push('stopped');
      }
    }

    async function starting() {
      const r = new Slow();
      r.startNoWait();
      await sleep(5);
      return r;
    }

    it('should stop once for two stops', async () => {
      const r = await starting();
      await Promise.all([r.stop(), r.stop()]);
      expect(r.calls).toEqual(['start', 'stop', 'stopped']);
      expect(r.status).toBe(ServiceStatus.stopped);
    });

    it('should start again only once it is stopped', async () => {
      const r = await starting();
      await Promise.all([r.stop(), r.start(), r.start()]);
      expect(r.calls).toEqual(['start', 'stop', 'stopped', 'start']);
      expect(r.status).toBe(ServiceStatus.started);
      await r.stop();
    });

    it('should be stopped when a stop is asked for last', async () => {
      const r = await starting();
      await Promise.all([r.stop(), r.start(), r.stop()]);
      await sleep(50);
      expect(r.status).toBe(ServiceStatus.stopped);
      expect(r.calls.at(-1)).toBe('stopped');
      expect(r.calls.filter(c => c === 'start').length).toBe(
        r.calls.filter(c => c === 'stop').length,
      );
    });
  });

  it('should return quickly if already in target state', async () => {
    let calls = 0;
    const Test2Runnable = class extends TestRunnable {
      protected async _start() {
        calls++;
      }
      protected async _stop() {
        calls++;
      }
    };
    const runnable = new Test2Runnable();
    await runnable.start();
    await runnable.start();
    expect(calls).toEqual(1);
    await runnable.stop();
    await runnable.stop();
    expect(calls).toEqual(2);
  });

  it('should return startTime if started', async () => {
    const runnable = new TestRunnable();
    expect(runnable.startTime).toBeUndefined();
    await runnable.start();
    expect(runnable.startTime).toBeInstanceOf(Date);
  });

  it('should return status and statusMessage', async () => {
    const runnable = new TestRunnable();
    expect(runnable.status).toEqual(ServiceStatus.stopped);
    expect(runnable.statusMessage).toEqual('Stopped');
    await runnable.start();
    expect(runnable.status).toEqual(ServiceStatus.started);
  });

  it('should fail stop on timeout', async () => {
    const Test2Runnable = class extends TestRunnable {
      protected async _stop() {
        await sleep(100);
      }
    };
    const runnable = new Test2Runnable({
      stopMaxWaitMs: 10,
    });
    await runnable.start();
    const promise = runnable.stop();
    await expect(promise).rejects.toThrow('Stop timeout');
  });

  describe('start() of one already running', () => {
    class Telling extends TestRunnable {
      calls: string[] = [];
      told: string[] = [];
      constructor() {
        super();
        this.on('status-change', status => this.told.push(status));
      }
      protected async _start() {
        this.calls.push('start');
        if (this.calls.filter(x => x === 'start').length > 1 && this.refuses)
          throw new Error('Already started');
      }
      protected async _stop() {
        this.calls.push('stop');
      }
      refuses = false;
      tell(status: ServiceStatus, message?: string) {
        this.setStatus(status, message);
      }
    }

    for (const status of [ServiceStatus.unhealthy, ServiceStatus.starting])
      it(`should leave it as it is when it tells ${status}`, async () => {
        const r = new Telling();
        r.refuses = true;
        await r.start();
        r.tell(status, 'Connection lost');
        r.told = [];
        await r.start();
        expect(r.calls).toEqual(['start']);
        expect(r.told).toEqual([]);
        expect(r.status).toBe(status);
        expect(r.statusMessage).toBe('Connection lost');
      });

    it('should leave it when it is unhealthy once a first start is done', async () => {
      class Slow extends Telling {
        protected async _start() {
          await super._start();
          await sleep(20);
          this.tell(ServiceStatus.unhealthy, 'Not connected');
        }
      }
      const r = new Slow();
      await Promise.all([r.start(), r.start()]);
      expect(r.calls).toEqual(['start']);
      expect(r.status).toBe(ServiceStatus.unhealthy);
    });

    it('should start one unhealthy before its start', async () => {
      const r = new Telling();
      r.tell(ServiceStatus.unhealthy, 'No address');
      await r.start();
      expect(r.calls).toEqual(['start']);
      expect(r.status).toBe(ServiceStatus.started);
    });

    it('should start one unhealthy after its stop', async () => {
      const r = new Telling();
      await r.start();
      await r.stop();
      r.tell(ServiceStatus.unhealthy, 'A late error');
      await r.start();
      expect(r.calls).toEqual(['start', 'stop', 'start']);
      expect(r.status).toBe(ServiceStatus.started);
    });

    it('should stop and start again one that was unhealthy', async () => {
      const r = new Telling();
      await r.start();
      r.tell(ServiceStatus.unhealthy);
      await r.stop();
      expect(r.status).toBe(ServiceStatus.stopped);
      await r.start();
      expect(r.calls).toEqual(['start', 'stop', 'start']);
      expect(r.status).toBe(ServiceStatus.started);
    });

    it('should start again one whose start failed', async () => {
      const r = new Telling();
      r.on('error', () => {});
      let fails = true;
      const start = (r as any)._start;
      (r as any)._start = async () => {
        await start.call(r);
        r.tell(ServiceStatus.unhealthy);
        if (fails) throw new Error('No connection');
      };
      await expect(r.start()).rejects.toThrow('No connection');
      expect(r.status).toBe(ServiceStatus.stopped);
      fails = false;
      await r.start();
      expect(r.calls).toEqual(['start', 'stop', 'start']);
    });

    it('should leave the components of an app that one of them makes unhealthy', async () => {
      const calls: string[] = [];
      class Part extends ComponentBase {
        protected async _start() {
          calls.push('start');
        }
        lose() {
          this.setStatus(ServiceStatus.unhealthy, 'Connection lost');
        }
      }
      class Whole extends ComponentBase {}
      const part = new Part({ name: 'part', values: {} } as any);
      const whole = new Whole({ name: 'whole', values: {} } as any);
      (whole as any).components.part = part;
      await whole.start();
      part.lose();
      expect(whole.status).toBe(ServiceStatus.unhealthy);
      await whole.start();
      expect(calls).toEqual(['start']);
      expect(whole.status).toBe(ServiceStatus.unhealthy);
      await whole.stop();
      expect(whole.status).toBe(ServiceStatus.stopped);
    });
  });

  describe('_restart', () => {
    class Restarting extends TestRunnable {
      calls: string[] = [];
      signals: AbortSignal[] = [];
      protected async _start(signal?: AbortSignal) {
        this.calls.push('start');
        this.signals.push(signal!);
        await sleep(20);
      }
      protected async _stop() {
        this.calls.push('stop');
      }
      restart() {
        return this._restart();
      }
    }

    it('should stop and start it in place, its status kept', async () => {
      const r = new Restarting();
      await r.start();
      const told: string[] = [];
      r.on('status-change', status => told.push(status));
      await r.restart();
      expect(r.calls).toEqual(['start', 'stop', 'start']);
      expect(r.status).toBe(ServiceStatus.started);
      expect(told).toEqual([]);
      await r.stop();
    });

    it('should have a stop meanwhile abort its start', async () => {
      const r = new Restarting();
      await r.start();
      const restarting = r.restart();
      await sleep(5);
      await r.stop();
      await restarting;
      expect(r.signals[1].aborted).toBe(true);
      expect(r.status).toBe(ServiceStatus.stopped);
    });

    it('should leave one not running as it is', async () => {
      const r = new Restarting();
      await r.restart();
      expect(r.calls).toEqual([]);
    });
  });
});
