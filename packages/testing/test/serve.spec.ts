import { AsyncLocalStorage } from 'node:async_hooks';
import net from 'node:net';
import { App, AppBase, Component, ComponentBase } from '@syncbridge/common';
import { createTestEnv } from '../src/index.js';

/** Connects, and does not wait for it */
@Component({ className: 'EagerClient' })
class EagerClient extends ComponentBase {
  sockets: net.Socket[] = [];

  /** As if called by the component: in the env's network */
  connect = () => this.inNetwork(() => this.open());
  protected inNetwork = (fn: () => void) => fn();

  protected open() {
    const socket = net.connect(4301, 'device');
    socket.on('error', () => undefined);
    this.sockets.push(socket);
  }

  protected async _start(): Promise<void> {
    this.inNetwork = AsyncLocalStorage.snapshot();
    this.connect();
  }

  protected async _stop(): Promise<void> {
    for (const socket of this.sockets.splice(0)) socket.destroy();
  }
}

@App({ className: 'EagerApp' })
class EagerApp extends AppBase {
  @App.UseComponent({ uri: EagerClient.uri, required: true })
  declare a: EagerClient;
}

describe('env.serve', () => {
  it('should not wait for a connection made as it closes', async () => {
    const env = createTestEnv();
    const device = env.serve({ port: 4301 });
    const app = await env.start(EagerApp, {
      components: { a: { use: EagerClient } },
    });
    await device.connection();
    /* On its way, not accepted yet, as the first one is being closed */
    app.a.connect();
    await env.dispose();
  }).timeout(2000);

  it('should be there for an app that connects as it starts', async () => {
    const env = createTestEnv();
    try {
      const app = await env.create(EagerApp, {
        components: { a: { use: EagerClient } },
      });
      const device = env.serve({ port: 4301 });
      await app.start();
      await device.connection({ timeout: 1000 });
    } finally {
      await env.dispose();
    }
  });
});
