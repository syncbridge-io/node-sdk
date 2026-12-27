import type { ILogger } from '../interfaces/logger.interface.js';
import {
  type NetworkRequest,
  type NetworkRequester,
  NetworkRequestError,
  type NetworkTarget,
} from '../interfaces/network-request.interface.js';
import { localizedTextProblems } from '../registry/localized-text.js';
import { type ElementRun } from './element-run.js';
import { SbError, type SbErrorOptions } from './sb-error.js';

/** What an element asks for its network with: given by AppFactory on every update */
export const NETWORK_CONTEXT = Symbol.for('NETWORK_CONTEXT');

export interface NetworkContext {
  /** The element's path, as in `components`; '' the app's own */
  path: string;
  request?: NetworkRequester;
}

/** Targets told in a status at most: the rest as a count */
const TOLD_TARGETS = 3;

/** Asks the host for what an element needs, and waits as its run for it */
export async function requestNetwork(
  context: NetworkContext | undefined,
  run: ElementRun | undefined,
  logger: ILogger | undefined,
  request: NetworkRequest,
): Promise<void> {
  const targets = networkTargets(request);
  const ask = context?.request;
  if (!ask || !targets.length) return;
  if (!run)
    throw invalid('ask in _start(), or as the element runs, not before it');
  if (run.over) throw ended();
  const { path } = context;
  const { reason } = request;
  const controller = new AbortController();
  let release: (() => void) | undefined;
  let settled = false;
  let onEnd!: () => void;
  const waitingEnded = new Promise<never>((_, reject) => {
    onEnd = () => {
      controller.abort();
      reject(ended());
    };
    run.signal.addEventListener('abort', onEnd, { once: true });
  });
  const onWaiting = (waiting: NetworkTarget[]) => {
    if (settled || run.over) return;
    const former = release;
    release = run.wait(
      `Waiting for permission: ${toldTargets(waiting?.length ? waiting : targets)}`,
    );
    former?.();
  };
  try {
    await Promise.race([
      /* Its own function: one that throws at once is caught as well */
      (async () =>
        ask(
          { path, targets, ...(reason !== undefined ? { reason } : {}) },
          { signal: controller.signal, onWaiting },
        ))(),
      waitingEnded,
    ]);
  } catch (e: any) {
    if (run.over) throw ended();
    if (e?.code === NetworkRequestError.Refused) {
      const refused: NetworkTarget[] = e.targets?.length ? e.targets : targets;
      throw new SbError(`Network permission refused: ${toldTargets(refused)}`, {
        code: NetworkRequestError.Refused,
        targets: refused,
      } as SbErrorOptions);
    }
    if (e?.code === NetworkRequestError.Invalid) throw invalid(e.message);
    /* Could not be asked: what is not allowed is refused as it is used */
    logger?.warn(
      `The network permission could not be asked for (${toldTargets(targets)}): ${e?.message ?? e}`,
    );
  } finally {
    settled = true;
    run.signal.removeEventListener('abort', onEnd);
    release?.();
  }
}

/** What is asked for as SyncBridge's rules speak of it, each once */
function networkTargets(request: NetworkRequest): NetworkTarget[] {
  if (!request || typeof request !== 'object')
    throw invalid('give what it connects to, or listens on');
  const problem = localizedTextProblems(request.reason, 'the reason')[0];
  if (problem) throw invalid(problem);
  const targets = new Map<string, NetworkTarget>();
  const add = (
    direction: NetworkTarget['direction'],
    address: string,
    given: NetworkRequest.Listen,
  ) => {
    const { protocol = 'tcp' } = given;
    if (protocol !== 'tcp' && protocol !== 'udp')
      throw invalid(`protocol is tcp or udp, not "${protocol}"`);
    const port = portText(given.port);
    targets.set([direction, protocol, address, port].join('|'), {
      direction,
      protocol,
      address,
      port,
    });
  };
  for (const given of listOf(request.connect)) {
    let host = typeof given?.host === 'string' ? given.host.trim() : '';
    /* A zone (fe80::1%eth0) is this server's own: no rule knows it */
    if (host.includes(':')) host = host.split('%')[0];
    if (!host) throw invalid('the host it connects to is not given');
    add('out', host, given);
  }
  for (const given of listOf(request.listen)) {
    /* Any free port: which one is not known until it listens */
    if (Number(given?.port) === 0 && String(given.port).trim()) continue;
    add('in', 'any', given ?? {});
  }
  return [...targets.values()];
}

const listOf = <V>(value: V | readonly V[] | undefined): readonly V[] =>
  value == null ? [] : Array.isArray(value) ? value : [value as V];

function portText(given: unknown): string {
  const text = String(given ?? '').replace(/\s/g, '');
  const parts = /^(\d{1,5})(?:-(\d{1,5}))?$/.exec(text);
  const from = Number(parts?.[1]);
  const to = Number(parts?.[2] ?? from);
  if (!parts || from < 1 || to > 65535 || from > to)
    throw invalid(
      `port is 1 to 65535, or a range like 5000-5010, not "${given ?? ''}"`,
    );
  return from === to ? `${from}` : `${from}-${to}`;
}

/** `connect to 10.20.4.11 tcp 1433, listen on tcp 2575, and 4 more` */
function toldTargets(targets: NetworkTarget[]): string {
  const told = targets
    .slice(0, TOLD_TARGETS)
    .map(t =>
      t.direction === 'out'
        ? `connect to ${t.address} ${t.protocol} ${t.port}`
        : `listen on ${t.protocol} ${t.port}`,
    );
  const more = targets.length - told.length;
  return told.join(', ') + (more > 0 ? `, and ${more} more` : '');
}

const invalid = (message: string) =>
  new SbError(`Network request: ${message}`, {
    code: NetworkRequestError.Invalid,
  });

const ended = () =>
  new SbError('It stopped, or was restarted, while it waited for permission', {
    code: NetworkRequestError.Ended,
  });
