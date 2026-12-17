import { expect } from 'expect';
import { AppBase } from '../../src/index.js';

describe('AppBase memory pressure', () => {
  class Plain extends AppBase {}
  class Failing extends AppBase {
    protected onMemoryPressure() {
      throw new Error('no cache to drop');
    }
  }

  it('should be normal until told, then as told, a copy of what was given', async () => {
    const app = new Plain({ name: 'app', values: {} });
    expect(app.memoryPressure).toBe('normal');
    const events: AppBase.MemoryPressure[] = [];
    app.on('memory-pressure', p => events.push(p));
    const given: any = { level: 'warning', used: 5, limit: 4, extra: 1 };
    await app.tellMemoryPressure(given);
    expect(app.memoryPressure).toBe('warning');
    expect(events).toEqual([{ level: 'warning', used: 5, limit: 4 }]);
    expect(events[0]).not.toBe(given);
  });

  it('should tell an error of onMemoryPressure as its error without a logger', async () => {
    const app = new Failing({ name: 'app', values: {} });
    const errors: Error[] = [];
    app.on('error', e => errors.push(e));
    let told = 0;
    app.on('memory-pressure', () => told++);
    await app.tellMemoryPressure({ level: 'high', used: 1, limit: 1 });
    expect(errors.map(e => e.message)).toEqual(['no cache to drop']);
    expect(told).toBe(1);
    expect(app.memoryPressure).toBe('high');
  });
});
