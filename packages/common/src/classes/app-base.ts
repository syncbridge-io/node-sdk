import type { PacketCapture } from '../interfaces/packet-capture.interface.js';
import { BaseElement } from './base-element.js';

export abstract class AppBase<
  TEvents extends AppBase.Events = AppBase.Events,
> extends BaseElement<TEvents> {
  dataDirectory?: string;
  /**
   * Opens a network interface's capture, as SyncBridge gives it: none
   * where it cannot (a test, an older SyncBridge)
   */
  packetCapture?: PacketCapture;
  protected _memoryPressure: AppBase.MemoryPressure['level'] = 'normal';

  constructor(init: AppBase.InitArgs) {
    super(init);
    this.dataDirectory = init.dataDirectory;
  }

  /**
   * How short of memory its worker is, as last told: `normal` until told
   * otherwise. See `onMemoryPressure`
   */
  get memoryPressure(): AppBase.MemoryPressure['level'] {
    return this._memoryPressure;
  }

  /**
   * Tells the app how short of memory its worker is. SyncBridge calls it
   * when the level changes; a test may call it too. It sets
   * `memoryPressure`, calls `onMemoryPressure`, then emits
   * `memory-pressure`. An error of `onMemoryPressure` is logged: it never
   * fails the call, nor stops the app.
   */
  async tellMemoryPressure(pressure: AppBase.MemoryPressure): Promise<void> {
    const told: AppBase.MemoryPressure = {
      level: pressure.level,
      used: pressure.used,
    };
    if (pressure.limit != null) told.limit = pressure.limit;
    this._memoryPressure = told.level;
    try {
      await this.onMemoryPressure(told);
    } catch (e) {
      if (this.logger) this.logger.error(e);
      else this.emitSafe('error', e);
    }
    this.emitSafe('memory-pressure', told);
  }

  /**
   * Called when its worker's memory pressure changes, before the
   * `memory-pressure` event. Override it to use less: drop caches, take in
   * less work, tell components through their own methods - they are not
   * told themselves. Nothing by default.
   */
  protected onMemoryPressure(
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    pressure: AppBase.MemoryPressure,
  ): void | Promise<void> {
    // nothing by default
  }
}

const APP_BASE_TOKEN = Symbol.for(AppBase.name);
AppBase.prototype[APP_BASE_TOKEN] = true;

/**
 */
export namespace AppBase {
  export interface Events extends BaseElement.Events {
    /** Its worker's memory pressure changed; see `onMemoryPressure` */
    'memory-pressure': [pressure: MemoryPressure];
  }

  export interface InitArgs extends BaseElement.InitArgs {
    dataDirectory?: string;
  }

  /** How short of memory a worker is, as SyncBridge tells its app */
  export interface MemoryPressure {
    /**
     * - `warning`: over its memory warning; nothing else is done.
     * - `high`: held at its memory ceiling: slowed down, its memory taken back.
     * - `critical`: at 90% of its hard memory limit: about to be ended.
     * - `normal`: over - none of them any longer.
     */
    level: 'normal' | 'warning' | 'high' | 'critical';
    /** Its memory in use, in bytes */
    used: number;
    /** The limit the level is about, in bytes: none for `normal` */
    limit?: number;
  }
}
