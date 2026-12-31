import { clearTimeout } from 'node:timers';
import { noOp } from '../constants.js';
import { NetworkRequestError } from '../interfaces/network-request.interface.js';
import { ServiceStatus } from '../models/index.js';
import type { Runnable } from './runnable.js';
import { SbError } from './sb-error.js';

/*
 * Not exported from the package: one run of an element, from its `_start()`
 * until it stops or is restarted. Nothing is kept on the element but its
 * context, so that no name of a module's class is taken.
 */

/** The statuses of one that does not run, or is about not to */
export const NOT_RUNNING = new Set<ServiceStatus>([
  ServiceStatus.stopping,
  ServiceStatus.stopped,
  ServiceStatus.invalid,
]);

const contextOf = (owner: Runnable): Runnable.Context =>
  (owner as any)._context;

/** Its run now; none before its start and after its stop */
export const runOf = (owner: Runnable): ElementRun | undefined =>
  contextOf(owner).run;

export class ElementRun {
  /** Its `_start()` is not done */
  pending = true;
  /** Its `_start()` waits, or waited, for a person: nobody waits for it */
  held = false;
  onHold?: () => void;
  onRelease?: () => void;
  onEnd?: () => void;
  protected readonly _ended = new AbortController();
  /** What it waits for, as told in its status */
  protected readonly _waits = new Set<{ message: string }>();
  /** Its status before it waited */
  protected _before?: { status: ServiceStatus; message: string };
  protected _shown?: string;
  /** The run it took the place of, not done yet: it ends with this one */
  protected readonly _former?: ElementRun;

  constructor(
    readonly owner: Runnable,
    /** Aborts its `_start()` */
    readonly start: AbortController,
  ) {
    const former = runOf(owner);
    if (former?.pending) this._former = former;
  }

  /** Aborted as the run ends */
  get signal(): AbortSignal {
    return this._ended.signal;
  }

  /** Whether nothing is to be waited for any longer */
  get over(): boolean {
    return this.signal.aborted || (this.pending && this.start.signal.aborted);
  }

  /**
   * It waits for a person, however long: unhealthy, saying so, and its
   * start() waited for no longer. What it returns ends the wait: the
   * status is as before, unless the element told another meanwhile
   */
  wait(message: string): () => void {
    const wait = { message };
    if (!this._waits.size) {
      const { status, statusMessage } = contextOf(this.owner);
      this._before = { status, message: statusMessage };
    }
    this._waits.add(wait);
    this._show(message);
    if (this.pending) {
      this.held = true;
      this.onHold?.();
    }
    return () => {
      if (!this._waits.delete(wait)) return;
      const next = [...this._waits].at(-1);
      if (next) this._show(next.message);
      else {
        this._restore();
        if (this.pending) this.onRelease?.();
      }
    };
  }

  /** Its `_start()` is done, what it asked for waited for by none of it */
  completed(): void {
    if (this._waits.size && this._before!.status === ServiceStatus.starting)
      this._before = { status: ServiceStatus.started, message: '' };
  }

  end(): void {
    if (this.signal.aborted) return;
    if (this._waits.size) {
      this._waits.clear();
      this._restore();
    }
    this._ended.abort();
    if (this.pending) {
      this.onEnd?.();
      this.start.abort();
    }
    this._former?.end();
  }

  protected _show(message: string) {
    if (this._shown !== undefined && !this._isShown()) return;
    this._shown = message;
    tellStatus(this.owner, ServiceStatus.unhealthy, message);
  }

  /** Whether its status is still what the wait told */
  protected _isShown(): boolean {
    const { status, statusMessage } = contextOf(this.owner);
    return status === ServiceStatus.unhealthy && statusMessage === this._shown;
  }

  protected _restore() {
    const before = this._before!;
    if (this._isShown()) tellStatus(this.owner, before.status, before.message);
    this._shown = undefined;
  }
}

