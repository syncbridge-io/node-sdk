import { expect } from 'expect';
import {
  ComponentBase,
  NETWORK_CONTEXT,
  type NetworkRequest,
  type NetworkRequester,
  type NetworkTarget,
  ServiceStatus,
} from '../../src/index.js';

describe('requestNetwork', () => {
  const sleep = (ms = 5) => new Promise(r => setTimeout(r, ms));

  /** The host: each ask, answered by the test */
  class Host {
    asks: {
      path: string;
      targets: NetworkTarget[];
      reason?: unknown;
      signal: AbortSignal;
      wait: (targets?: NetworkTarget[]) => void;
      allow: () => void;
      fail: (e: any) => void;
    }[] = [];
    waits = true;
    request: NetworkRequester = (request, { signal, onWaiting }) =>
      new Promise((allow, fail) => {
        const wait = (targets = request.targets) => onWaiting(targets);
        this.asks.push({ ...request, signal, wait, allow, fail });
        if (this.waits) wait();
      });
    get last() {
      return this.asks.at(-1)!;
    }
    refuse(ask = this.last, targets?: NetworkTarget[]) {
      ask.fail(
        Object.assign(new Error('no'), { code: 'NETWORK_REFUSED', targets }),
      );
    }
  }

  class Part extends ComponentBase {
    log: string[] = [];
    told: string[] = [];
    errors: any[] = [];
    host = '10.0.0.1';
    after?: (signal: AbortSignal) => Promise<void>;
    ask = true;
    constructor(init: any) {
      super(init);
      this.on('status-change', (s, m) => this.told.push(m ? `${s}: ${m}` : s));
      this.on('error', e => this.errors.push(e));
    }
    protected async _start(signal: AbortSignal) {
      await super._start(signal);
      const { host } = this;
      this.log.push(`start ${host}`);
      if (this.ask)
        await this.requestNetwork({ connect: { host, port: 1433 } });
      await this.after?.(signal);
      this.log.push(`open ${host}`);
    }
    protected async _stop() {
      this.log.push('stop');
      await super._stop();
    }
    restart() {
      return this._restart();
    }
    tell(status: ServiceStatus, message?: string) {
      this.setStatus(status, message);
    }
  }

  const WAITING = 'Waiting for permission: connect to 10.0.0.1 tcp 1433';
  const REFUSED = 'Network permission refused: connect to 10.0.0.1 tcp 1433';

  let host: Host;
  let all: Part[] = [];
  const make = (name: string, init?: any): Part => {
    const part = new Part({ name, values: {}, startMaxWaitMs: 60, ...init });
    (part as any)[NETWORK_CONTEXT] = { path: name, request: host.request };
    all.push(part);
    return part;
  };
  /** An app of two: `a` asks, `b` does not */
  const makeApp = async () => {
    const app = make('');
    const a = make('a');
    const b = make('b');
    app.ask = b.ask = false;
    app.components = { a, b };
    return { app, a, b };
  };
  beforeEach(() => (host = new Host()));
  afterEach(async () => {
    for (const part of all) await part.stop().catch(() => undefined);
    all = [];
  });

  describe('what is asked', () => {
    const asked = async (request: NetworkRequest) => {
      const part = make('lab/db');
      part.ask = false;
      await part.start();
      host.waits = false;
      const p = part.requestNetwork(request);
      p.catch(() => undefined);
      await sleep();
      host.asks.at(-1)?.allow();
      await p;
      return host.asks;
    };

    it('should be told as targets, each once, with its path and reason', async () => {
      const [ask] = await asked({
        connect: [
          { host: ' db1 ', port: 1433 },
          { host: 'db1', port: '1433' },
          { host: '10.0.0.2', port: '5000 - 5010', protocol: 'udp' },
        ],
        listen: { port: 2575 },
        reason: { en: 'The database', tr: 'Veritabanı' },
      });
      expect(ask.path).toBe('lab/db');
      expect(ask.reason).toEqual({ en: 'The database', tr: 'Veritabanı' });
      expect(ask.targets).toEqual([
        { direction: 'out', protocol: 'tcp', address: 'db1', port: '1433' },
        {
          direction: 'out',
          protocol: 'udp',
          address: '10.0.0.2',
          port: '5000-5010',
        },
        { direction: 'in', protocol: 'tcp', address: 'any', port: '2575' },
      ]);
    });

    it('should be told an IPv6 address without its zone', async () => {
      const [ask] = await asked({
        connect: [
          { host: 'fe80::1%eth0', port: 1 },
          { host: 'fe80::1%en1', port: 1 },
        ],
      });
      expect(ask.targets.map(t => t.address)).toEqual(['fe80::1']);
    });

    it('should not ask for nothing, nor for any free port', async () => {
      expect(await asked({})).toEqual([]);
      expect(await asked({ listen: { port: 0 }, connect: [] })).toEqual([]);
    });

    for (const [what, request] of Object.entries<any>({
      'no host': { connect: { port: 1 } },
      'an empty host': { connect: { host: ' ', port: 1 } },
      'no port': { connect: { host: 'a' } },
      'port 0 to connect to': { connect: { host: 'a', port: 0 } },
      'an empty port to listen on': { listen: { port: '' } },
      'a port too high': { listen: { port: 65536 } },
      'a range backwards': { listen: { port: '20-10' } },
      'another protocol': { listen: { port: 1, protocol: 'sctp' } },
      'a reason that is no text': { listen: { port: 1 }, reason: 5 },
      'nothing at all': undefined,
    }))
      it(`should refuse ${what}, also where none is asked`, async () => {
        const part = make('a');
        (part as any)[NETWORK_CONTEXT] = undefined;
        await expect(part.requestNetwork(request)).rejects.toMatchObject({
          code: 'NETWORK_REQUEST_INVALID',
        });
      });

    it('should not be asked before its start', async () => {
      await expect(
        make('a').requestNetwork({ listen: { port: 1 } }),
      ).rejects.toMatchObject({ code: 'NETWORK_REQUEST_INVALID' });
    });

    it('should resolve at once without a host that asks', async () => {
      const part = make('a');
      (part as any)[NETWORK_CONTEXT] = { path: 'a' };
      await part.start();
      expect(part.status).toBe(ServiceStatus.started);
      expect(part.told).toEqual(['starting', 'started']);
    });

    it('should go on, telling its log, when it could not be asked', async () => {
      const warnings: string[] = [];
      const part = make('a', {
        logger: { warn: (m: string) => warnings.push(m) },
      });
      (part as any)[NETWORK_CONTEXT].request = () => {
        throw new Error('Not reachable');
      };
      await part.start();
      expect(part.status).toBe(ServiceStatus.started);
      expect(warnings).toEqual([expect.stringMatching(/1433.*Not reachable/)]);
    });
  });

  describe('covered by a rule', () => {
    it('should start as if it had not asked', async () => {
      host.waits = false;
      const part = make('a');
      const started = part.start();
      await sleep();
      expect(part.status).toBe(ServiceStatus.starting);
      host.last.allow();
      await started;
      expect(part.told).toEqual(['starting', 'started']);
    });
  });

  describe('waiting', () => {
    it('should keep it alone from starting, longer than a start may take', async () => {
      const { app, a, b } = await makeApp();
      await app.start();
      expect(a.told).toEqual(['starting', `unhealthy: ${WAITING}`]);
      expect(a.log).toEqual(['start 10.0.0.1']);
      expect(b.status).toBe(ServiceStatus.started);
      expect([app.status, app.statusMessage]).toEqual(['unhealthy', WAITING]);
      await sleep(150);
      expect([a.status, b.status]).toEqual(['unhealthy', 'started']);
      host.last.allow();
      await sleep();
      expect(a.told.slice(2)).toEqual(['starting', 'started']);
      expect(a.log).toEqual(['start 10.0.0.1', 'open 10.0.0.1']);
      expect(app.status).toBe(ServiceStatus.started);
    });

    it('should not start it again when start() is called meanwhile', async () => {
      const part = make('a');
      await part.start();
      await part.start();
      expect(part.log).toEqual(['start 10.0.0.1']);
      expect(host.asks).toHaveLength(1);
    });

    it('should end as it stops, and ask again as it starts', async () => {
      const { app, a } = await makeApp();
      await app.start();
      const { signal, allow } = host.last;
      await app.stop();
      expect(signal.aborted).toBe(true);
      expect(a.told.slice(2)).toEqual(['stopping', 'stopped']);
      allow();
      await sleep();
      expect(a.log).toEqual(['start 10.0.0.1', 'stop']);
      expect(a.errors).toEqual([]);
      await app.start();
      expect(host.asks).toHaveLength(2);
      host.last.allow();
      await sleep();
      expect(app.status).toBe(ServiceStatus.started);
    });

    it('should stop it when who started it aborts', async () => {
      const part = make('a');
      const controller = new AbortController();
      await part.start(controller.signal);
      controller.abort();
      await sleep();
      expect(part.status).toBe(ServiceStatus.stopped);
      expect(host.last.signal.aborted).toBe(true);
    });

    it('should ask anew with its new values as it is restarted', async () => {
      const part = make('a');
      await part.start();
      const first = host.last;
      part.host = '10.0.0.2';
      /* Not waited for: an update of the profile waits for this */
      await part.restart();
      expect(first.signal.aborted).toBe(true);
      expect(part.statusMessage).toContain('10.0.0.2');
      first.allow();
      await sleep();
      expect(part.log).toEqual(['start 10.0.0.1', 'stop', 'start 10.0.0.2']);
      host.last.allow();
      await sleep();
      expect(part.log.at(-1)).toBe('open 10.0.0.2');
      expect(part.status).toBe(ServiceStatus.started);
      expect(part.errors).toEqual([]);
    });

    it('should wait for the last of restarts one after another', async () => {
      const part = make('a');
      await part.start();
      for (const last of ['2', '3', '4']) {
        part.host = `10.0.0.${last}`;
        await part.restart();
      }
      for (const ask of host.asks) ask.allow();
      await sleep();
      expect(part.log.filter(x => x.startsWith('open'))).toEqual([
        'open 10.0.0.4',
      ]);
      expect(part.status).toBe(ServiceStatus.started);
      await part.stop();
      expect(part.status).toBe(ServiceStatus.stopped);
    });

    it('should start it by the next restart when its stop failed in one', async () => {
      const part = make('a');
      await part.start();
      const stop = (part as any)._stop;
      (part as any)._stop = async () => {
        throw new Error('Not there yet');
      };
      /* As modules do with one that failed */
      await part.restart();
      expect(part.statusMessage).toBe('Not there yet');
      (part as any)._stop = stop;
      await part.restart();
      host.last.allow();
      await sleep();
      expect(part.status).toBe(ServiceStatus.started);
    });

    it('should tell why when it is unhealthy already, then that again', async () => {
      const part = make('a');
      part.ask = false;
      await part.start();
      part.tell(ServiceStatus.unhealthy, 'Connection lost');
      part.told = [];
      const asked = part.requestNetwork({ listen: { port: 1 } });
      await sleep();
      host.last.allow();
      await asked;
      expect(part.told).toEqual([
        'unhealthy: Waiting for permission: listen on tcp 1',
        'unhealthy: Connection lost',
      ]);
    });

    it('should leave a status told meanwhile', async () => {
      const part = make('a');
      part.ask = false;
      await part.start();
      const asked = part.requestNetwork({ listen: { port: 1 } });
      await sleep();
      part.tell(ServiceStatus.starting, 'Connecting');
      host.last.allow();
      await asked;
      expect([part.status, part.statusMessage]).toEqual([
        'starting',
        'Connecting',
      ]);
    });

    it('should tell what still waits of several asked at once', async () => {
      const part = make('a');
      part.ask = false;
      await part.start();
      const first = part.requestNetwork({ listen: { port: 1 } });
      const second = part.requestNetwork({
        listen: [2, 3, 4, 5, 6].map(port => ({ port })),
      });
      await sleep();
      expect(part.statusMessage).toBe(
        'Waiting for permission: listen on tcp 2, listen on tcp 3, listen on tcp 4, and 2 more',
      );
      /* Some allowed: told anew */
      host.last.wait(host.last.targets.slice(4));
      expect(part.statusMessage).toMatch(/: listen on tcp 6$/);
      host.last.allow();
      await second;
      expect(part.statusMessage).toMatch(/: listen on tcp 1$/);
      host.asks[0].allow();
      await first;
      expect(part.status).toBe(ServiceStatus.started);
    });

    it('should give the rest of its start its time anew', async () => {
      const part = make('a');
      part.after = () => sleep(40) as Promise<void>;
      await part.start();
      await sleep(50);
      host.last.allow();
      await sleep(50);
      expect(part.status).toBe(ServiceStatus.started);
    });

    for (const [what, after, message] of [
      [
        'fails',
        async () => Promise.reject(new Error('No answer')),
        'No answer',
      ],
      ['takes too long', () => sleep(1000), 'Start timeout'],
    ] as const)
      it(`should leave it alone unhealthy when what follows ${what}`, async () => {
        const { app, a, b } = await makeApp();
        a.after = after as any;
        await app.start();
        host.last.allow();
        await sleep(90);
        expect([a.status, a.statusMessage]).toEqual(['unhealthy', message]);
        expect(a.errors.map(e => e.message)).toEqual([message]);
        expect(b.status).toBe(ServiceStatus.started);
        /* Its settings corrected: started by the restart */
        a.after = undefined;
        await a.restart();
        host.last.allow();
        await sleep();
        expect(a.status).toBe(ServiceStatus.started);
      });
  });

  describe('asked wrong', () => {
    const wrong = Object.assign(new Error('10.0.0.x is not an address'), {
      code: 'NETWORK_REQUEST_INVALID',
    });

    for (const waits of [true, false])
      it(`should keep it alone unhealthy when its host tells so${waits ? ' as it waits' : ''}`, async () => {
        host.waits = waits;
        const { app, a, b } = await makeApp();
        const started = app.start();
        await sleep();
        host.last.fail(wrong);
        await started;
        await sleep();
        expect([a.status, a.statusMessage]).toEqual([
          'unhealthy',
          'Network request: 10.0.0.x is not an address',
        ]);
        expect(a.errors.map(e => e.code)).toEqual(['NETWORK_REQUEST_INVALID']);
        expect(b.status).toBe(ServiceStatus.started);
      });

    it('should keep it alone unhealthy, and start it once corrected', async () => {
      const { app, a, b } = await makeApp();
      a.host = '';
      await app.start();
      expect([a.status, b.status]).toEqual(['unhealthy', 'started']);
      expect(a.statusMessage).toContain('host');
      expect(host.asks).toEqual([]);
      a.host = '10.0.0.2';
      await a.restart();
      host.last.allow();
      await sleep();
      expect(app.status).toBe(ServiceStatus.started);
    });
  });

  describe('started by a restart', () => {
    for (const [what, after, message] of [
      ['fails', async () => Promise.reject(new Error('In use')), 'In use'],
      ['takes too long', () => sleep(1000), 'Start timeout'],
    ] as const)
      it(`should be so again when that ${what}`, async () => {
        host.waits = false;
        const part = make('a');
        const started = part.start();
        await sleep();
        host.refuse();
        await started;
        /* Allowed at once, then what follows fails: no wait in it */
        part.after = after as any;
        let restarted = part.restart();
        await sleep();
        host.last.allow();
        await restarted;
        expect([part.status, part.statusMessage]).toEqual([
          'unhealthy',
          message,
        ]);
        part.after = undefined;
        restarted = part.restart();
        await sleep();
        host.last.allow();
        await restarted;
        expect(part.status).toBe(ServiceStatus.started);
      });
  });

  it('should be started once allowed when its start did not wait for it', async () => {
    const part = make('a');
    part.ask = false;
    let asked: Promise<void> | undefined;
    part.after = async () => {
      asked = part.requestNetwork({ listen: { port: 1 } });
      await sleep(20);
    };
    await part.start();
    await sleep(30);
    expect(part.status).toBe(ServiceStatus.unhealthy);
    host.last.allow();
    await asked;
    expect(part.status).toBe(ServiceStatus.started);
  });

  it('should be stopped once when another of its app fails to start', async () => {
    const { app, a, b } = await makeApp();
    b.after = async () => {
      await sleep(20);
      throw new Error('In use');
    };
    await expect(app.start()).rejects.toThrow('In use');
    await sleep();
    expect([app.status, a.status, b.status]).toEqual([
      'stopped',
      'stopped',
      'stopped',
    ]);
    expect(a.log.filter(x => x === 'stop')).toHaveLength(1);
  });

  describe('refused', () => {
    for (const waits of [true, false])
      it(`should keep it alone unhealthy, ${waits ? 'refused as it waits' : 'refused before'}`, async () => {
        host.waits = waits;
        const { app, a, b } = await makeApp();
        const started = app.start();
        await sleep();
        host.refuse();
        await started;
        await sleep();
        expect([a.status, a.statusMessage]).toEqual(['unhealthy', REFUSED]);
        expect(a.errors.map(e => e.code)).toEqual(['NETWORK_REFUSED']);
        expect(a.log).toEqual(['start 10.0.0.1']);
        expect(b.status).toBe(ServiceStatus.started);
        expect(app.status).toBe(ServiceStatus.unhealthy);
        /* Asked again with other values */
        a.host = '10.0.0.2';
        const restarted = a.restart();
        await sleep();
        host.last.allow();
        await restarted;
        await sleep();
        expect(a.status).toBe(ServiceStatus.started);
        expect(app.status).toBe(ServiceStatus.started);
        await app.stop();
        expect([app.status, a.status]).toEqual(['stopped', 'stopped']);
      });

    it('should stay so when it is restarted and refused at once', async () => {
      host.waits = false;
      const part = make('a');
      const started = part.start();
      await sleep();
      host.last.allow();
      await started;
      const restarted = part.restart();
      await sleep();
      host.refuse();
      await restarted;
      expect([part.status, part.statusMessage]).toEqual(['unhealthy', REFUSED]);
    });

    it('should throw to the module, with those refused', async () => {
      const part = make('a');
      part.ask = false;
      await part.start();
      const asked = part.requestNetwork({
        listen: [{ port: 1 }, { port: 2 }],
      });
      asked.catch(() => undefined);
      await sleep();
      host.refuse(host.last, [host.last.targets[1]]);
      const e: any = await asked.catch(x => x);
      expect(e.code).toBe('NETWORK_REFUSED');
      expect(e.message).toBe('Network permission refused: listen on tcp 2');
      expect(e.targets).toEqual([host.last.targets[1]]);
      expect(part.status).toBe(ServiceStatus.started);
    });
  });
});
