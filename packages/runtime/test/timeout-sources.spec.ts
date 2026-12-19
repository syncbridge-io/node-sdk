import { expect } from 'expect';
import { timeoutSources, trackTimeoutSources } from '../src/timeout-sources.js';

describe('timeoutSources', () => {
  let disarm: (() => void) | undefined;
  const timers: NodeJS.Timeout[] = [];
  afterEach(() => {
    for (const t of timers.splice(0)) clearTimeout(t);
    disarm?.();
    disarm = undefined;
  });

  it('should tell nothing when not armed', () => {
    timers.push(setTimeout(() => undefined, 60_000));
    expect(timeoutSources()).toBeUndefined();
  });

  it("should tell a ref'd timer with its delay and the stack that made it, not an unref'd one", () => {
    disarm = trackTimeoutSources();
    timers.push(setTimeout(() => undefined, 54_321));
    timers.push(setTimeout(() => undefined, 12_345).unref());
    timers.push(setInterval(() => undefined, 43_210));
    const sources = timeoutSources() || [];
    expect(sources.length).toBe(2);
    expect(sources[0]).toMatch(/^Timeout, after 54321 ms, made\n/);
    expect(sources[0]).toContain('timeout-sources.spec.');
    expect(sources[1]).toMatch(/^Timeout, every 43210 ms, made\n/);
    expect(sources.join('\n')).not.toContain('12345');
  });

  it("should forget a timer cleared, and one unref'd after it was made", () => {
    disarm = trackTimeoutSources();
    const later = setTimeout(() => undefined, 60_000);
    timers.push(later);
    clearTimeout(setTimeout(() => undefined, 60_000));
    later.unref();
    expect(timeoutSources()).toBeUndefined();
  });
});
