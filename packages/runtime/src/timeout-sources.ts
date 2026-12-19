import { createHook } from 'node:async_hooks';

/** A timer kept since it was made, with where it was made */
interface Kept {
  timer: NodeJS.Timeout;
  stack: string;
}

/** How many frames a timer's creation stack keeps, internal ones aside */
const FRAMES = 12;

let kept: Map<number, Kept> | undefined;
let hook: ReturnType<typeof createHook> | undefined;
let sink: ((message: string) => void) | undefined;

export interface TrackTimeoutSourcesOptions {
  /**
   * Where `endWorker` tells them when it is given no `debug` sink of its
   * own: the worker's logger at debug level
   */
  debug?: (message: string) => void;
}

/**
 * Notes where each timer is made from now on, so that `endWorker` can tell
 * which ones keep a stopped worker alive: a timer's delay, whether it
 * repeats, and the stack that made it. Each timer made costs a stack
 * trace: arm it for debugging, as the worker starts - a timer made before
 * is not known. Calling it again does nothing.
 *
 * @returns Disarms it, and forgets what was noted
 */
export function trackTimeoutSources(
  options?: TrackTimeoutSourcesOptions,
): () => void {
  if (options?.debug) sink = options.debug;
  if (!hook) {
    const timers = (kept = new Map());
    hook = createHook({
      init(asyncId, type, _triggerId, resource) {
        if (type !== 'Timeout') return;
        timers.set(asyncId, {
          timer: resource as NodeJS.Timeout,
          stack: creationStack(),
        });
      },
      destroy(asyncId) {
        timers.delete(asyncId);
      },
    });
    hook.enable();
  }
  return () => {
    hook?.disable();
    hook = undefined;
    kept = undefined;
    sink = undefined;
  };
}

/**
 * The timers that keep this process alive, as `trackTimeoutSources` noted
 * them, one per line with the stack that made it; none, when it is not
 * armed or nothing it noted does
 */
export function timeoutSources(): string[] | undefined {
  if (!kept) return;
  const out: string[] = [];
  for (const { timer, stack } of kept.values()) {
    if (!timer.hasRef()) continue;
    const t = timer as NodeJS.Timeout & {
      _idleTimeout?: number;
      _repeat?: number | null;
      _destroyed?: boolean;
    };
    if (t._destroyed) continue;
    const what = t._repeat
      ? `Timeout, every ${t._repeat} ms`
      : `Timeout, after ${t._idleTimeout} ms`;
    out.push(`${what}, made\n${stack}`);
  }
  return out.length ? out : undefined;
}

/**
 * Tells each timer that keeps this process alive, as `timeoutSources`
 * gives them, to `debug` - or to the sink it was armed with
 */
export function reportTimeoutSources(debug?: (message: string) => void) {
  const to = debug || sink;
  const sources = to && timeoutSources();
  if (sources) for (const source of sources) to(`Left open: ${source}`);
}

/** The stack that is making a timer, its timer and hook frames left out */
function creationStack(): string {
  const limit = Error.stackTraceLimit;
  Error.stackTraceLimit = FRAMES + 10;
  const raw = new Error().stack || '';
  Error.stackTraceLimit = limit;
  return raw
    .split('\n')
    .slice(1)
    .filter(
      line =>
        !line.includes('node:internal/') &&
        !line.includes('node:async_hooks') &&
        !line.includes('node:timers') &&
        !/[/\\]src[/\\]timeout-sources\.[jt]s:/.test(line),
    )
    .slice(0, FRAMES)
    .join('\n');
}
