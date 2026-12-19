import process from 'node:process';
import { expect } from 'expect';
import { endWorker, resourcesLeft } from '../src/end-worker.js';
import { trackTimeoutSources } from '../src/timeout-sources.js';

describe('resourcesLeft', () => {
  it("should leave out the process's own stdio and IPC pipes", () => {
    expect(resourcesLeft(['PipeWrap', 'PipeWrap', 'TTYWrap'])).toBeUndefined();
  });

  it('should leave out a write to them still on its way: a busy host reads it late', () => {
    expect(
      resourcesLeft(['PipeWrap', 'SimpleWriteWrap', 'WriteWrap']),
    ).toBeUndefined();
    /* A socket's write in flight: the socket tells it */
    expect(resourcesLeft(['TCPWrap', 'WriteWrap'])).toBe('TCPWrap ×1');
  });

  it('should count what else keeps the process alive, by kind', () => {
    expect(resourcesLeft(['PipeWrap', 'Timeout', 'TCPWrap', 'Timeout'])).toBe(
      'Timeout ×2, TCPWrap ×1',
    );
  });
});

describe('endWorker', () => {
  const exit = process.exit;
  let exitCode: number | undefined;
  let disarm: (() => void) | undefined;
  const timers: NodeJS.Timeout[] = [];
  beforeEach(() => {
    exitCode = undefined;
    process.exit = ((code?: number) => {
      exitCode = code;
    }) as typeof process.exit;
  });
  afterEach(() => {
    process.exit = exit;
    for (const t of timers.splice(0)) clearTimeout(t);
    disarm?.();
    disarm = undefined;
  });

  it("should flush before it counts what is left: a timer waiting to send is not the app's", () => {
    /* Others the test run holds are its own: none told here */
    const before = resourcesLeft();
    const warned: string[] = [];
    let queued: NodeJS.Timeout | undefined = setTimeout(() => undefined, 250);
    void endWorker({
      warn: m => warned.push(m),
      flush: () => {
        clearTimeout(queued);
        queued = undefined;
      },
    });
    expect(exitCode).toBe(0);
    if (!before) expect(warned).toEqual([]);
  });

  it('should tell, at debug level, where each timer left open was made', () => {
    disarm = trackTimeoutSources();
    timers.push(setTimeout(() => undefined, 98_765));
    const warned: string[] = [];
    const debugged: string[] = [];
    void endWorker({
      warn: m => warned.push(m),
      debug: m => debugged.push(m),
      exitCode: 3,
    });
    expect(exitCode).toBe(3);
    expect(warned[0]).toMatch(/^The app left .*Timeout ×\d/);
    const mine = debugged.filter(m => m.includes('98765'));
    expect(mine.length).toBe(1);
    expect(mine[0]).toMatch(/^Left open: Timeout, after 98765 ms, made\n/);
    expect(mine[0]).toContain('end-worker.spec.');
  });
});