/** Sets a status, told also when its message alone changed */
function tellStatus(owner: Runnable, status: ServiceStatus, message: string) {
  const context = contextOf(owner);
  if (context.status === status && context.statusMessage === message) return;
  context.status = status;
  context.statusMessage = message;
  (owner as any).onStatusChange();
}

/** Its run ended: it stops, or is restarted */
export function endRun(owner: Runnable): void {
  const context = contextOf(owner);
  const run = context.run;
  context.run = undefined;
  run?.end();
}

/**
 * Whether an element that failed to start with this is left as it is: its
 * network refused, or asked wrong - an address in its settings, often
 */
export const isRefusal = (e: unknown): boolean => {
  const code = (e as SbError | undefined)?.code;
  return (
    code === NetworkRequestError.Refused || code === NetworkRequestError.Invalid
  );
};

/**
 * An element whose start failed for a reason of its own alone, those with
 * it running on: unhealthy, telling why, until it is restarted or stopped
 */
export function leaveUnhealthy(owner: Runnable, e: unknown): void {
  const err = e instanceof SbError ? e : new SbError(e as Error);
  err.code = err.code || 'START_FAILED';
  const context = contextOf(owner);
  context.startFailed = true;
  context.running = true;
  tellStatus(owner, ServiceStatus.unhealthy, err.message);
  (owner as any).onError(err);
}

/**
 * Runs its `_start()`. It resolves when that is done, or as it begins to
 * wait for a person: what comes after is told in its status alone.
 */
export function beginRun(
  owner: Runnable,
  start: AbortController,
  options: {
    /** Its time, that of a wait not counted; none: no limit */
    maxWaitMs?: number;
    /** Whether `starting` becomes `started` as it is done */
    completes: boolean;
    /** Whether a stop() meanwhile ends it at once: a start(), no restart */
    rejectsOnEnd: boolean;
  },
): Promise<void> {
  const context = contextOf(owner);
  const run = new ElementRun(owner, start);
  context.run = run;
  context.startFailed = false;
  return new Promise<void>((resolve, reject) => {
    let settled = false;
    let timer: NodeJS.Timeout | undefined;
    const settle = () => {
      settled = true;
      run.pending = false;
      clearTimeout(timer);
      start.signal.removeEventListener('abort', onAbort);
    };
    const fail = (e?: unknown) => {
      if (settled) return;
      settle();
      if (!run.held) return reject(e);
      /* Stopped or restarted: its end is of no one's interest */
      if (context.run !== run || NOT_RUNNING.has(context.status)) return;
      if (start.signal.aborted && !(e instanceof StartTimeout))
        owner.stop().catch(noOp);
      else leaveUnhealthy(owner, e);
    };
    const arm = () => {
      clearTimeout(timer);
      if (!options.maxWaitMs) return;
      timer = setTimeout(() => {
        const err = new StartTimeout('Start timeout', {
          code: 'START_TIMEOUT',
        });
        fail(err);
        start.abort(err);
      }, options.maxWaitMs).unref();
    };
    /* Aborted by who started it, as it waits: it is not for it to notice */
    const onAbort = () => {
      if (run.held) fail(start.signal.reason);
    };
    start.signal.addEventListener('abort', onAbort);
    run.onHold = () => {
      clearTimeout(timer);
      context.running = true;
      resolve();
    };
    run.onRelease = arm;
    run.onEnd = () => {
      if (!run.held && !options.rejectsOnEnd) return;
      start.abort();
      fail(new SbError('Stopped while starting'));
    };
    arm();
    Promise.resolve()
      .then(() => (owner as any)._start(start.signal))
      .then(() => {
        if (settled) return;
        settle();
        if (options.completes) {
          run.completed();
          if (context.status === ServiceStatus.starting)
            (owner as any).setStatus(ServiceStatus.started);
        }
        context.running = !NOT_RUNNING.has(context.status);
        resolve();
      })
      .catch(fail);
  });
}

class StartTimeout extends SbError {}
