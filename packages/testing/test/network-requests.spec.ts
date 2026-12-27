import net from 'node:net';
import {
  App,
  AppBase,
  Component,
  ComponentBase,
  DefineVariable,
  ServiceStatus,
} from '@syncbridge/common';
import { expect } from 'expect';
import { createTestEnv, type TestEnv } from '../src/index.js';

class AskingVariables {
  @DefineVariable({ default: 'device', hotPlug: true })
  declare host: string;

  @DefineVariable({ default: 4100, hotPlug: true })
  declare port: number;
}

/** Asks for its device, connects, and does so anew as its settings change */
@Component({ className: 'AskingClient' })
class AskingClient extends ComponentBase {
  @Component.UseVariables(AskingVariables)
  declare values: AskingVariables;

  socket?: net.Socket;

  protected async _init(): Promise<void> {
    await super._init();
    this.on('values-updated', () => this._restart());
  }

  protected async _start(abortSignal?: AbortSignal): Promise<void> {
    await super._start(abortSignal);
    const { host, port } = this.values;
    await this.requestNetwork({ connect: { host, port }, reason: 'Results' });
    this.socket = net.connect(port, host);
    this.socket.on('error', () => undefined);
  }

  protected async _stop(): Promise<void> {
    this.socket?.destroy();
    this.socket = undefined;
    await super._stop();
  }
}

@App({ className: 'AskingApp' })
class AskingApp extends AppBase {
  @App.UseComponent({ uri: AskingClient.uri, required: true })
  declare a: AskingClient;

  @App.UseComponent({ uri: AskingClient.uri })
  declare b?: AskingClient;
}

const on = (port: number) => ({ use: AskingClient, values: { port } });

describe('env.holdNetwork', () => {
  let env: TestEnv;
  beforeEach(() => (env = createTestEnv()));
  afterEach(() => env.dispose());

  it('should allow all at once unless held', async () => {
    const device = env.serve({ port: 4201 });
    await env.start(AskingApp, { components: { a: on(4201) } });
    await device.connection();
  });

  it("should wait for the test's answer, then connect in the network", async () => {
    const device = env.serve({ port: 4201 });
    const other = env.serve({ port: 4202 });
    const network = env.holdNetwork();
    const app = await env.create(AskingApp, {
      components: { a: on(4201), b: on(4202) },
    });
    await app.start();
    expect(app.status).toBe(ServiceStatus.unhealthy);
    expect(network.waiting.map(r => r.path)).toEqual(['a', 'b']);
    expect(network.waiting[0]).toEqual({
      path: 'a',
      targets: [
        { direction: 'out', protocol: 'tcp', address: 'device', port: '4201' },
      ],
      reason: 'Results',
    });
    network.allow('b');
    await other.connection();
    expect([app.a.status, app.b!.status]).toEqual(['unhealthy', 'started']);
    network.allow();
    await env.waitFor(app, ServiceStatus.started);
    await device.connection();
    expect(network.waiting).toEqual([]);
    expect(() => network.allow()).toThrow('No network request waits');
    /* Allowed once: not asked of the test again */
    await app.stop();
    await app.start();
    expect(app.status).toBe(ServiceStatus.started);
    expect(network.requests).toHaveLength(4);
  });

  it('should take in changed settings as it waits, and ask with them', async () => {
    const device = env.serve({ port: 4202 });
    const network = env.holdNetwork();
    const app = await env.create(AskingApp, { components: { a: on(4201) } });
    await app.start();
    /* Not held back by the wait it begins */
    await env.update(app, { components: { a: on(4202) } });
    expect(network.waiting.map(r => r.targets[0].port)).toEqual(['4202']);
    network.allow();
    await device.connection();
    expect(app.status).toBe(ServiceStatus.started);
  });

  it('should leave the refused one alone unhealthy', async () => {
    env.serve({ port: 4202 });
    const network = env.holdNetwork();
    const app = await env.create(AskingApp, {
      components: { a: on(4201), b: on(4202) },
    });
    await app.start();
    network.refuse('a');
    network.allow('b');
    await env.waitFor(app.b!, ServiceStatus.started);
    expect([app.a.status, app.a.statusMessage]).toEqual([
      'unhealthy',
      'Network permission refused: connect to device tcp 4201',
    ]);
    /* Refused before its start: the same */
    await app.stop();
    await app.start();
    expect([app.a.status, app.b!.status]).toEqual(['unhealthy', 'started']);
  });

  it('should hold no longer after a reset', async () => {
    env.holdNetwork();
    await env.reset();
    await env.start(AskingApp, { components: { a: on(4201) } });
  });
});
