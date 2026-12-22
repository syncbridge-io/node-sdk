import { expect } from 'expect';
import {
  App,
  AppBase,
  AppFactory,
  Component,
  ComponentBase,
  decodeProfileSilent,
  encodeProfileSilent,
  ExtensionRegistry,
  LogChannel,
  LogChannelWriter,
  type Profile,
} from '../../src/index.js';

@Component({ displayName: 'Channel component' })
class ChannelComponent extends ComponentBase {
  @LogChannel({
    name: 'communication',
    kind: 'transmit',
    title: 'Device',
    events: ['connect', 'disconnect', 'read', 'write'],
  })
  declare readonly ioLogChannel: LogChannel;
}

@App({ displayName: 'Channel app' })
class ChannelApp extends AppBase {
  @LogChannel({ level: 'warn' })
  declare readonly audit: LogChannel;

  @App.UseComponent({ required: true })
  declare readonly device: ChannelComponent;
}

describe('LogChannel', () => {
  const written: [string, LogChannel.Entry][] = [];
  const logSink: LogChannel.Sink = (channel, entry) =>
    written.push([channel, entry]);

  before(async () => {
    await ExtensionRegistry.registerClass(ChannelComponent);
    await ExtensionRegistry.registerClass(ChannelApp);
  });

  beforeEach(() => (written.length = 0));

  const profile = (settings?: any): Profile =>
    ({
      id: 'p1',
      displayName: 'Channels',
      appUri: ChannelApp.uri,
      settings,
      components: {
        device: { uri: ChannelComponent.uri, settings: undefined },
      },
    }) as any;

  it('should be in the metadata, its name defaulting to the property', () => {
    const prc = ExtensionRegistry.getApp(ChannelApp.uri);
    expect(prc.metadata.logChannels).toEqual({
      audit: expect.objectContaining({
        name: 'audit',
        propertyKey: 'audit',
        kind: 'text',
        level: 'warn',
      }),
    });
    const cmp = ExtensionRegistry.getComponent(ChannelComponent.uri);
    expect(cmp.metadata.logChannels?.communication).toEqual(
      expect.objectContaining({
        name: 'communication',
        propertyKey: 'ioLogChannel',
        kind: 'transmit',
        title: 'Device',
        events: ['connect', 'disconnect', 'read', 'write'],
      }),
    );
  });

  it('should assign the channels to their properties and hand records to the sink', async () => {
    const app = (await AppFactory.createApp(profile(), {
      logSink,
    })) as ChannelApp;
    expect(app.audit.fullName).toBe('audit');
    expect(app.device.ioLogChannel.fullName).toBe('device/communication');
    app.device.ioLogChannel.write({
      direction: 'in',
      details: '10.0.0.5:2575',
      data: 'MSH|^~\\&',
    });
    expect(written).toEqual([
      [
        'device/communication',
        expect.objectContaining({
          direction: 'in',
          details: '10.0.0.5:2575',
          data: 'MSH|^~\\&',
          source: 'device',
          time: expect.any(Date),
        }),
      ],
    ]);
  });

  it('should drop records below the level and of disabled channels', async () => {
    const app = (await AppFactory.createApp(profile(), {
      logSink,
    })) as ChannelApp;
    app.audit.info('below warn');
    app.audit.error('kept');
    expect(written.map(([, e]) => e.message)).toEqual(['kept']);

    written.length = 0;
    const p = profile({ logs: { channels: { audit: { enabled: false } } } });
    p.components!.device.settings = {
      logs: { channels: { communication: { enabled: false } } },
    };
    await AppFactory.updateApp(app, p);
    app.audit.error('dropped');
    app.device.ioLogChannel.write({ direction: 'out', data: 'x' });
    expect(written).toEqual([]);
    expect(app.audit.enabled).toBe(false);
  });

  it('should write only the events a profile picks, data as read and write', async () => {
    const p = profile();
    p.components!.device.settings = {
      logs: { channels: { communication: { events: ['connect', 'write'] } } },
    };
    const app = (await AppFactory.createApp(p, {
      logSink,
    })) as ChannelApp;
    const channel = app.device.ioLogChannel;
    channel.write({ direction: 'info', event: 'connect', message: 'up' });
    channel.write({ direction: 'in', data: 'received' });
    channel.write({ direction: 'out', data: 'sent' });
    channel.write({ direction: 'info', event: 'disconnect', message: 'down' });
    /* A note of no event is not picked out */
    channel.write({ direction: 'info', message: 'note' });
    expect(written.map(([, e]) => [e.event, e.message ?? e.data])).toEqual([
      ['connect', 'up'],
      ['write', 'sent'],
      [undefined, 'note'],
    ]);

    /* Without events picked, all are written */
    written.length = 0;
    await AppFactory.updateApp(app, profile());
    channel.write({ direction: 'in', data: 'received' });
    expect(written.map(([, e]) => e.event)).toEqual(['read']);
  });

  it('should warn of settings naming a channel or an event the element does not have', async () => {
    const p = profile({
      logs: { channels: { console: { retentionDays: 3 }, audt: {} } },
    });
    p.components!.device.settings = {
      logs: {
        channels: { communication: { events: ['connect', 'conect', 'ack'] } },
      },
    };
    const r = decodeProfileSilent(p);
    /* Warnings: the worker is not stopped for a log setting */
    expect(r.result).toBe(true);
    expect(r.issues?.map(i => [i.severity, i.location, i.message])).toEqual([
      [
        'warning',
        'settings/logs/channels/audt',
        '"audt" is not a log channel of this element',
      ],
      [
        'warning',
        'components/device/settings/logs/channels/communication/events',
        '"conect", "ack" are not events of the "communication" channel. It has: connect, disconnect, read, write',
      ],
    ]);
  });

  describe('enabledUntil', () => {
    const realNow = Date.now;
    const end = '2026-12-22T23:15:00+03:00';
    const endMs = Date.UTC(2026, 11, 22, 20, 15);
    afterEach(() => (Date.now = realNow));

    const withDevice = (communication: any) => {
      const p = profile();
      p.components!.device.settings = {
        logs: { channels: { communication } },
      };
      return p;
    };

    it('should write until its time, then stop with nothing told to it', async () => {
      Date.now = () => endMs - 1;
      const app = (await AppFactory.createApp(
        withDevice({ enabledUntil: end }),
        { logSink },
      )) as ChannelApp;
      const channel = app.device.ioLogChannel;
      expect(channel.enabled).toBe(true);
      channel.write({ data: 'before' });
      Date.now = () => endMs;
      expect(channel.enabled).toBe(false);
      channel.write({ data: 'after' });
      expect(written.map(([, e]) => e.data)).toEqual(['before']);

      /* Given more time, then none: it writes again */
      await AppFactory.updateApp(
        app,
        withDevice({ enabledUntil: '2026-12-22T23:16:00+03:00' }),
      );
      channel.write({ data: 'longer' });
      await AppFactory.updateApp(app, withDevice({}));
      Date.now = () => endMs + 1e9;
      channel.write({ data: 'no end' });
      expect(written.map(([, e]) => e.data)).toEqual([
        'before',
        'longer',
        'no end',
      ]);
    });

    it('should not turn on a channel that is off', async () => {
      Date.now = () => endMs - 1;
      const app = (await AppFactory.createApp(
        withDevice({ enabled: false, enabledUntil: end }),
        { logSink },
      )) as ChannelApp;
      app.device.ioLogChannel.write({ data: 'x' });
      expect(written).toEqual([]);

      const off = new LogChannelWriter(
        { name: 'raw', enabled: false } as any,
        '',
        logSink,
      );
      off.configure({ enabledUntil: end });
      expect(off.enabled).toBe(false);
    });

    it('should take a time it cannot read as over, never as no end', () => {
      const writer = new LogChannelWriter({ name: 'raw' } as any, '', logSink);
      writer.configure({ enabledUntil: 'tomorrow' });
      expect(writer.enabled).toBe(false);
    });

    it('should refuse one that is not a time with its offset, where it is', () => {
      for (const bad of [
        '',
        'tomorrow',
        '2026-12-22T23:15:00',
        '2026-02-30T10:00:00Z',
      ])
        for (const codec of [decodeProfileSilent, encodeProfileSilent]) {
          const r = codec(withDevice({ enabledUntil: bad }));
          expect(r.result).toBe(false);
          expect(r.issues?.map((i: any) => i.location)).toEqual([
            'components/device/settings/logs/channels/communication/enabledUntil',
          ]);
        }
      const own = decodeProfileSilent(
        profile({ logs: { channels: { console: { enabledUntil: 'x' } } } }),
      );
      expect(own.issues?.map((i: any) => i.location)).toEqual([
        'settings/logs/channels/console/enabledUntil',
      ]);
    });

    it('should be kept as written, with maxSize, and absent when not given', () => {
      for (const codec of [decodeProfileSilent, encodeProfileSilent]) {
        const p = withDevice({ enabledUntil: end });
        p.settings = { logs: { maxSize: 1048576 } } as any;
        const r: any = codec(p);
        expect(r.result).toBe(true);
        expect(r.profile.settings.logs.maxSize).toBe(1048576);
        const at = (x: any) =>
          x.profile.components.device.settings.logs.channels.communication;
        expect(at(r).enabledUntil).toBe(end);

        const none: any = codec({
          ...withDevice({ enabled: true }),
          settings: { logs: {} },
        } as any);
        expect('enabledUntil' in at(none)).toBe(false);
        expect('maxSize' in none.profile.settings.logs).toBe(false);
      }
    });

    it('should refuse a maxSize that is not a whole number above 0', () => {
      for (const maxSize of [0, -1, 1.5, 'big'])
        for (const codec of [decodeProfileSilent, encodeProfileSilent])
          expect(() => codec(profile({ logs: { maxSize } }))).toThrow(
            /settings\.logs\.maxSize/,
          );
    });
  });
});
