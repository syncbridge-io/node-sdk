import type { LocalizedText } from '../registry/localized-text.js';

/** What an element asks for: where it connects to, the ports it listens on */
export interface NetworkRequest {
  /** Where it connects to: one, or several asked for at once */
  connect?: NetworkRequest.Connect | readonly NetworkRequest.Connect[];
  /** The ports of its own it listens on */
  listen?: NetworkRequest.Listen | readonly NetworkRequest.Listen[];
  /** What it is for, told to the admin who answers: "The laboratory database" */
  reason?: LocalizedText;
}

export namespace NetworkRequest {
  /** A port, or a range of them: `'5000-5010'` */
  export type Port = number | string;

  export interface Connect {
    /** The server's address or name */
    host: string;
    port: Port;
    /** Default `tcp` */
    protocol?: 'tcp' | 'udp';
  }

  export interface Listen {
    /** 0, any free port, is not asked for */
    port: Port;
    /** Default `tcp` */
    protocol?: 'tcp' | 'udp';
  }
}

/** One thing asked for, as SyncBridge's network rules speak of it */
export interface NetworkTarget {
  /** `in`: it listens; `out`: it connects */
  direction: 'in' | 'out';
  protocol: 'tcp' | 'udp';
  /** The other side: an address or a server's name; `any` for one listened on */
  address: string;
  /** A port, or a range (`5000-5010`): its own (in), the other side's (out) */
  port: string;
}

/**
 * Asks an admin for what no network rule of the worker covers yet: the
 * host's part of an element's `requestNetwork`. It resolves once all of it
 * is allowed and may be used, and rejects with an error of the code
 * `NetworkRequestError.Refused`, those refused as its `targets`, or
 * `NetworkRequestError.Invalid`, its message telling what is wrong. Any other
 * error is logged, and the element goes on: what is not allowed is refused
 * as it is used.
 */
export type NetworkRequester = (
  request: {
    /** The element's path, as in `components`; '' the app's own */
    path: string;
    targets: NetworkTarget[];
    reason?: LocalizedText;
  },
  options: {
    /** Aborted when it waits no more: it stops, or asks anew */
    signal: AbortSignal;
    /** To call when an admin has to answer, with those not allowed yet */
    onWaiting: (targets: NetworkTarget[]) => void;
  },
) => Promise<void>;

/** Why `requestNetwork` failed: its SbError's code */
export enum NetworkRequestError {
  /** An admin refused it: those refused are the error's `targets` */
  Refused = 'NETWORK_REFUSED',
  /** Asked wrong: no host, no such address or port, or before its start */
  Invalid = 'NETWORK_REQUEST_INVALID',
  /** It stopped, or was restarted, while it waited: leave it uncaught */
  Ended = 'NETWORK_REQUEST_ENDED',
}
