import path from 'node:path';
import { AppFactory } from '@syncbridge/common';
import { expect } from 'expect';
import { createTestEnv } from '../src/index.js';
import { MeterApp } from './_fixtures/demo-ext/src/index.js';

describe("TestEnv: an app changing its configuration's rows", () => {
  const env = createTestEnv({
    from: path.resolve(import.meta.dirname, '_fixtures/demo-ext'),
  });
  afterEach(() => env.reset());
  after(() => env.dispose());

  const codes = (app: MeterApp) => app.values.known?.map(d => d.code);

  it('should save it, and give it to the app as an update', async () => {
    const app = await env.start(MeterApp, {
      values: { known: [{ code: 'a' }] },
    });
    const updated = env.waitForEvent(app, 'values-updated');
    expect(
      await app.addConfigRow('known', { code: 'b', name: '${{ vars.X }}' }),
    ).toEqual({ added: true });
    expect(await updated).toEqual([['known']]);
    expect(app.values.known).toEqual([
      { code: 'a' },
      { code: 'b', name: '${{ vars.X }}' },
    ]);
  });

  it('should add several at once, none twice, none past the most', async () => {
    const app = await env.start(MeterApp);
    const add = (code: string) => app.addConfigRow('known', { code });
    const results = await Promise.all(['a', 'b', 'a', 'c'].map(add));
    expect(results.map(r => r.added)).toEqual([true, true, false, true]);
    await expect(add('d')).rejects.toMatchObject({
      code: 'CONFIG_CHANGE_FULL',
    });
    expect(await add('a')).toEqual({ added: false });
    while (codes(app)?.length !== 3) await new Promise(r => setTimeout(r, 5));
    expect(codes(app)).toEqual(['a', 'b', 'c']);
  });

  it('should change a row, telling one not there and the same values', async () => {
    const app = await env.start(MeterApp, {
      values: { known: [{ code: 'a', name: 'Bed 1' }, { code: 'b' }] },
    });
    const updated = env.waitForEvent(app, 'values-updated');
    const change = (key: string, name: string | null) =>
      app.updateConfigRow('known', key, { name });
    expect(await change('z', 'Bed 9')).toEqual({
      found: false,
      updated: false,
    });
    expect(await change('a', 'Bed 1')).toEqual({ found: true, updated: false });
    expect(await change('b', null)).toEqual({ found: true, updated: false });
    expect(await change('b', 'Bed 2')).toEqual({ found: true, updated: true });
    expect(await change('a', null)).toEqual({ found: true, updated: true });
    await updated;
    expect(app.values.known).toEqual([
      { code: 'a' },
      { code: 'b', name: 'Bed 2' },
    ]);
  });

  it('should leave the app at what a test saves right after a row', async () => {
    const app = await env.start(MeterApp);
    await app.addConfigRow('known', { code: 'row' });
    /* A whole profile: applied before the row's own update */
    const profile = structuredClone(app[AppFactory.PROFILE_KEY]);
    profile.values = { known: [{ code: 'user' }] };
    await env.update(app, profile);
    await new Promise(r => setTimeout(r, 50));
    expect(codes(app)).toEqual(['user']);
  });

  it('should answer one awaited as the app takes in an update, and keep to what a test saved since', async () => {
    const app = await env.start(MeterApp);
    let once = true;
    app.on('values-updated', async () => {
      if (!once) return;
      once = false;
      await app.addConfigRow('known', { code: 'later' });
    });
    await env.update(app, { values: { known: [{ code: 'user' }] } });
    while (codes(app)?.length !== 2) await new Promise(r => setTimeout(r, 5));
    expect(codes(app)).toEqual(['user', 'later']);
    await env.update(app, { values: { known: [] } });
    expect(codes(app)).toEqual([]);
    expect(await app.addConfigRow('known', { code: 'user' })).toEqual({
      added: true,
    });
  });
});
