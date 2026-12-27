# @syncbridge/runtime

How SyncBridge installs extension packages and runs apps in workers,
as a library. The SyncBridge engine uses it, and so does `spm verify`
(`@syncbridge/syncbuild`), so a package verified before release is
installed and run by the same code as in production.

[![NPM Version][npm-image]][npm-url]
[![NPM Downloads][downloads-image]][downloads-url]
[![CI Tests][ci-test-image]][ci-test-url]
[![Test Coverage][coveralls-image]][coveralls-url]

```sh
npm i @syncbridge/runtime
```

## Installing a package

`installPackage(zipFile, options)` runs the install steps in order:
extract the archive, read its `syncbridge-manifest.json`, check that the
registry packages it depends on are installed - SyncBridge's modules
(`@syncbridge/builtins`, ...) among them, declared in its manifest or, as
they once were, as peers - and the host provides its other peers (the
SDK), move it into place and install its npm dependencies with pnpm.
A package carries no lockfile: its ranges are resolved when it is
installed, peers of its dependencies included, and the `pnpm-lock.yaml`
pnpm writes in its directory records what it runs on. Each step is also exported on its own
(`extractPackage`, `readPackage`, `verifyDependencies`, `placePackage`,
`installDependencies`).

## Running an app

```ts
import { computeWorkerPlan, startWorker } from '@syncbridge/runtime';

const plan = computeWorkerPlan({ app, metadata, versionsOf, isInstalled, hostURL });
const worker = await startWorker({ plan, profile, dataDirectory });
await worker.waitForStatus(['started']);
await worker.stop();
```

- `computeWorkerPlan` picks one version of every registry package the
  app needs, or throws listing what cannot be satisfied.
- `startWorker` writes the plan, forks a worker that preloads the plan's
  resolve hooks (`LOADER_URL`), registers the planned packages and creates
  the app from the profile. The worker reports its status, the
  status of its components and its logs. With `createOnly` it loads every
  class of the planned packages and creates the app without
  initializing or starting it, reaching status `created` (`spm verify`).

Inside the worker, `AppWorker` runs the app: it creates it
from a profile, updates it when the profile changes (the class cannot
change), starts and stops it, and emits `status-change`,
`component-status-change` and `lines-change`. An entry of a hot-plug slot
put in or taken away as the app runs is told with `component-added` and
`component-removed`, by its path; `component-removed` comes before the
entry's last status, `stopped`. The SyncBridge engine's worker and `startWorker`'s
both run it, each adding only its own messaging and logging.

`AppWorker.tellMemoryPressure` hands the app how short of memory its
worker is (see `onMemoryPressure` in `@syncbridge/common`), from `start()`
until `stop()`; before and after it, it is dropped, and so it is for an app
built on `@syncbridge/common` older than 2.37. A worker of `startWorker`
takes it as the message `{ type: 'memory', level, used, limit }`, which
`WorkerProcess.tellMemoryPressure` sends; an older worker ignores it.

Once the app has stopped, `endWorker` ends the process - both workers use
it. Whatever the app left open (a timer, a socket, a library's pool) would
only keep a stopped process alive, so the worker does not wait for it: it
logs a warning naming what was left (`resourcesLeft`), for the module's
developer to close in `_stop()`, and exits once its messages are delivered.
What is still queued for the host is flushed before that count, so a timer
waiting to send log records is not reported as the app's.

Given `dashboardActions: true`, `AppWorker` sends each row of a widget with
actions (`Widget.Cards`' `actions`) with those the row has, and an `actions`
operation when only they change. `AppWorker.runDashboardAction` runs one on
a row, `ask` carrying what its handler asks of the user as plain data; it
fails with an `SbError` of a `DashboardActionError` code, and only runs from
`start()` until `stop()`. A host that does not give the option is sent
neither.

Given `changeConfig`, `AppWorker` lets the app and its components change
their own lists marked `managed` (`addConfigRow` and `updateConfigRow` in
`@syncbridge/common`). It is handed `{ op: 'add', path, name, row }` or
`{ op: 'update', path, name, key, values }` - the element's path as in the
profile's `components`, `''` for the app; the list, dotted in a group; the
values checked, as a profile holds them, null for a field to empty - and
answers `{ added }` or `{ found, updated }`, or an error whose `code` is a
`ConfigChangeError`. It must answer once the change is saved, and not wait
for `updateProfile`: the module may be waiting for the answer as it takes in
an update. Without the option, both are refused with
`CONFIG_CHANGE_NOT_SUPPORTED`.

Given `requestNetwork`, `AppWorker` lets the app and its components ask for
the network they need (`requestNetwork` in `@syncbridge/common`). It is handed
`{ path, targets, reason }`, each target
`{ direction, protocol, address, port }`, and `{ signal, onWaiting }`:

- It calls `onWaiting` with those not allowed yet when an admin has to answer:
  the element is then `unhealthy`, and its start is not waited for. It may
  call it again as some are allowed.
- It resolves once all is allowed and may be used, as the element connects at
  once, and rejects with the code `NETWORK_REFUSED` and the refused `targets`,
  or with `NETWORK_REQUEST_INVALID` and a message for a target it cannot take.
- `signal` aborts when the element waits no more: it stopped, or asks anew.
- Any other error is logged, and the element goes on.
- Until `onWaiting` is called, the element's start has its usual time, and its
  app stops when that is over. A host that cannot answer soon calls it too.
- It must not wait for `updateProfile`: an element restarted by an update may
  be waiting for the answer.

Without the option, theirs resolves at once. An app built on
`@syncbridge/common` older than 2.47 asks for nothing.

To tell which timer was left open, `AppWorker` arms `trackTimeoutSources()`
when it is given its first profile with a logger at `debug` or `trace`:
`endWorker` then logs, at debug level, each ref'd timer's delay, whether it
repeats, and the stack that made it. Every timer made from then on costs a
stack trace, so it is armed only at those levels; a level raised later finds
no stacks. A host can also arm it itself, and give `endWorker` a `debug` sink
of its own.

Requires Node.js 22.15 or later (`module.registerHooks`).

## License

MIT

[npm-image]: https://img.shields.io/npm/v/@syncbridge/runtime.svg
[npm-url]: https://npmjs.org/package/@syncbridge/runtime
[downloads-image]: https://img.shields.io/npm/dm/@syncbridge/runtime.svg
[downloads-url]: https://npmjs.org/package/@syncbridge/runtime
[ci-test-image]: https://github.com/syncbridge-io/node-sdk/actions/workflows/test.yml/badge.svg
[ci-test-url]: https://github.com/syncbridge-io/node-sdk/actions/workflows/test.yml
[coveralls-image]: https://img.shields.io/coveralls/syncbridge-io/node-sdk/main.svg
[coveralls-url]: https://coveralls.io/r/syncbridge-io/node-sdk
