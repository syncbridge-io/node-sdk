import path from 'node:path';
import { Widget, widgetMetadataOf } from '@syncbridge/common';
import { expect } from 'expect';
import { createTestEnv, TestDashboards } from '../src/index.js';
import { MeterApp } from './_fixtures/demo-ext/src/index.js';

const FIXTURE = path.resolve(import.meta.dirname, '_fixtures/demo-ext');

describe('A test env reading dashboards', () => {
  const env = createTestEnv({ from: FIXTURE });

  afterEach(() => env.reset());
  after(() => env.dispose());

  it('should show each write at once, by the widget path, under the bounds SyncBridge keeps', async () => {
    const app = await env.start(MeterApp);
    expect(env.dashboard(app, 'meter/count')).toBeUndefined();
    app.read('a', 10);
    app.read('b', 20);
    app.read('c', 30);
    app.read('a', 40);
    expect(env.dashboard(app, 'meter/count')).toMatchObject({
      kind: 'value',
      value: 4,
    });
    /* Three points at most: the first went */
    const rate = env.dashboard(app, 'meter/rate');
    expect(rate?.kind === 'series' && rate.series.in.map(p => p[1])).toEqual([
      20, 30, 40,
    ]);
    /* Two rows at most: a, upserted again, kept its place; b went */
    expect(env.dashboard(app, 'meter/devices')).toEqual({
      kind: 'table',
      rows: [
        { key: 'c', row: { name: 'c' } },
        { key: 'a', row: { name: 'a' } },
      ],
    });
    expect(env.dashboardIssues(app)).toEqual({});
  });

  it("should write a chart's counts as one point when the test flushes them", async () => {
    const app = await env.start(MeterApp);
    app.receive(100);
    app.receive(50);
    expect(env.dashboard(app, 'meter/bytes')).toBeUndefined();
    env.flushCounts(app);
    const bytes = env.dashboard(app, 'meter/bytes');
    expect(bytes?.kind === 'series' && bytes.series.rx.map(p => p[1])).toEqual([
      150,
    ]);
  });

  it('should tell the widgets defined as the app runs, and what is wrong with one, as SyncBridge would', async () => {
    const app = await env.start(MeterApp);
    app.defineDevice('bed-3');
    expect(env.definedWidgets(app, 'meter').map(w => w.id)).toEqual([
      'bed-3',
      'broken',
    ]);
    expect(env.dashboard(app, 'meter/bed-3')).toMatchObject({ value: 1 });
    expect(env.dashboardIssues(app)).toEqual({
      'meter/broken': ['it needs "max"'],
    });
    expect(
      env.logs(app).some(e => String(e.message).includes('meter/broken')),
    ).toBe(true);
  });

  describe('running an action of a card', () => {
    it('should show the actions of each row, and run one with the answers the test gives', async () => {
      const app = await env.start(MeterApp);
      app.read('a', 10);
      expect(env.dashboard(app, 'meter/cards')).toEqual({
        kind: 'table',
        rows: [{ key: 'a', row: { name: 'a' }, actions: ['rename'] }],
      });
      expect(
        await env.runAction(app, 'meter/cards', 'a', 'rename', {
          user: 'ayse',
          answers: [{ name: 'Bed 3' }],
        }),
      ).toEqual({ message: 'Renamed by ayse' });
      expect(env.dashboard(app, 'meter/cards')).toMatchObject({
        rows: [{ row: { name: 'Bed 3' } }],
      });
      expect(
        await env.runAction(app, 'meter/cards', 'a', 'rename', {
          answers: request => {
            expect(request.values).toEqual({ name: 'Bed 3' });
            return undefined;
          },
        }),
      ).toEqual({});
      expect(env.dashboardIssues(app)).toEqual({});
    });

    it('should fail as SyncBridge would, and tell an answer missing or refused', async () => {
      const app = await env.start(MeterApp);
      app.read('a', 10);
      const rename = (options?: any, key = 'a') =>
        env.runAction(app, 'meter/cards', key, 'rename', options);
      await expect(rename({}, 'z')).rejects.toMatchObject({
        code: 'DASHBOARD_ACTION_ROW_GONE',
      });
      await expect(rename()).rejects.toThrow(
        /asked its user, and the test gives no answer/,
      );
      await expect(rename({ answers: [{}] })).rejects.toThrow(
        /The answer was refused: name: /,
      );
      await expect(rename({ answers: () => ({}) })).rejects.toThrow(
        /The answers were refused: name: /,
      );
    });
  });

  it('should hold a text by language as it was written, no language picked', () => {
    const d = new TestDashboards();
    d.apply({
      op: 'define',
      dashboard: 'ops',
      widget: widgetMetadataOf('hr', Widget.stat()),
    });
    const value = { en: 'No patient', tr: 'Hasta yok' };
    const hint = { en: 'Bed empty', tr: 'Yatak boş' };
    d.apply({ op: 'set', widget: 'ops/hr', value, hint });
    expect(d.get('ops/hr')).toMatchObject({ kind: 'value', value, hint });
  });

  it("should hold a value with its tone and hint, and the attention not ended - a row's going with the row", () => {
    const d = new TestDashboards();
    d.apply({
      op: 'define',
      dashboard: 'ops',
      widget: widgetMetadataOf('hr', Widget.stat()),
    });
    d.apply({
      op: 'define',
      dashboard: 'ops',
      widget: widgetMetadataOf(
        'beds',
        Widget.table({ columns: [{ field: 'hr' }] }),
      ),
    });
    d.apply({
      op: 'set',
      widget: 'ops/hr',
      value: 132,
      tone: 'error',
      hint: 'High',
    });
    d.apply({ op: 'attend', widget: 'ops/hr', attention: 'pulse' });
    expect(d.get('ops/hr')).toMatchObject({
      kind: 'value',
      value: 132,
      tone: 'error',
      hint: 'High',
      attention: [{ attention: 'pulse' }],
    });
    /* One over by its duration takes the place of the one before */
    d.apply({
      op: 'attend',
      widget: 'ops/hr',
      attention: 'highlight',
      until: Date.now() - 1,
    });
    expect(d.get('ops/hr')?.attention).toBeUndefined();
    /* A row's needs the row, and goes with it */
    d.apply({
      op: 'attend',
      widget: 'ops/beds',
      key: 'b1',
      attention: 'pulse',
    });
    expect(d.get('ops/beds')).toBeUndefined();
    d.apply({ op: 'upsert', widget: 'ops/beds', key: 'b1', row: { hr: 1 } });
    d.apply({
      op: 'attend',
      widget: 'ops/beds',
      key: 'b1',
      field: 'hr',
      attention: 'pulse',
    });
    expect(d.get('ops/beds')?.attention).toEqual([
      { attention: 'pulse', key: 'b1', field: 'hr' },
    ]);
    d.apply({ op: 'remove', widget: 'ops/beds', key: 'b1' });
    expect(d.get('ops/beds')?.attention).toBeUndefined();
  });
});
