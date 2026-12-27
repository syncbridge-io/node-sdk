import {
  type LocalizedText,
  type NetworkRequester,
  type NetworkTarget,
  SbError,
  type SbErrorOptions,
} from '@syncbridge/common';

/** What an element asked for with `requestNetwork` */
export interface TestNetworkRequest {
  /** The element's path: `analyzer`, `a/b` for a nested one, '' the app's own */
  path: string;
  targets: NetworkTarget[];
  reason?: LocalizedText;
}

interface Waiting {
  request: TestNetworkRequest;
  /** Looks at the answers given again */
  look: () => void;
}

const idOf = (t: NetworkTarget) =>
  [t.direction, t.protocol, t.address, t.port].join('|');

/**
 * The admin of a test: what the apps ask for with `requestNetwork` waits
 * until the test allows or refuses it. An answer holds for what is asked
 * later too, as SyncBridge's rules do.
 */
export class TestNetworkRequests {
  /** Everything asked for, in order, allowed or not */
  readonly requests: TestNetworkRequest[] = [];
  protected readonly _answers = new Map<string, boolean>();
  protected readonly _waiting = new Set<Waiting>();

  /** What waits for an answer now */
  get waiting(): TestNetworkRequest[] {
    return [...this._waiting].map(w => w.request);
  }

  /** Allows what waits: all, or what the element of this path asked for */
  allow(path?: string): void {
    this._answer(true, path);
  }

  /** Refuses what waits: all, or what the element of this path asked for */
  refuse(path?: string): void {
    this._answer(false, path);
  }

  protected _answer(allow: boolean, path?: string) {
    const answered = [...this._waiting].filter(
      w => path === undefined || w.request.path === path,
    );
    if (!answered.length)
      throw new Error(
        path === undefined
          ? 'No network request waits for an answer'
          : `"${path}" waits for no network permission`,
      );
    for (const { request } of answered)
      for (const target of request.targets)
        if (!this._answers.has(idOf(target)))
          this._answers.set(idOf(target), allow);
    for (const w of [...this._waiting]) w.look();
  }

  /** @internal The host's part, as AppFactory takes it */
  readonly _request: NetworkRequester = (request, { signal, onWaiting }) => {
    this.requests.push(request);
    return new Promise<void>((resolve, reject) => {
      const end = () => {
        this._waiting.delete(waiting);
        signal.removeEventListener('abort', end);
      };
      const look = () => {
        const answerOf = (t: NetworkTarget) => this._answers.get(idOf(t));
        const refused = request.targets.filter(t => answerOf(t) === false);
        const open = request.targets.filter(t => answerOf(t) === undefined);
        if (refused.length) {
          end();
          reject(
            new SbError('Refused by the test', {
              code: 'NETWORK_REFUSED',
              targets: refused,
            } as SbErrorOptions),
          );
        } else if (!open.length) {
          end();
          resolve();
        } else {
          this._waiting.add(waiting);
          onWaiting(open);
        }
      };
      const waiting: Waiting = { request, look };
      signal.addEventListener('abort', end);
      look();
    });
  };
}
