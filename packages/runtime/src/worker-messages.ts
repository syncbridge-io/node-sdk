import type { Profile, ProfileMigrationStep } from '@syncbridge/common';

/** What a worker started with `startWorker` reports to its host */
export type WorkerMessage =
  | { type: 'ready' }
  | { type: 'log'; level: string; source?: string; message: string }
  | { type: 'status'; status: string; message: string }
  | { type: 'component-status'; path: string; status: string; message: string }
  /** An element's glance and activity as last set; its path "" for the app */
  | {
      type: 'lines';
      path: string;
      glance?: { text: string; tone?: string };
      activity?: { text: string; tone?: string };
    }
  | { type: 'invalid'; issues: { message: string; location?: string }[] }
  /** Created without being started (`createOnly`), with its components' paths */
  | { type: 'created'; components: string[] }
  /** Its classes' own migrateProfile run (`migrate`): the profile they left */
  | { type: 'migrated'; profile: Profile }
  /** Its plan's classes loaded alone (`loadOnly`): their URIs */
  | { type: 'loaded'; classes: string[] }
  | { type: 'failed'; message: string }
  | { type: 'stopped' }
  /** The last message: everything sent before it was delivered */
  | { type: 'ended' };

/** What the host of a worker started with `startWorker` sends it */
export type HostMessage =
  | { type: 'start'; profile: Profile }
  /** Only create the app, without starting it */
  | { type: 'create'; profile: Profile }
  /** Only load the plan's classes */
  | { type: 'load' }
  /** Only run the classes' own migrateProfile on the profile */
  | { type: 'migrate'; profile: Profile; steps?: ProfileMigrationStep[] }
  | { type: 'stop' }
  /**
   * How short of memory the worker is, when it changes: told to the app
   * while it runs, dropped otherwise. A worker older than it ignores it
   */
  | ({ type: 'memory' } & MemoryPressure);

/**
 * How short of memory a worker is, as its app is told: the shape of
 * `AppBase.MemoryPressure` of the common package 2.37, kept here so that
 * these types hold with an older common too
 */
export interface MemoryPressure {
  level: 'normal' | 'warning' | 'high' | 'critical';
  /** Its memory in use, in bytes */
  used: number;
  /** The limit the level is about, in bytes: none for `normal` */
  limit?: number;
}
