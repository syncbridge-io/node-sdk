import net from 'node:net';
import {
  App,
  AppBase,
  AppFactory,
  Component,
  ComponentBase,
  DefineVariable,
  Profile,
} from '@syncbridge/common';
import { expect } from 'expect';
import { createTestEnv, type TestEnv } from '../src/index.js';

class LinkVariables {
  @DefineVariable({ default: 'device' })
  declare host: string;

  @DefineVariable({ default: 4100 })
  declare port: number;
}

/** Connects to its device when it starts */
@Component({ className: 'UpdateLinkClient' })
class UpdateLinkClient extends ComponentBase {
  @Component.UseVariables(LinkVariables)
  declare values: LinkVariables;

  socket?: net.Socket;

  protected async _start(abortSignal?: AbortSignal): Promise<void> {
    await super._start(abortSignal);
    this.socket = net.connect(this.values.port, this.values.host);
    this.socket.on('error', () => undefined);
  }

  protected async _stop(): Promise<void> {
    this.socket?.destroy();
    await super._stop();
  }
}

@App({ className: 'UpdateLinksApp' })
class UpdateLinksApp extends AppBase {
  @App.UseComponent({
    uri: UpdateLinkClient.uri,
    multiple: true,
    hotPlug: true,
  })
  declare links: Record<string, UpdateLinkClient>;
}

/* The env registers a class a test declares when a profile names it */
const link = (port: number) => ({ use: UpdateLinkClient, values: { port } });

describe('env.update', () => {
  let env: TestEnv;

  beforeEach(() => {
    env = createTestEnv();
  });

  afterEach(() => env.dispose());

  it('should connect an entry put in as the app runs in the network', async () => {
    const first = env.serve({ port: 4101 });
    const second = env.serve({ port: 4102 });
    const app = await env.start(UpdateLinksApp, {
      components: { links: { a: link(4101) } },
    });
    await first.connection();
    const a = app.links.a;

    await env.update(app, {
      components: {
        links: { a: link(4101), b: link(4102) },
      },
    });
    await second.connection();
    expect(app.links.a).toBe(a);
    expect(app.links.b.status).not.toBe('stopped');
  });

  it('should take a profile as it is', async () => {
    const app = await env.start(UpdateLinksApp, {
      components: { links: { a: link(4101) } },
    });
    const current: Profile = app[AppFactory.PROFILE_KEY];
    const components = { ...current.components };
    delete components['links[a]'];
    await env.update(app, new Profile({ ...current, components }));
    expect(Object.keys(app.links)).toEqual([]);
  });

  it('should refuse an app another env created', async () => {
    const other = createTestEnv();
    const app = await other.create(UpdateLinksApp, {
      components: { links: { a: link(4101) } },
    });
    await expect(env.update(app, {})).rejects.toThrow(
      /was not created by this env/,
    );
    await other.dispose();
  });
});
