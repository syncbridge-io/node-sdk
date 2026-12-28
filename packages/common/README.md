# @syncbridge/common

What a SyncBridge module is written against. A module is an npm package
of **components** - clients, servers, connections - and **apps**, which
SyncBridge runs as workers, each a Node.js process of its own, made of
components. This package gives you the decorators that describe them, the
base classes they extend, and their lifecycle.

[![NPM Version][npm-image]][npm-url]
[![NPM Downloads][downloads-image]][downloads-url]
[![CI Tests][ci-test-image]][ci-test-url]
[![Test Coverage][coveralls-image]][coveralls-url]

```sh
npm i -D @syncbridge/common
```

SyncBridge provides `@syncbridge/common` to every module it runs, so a
module declares it in `peerDependencies`, never in `dependencies`:

```json
"peerDependencies": { "@syncbridge/common": "^2.0.0" }
```

Its range starts at the newest version the module needs: where this README
says "needs `@syncbridge/common` 2.45.0" of something you use, declare
`^2.45.0`. A SyncBridge that provides an older one then does not run that
version of the module, and tells that it needs a newer SyncBridge. With a
range that is too wide it runs it, and what it does not know - a
variable's type, say - fails there.

Start a module with `npx @syncbridge/syncbuild init @vendor/name`
([`@syncbridge/syncbuild`](https://www.npmjs.com/package/@syncbridge/syncbuild)),
and test it with
[`@syncbridge/testing`](https://www.npmjs.com/package/@syncbridge/testing).

## A component

A component is a class that extends `ComponentBase`, decorated with
`@Component`. Its settings - shown in SyncBridge's UI and kept in the
worker's profile - are a variables class, given with `UseVariables`:

```ts
import {
  Component,
  ComponentBase,
  DefineVariable,
  VariableType,
} from '@syncbridge/common';

export class WeatherClientVariables {
  @DefineVariable({ label: 'API address', required: true })
  declare url: string;

  @DefineVariable({ label: 'API key', type: VariableType.Secret })
  declare apiKey?: string;

  @DefineVariable({ label: 'Interval (s)', default: 60, minValue: 5 })
  declare interval: number;
}

@Component({
  displayName: 'Weather client',
  description: 'Reads the weather from a web service',
  tags: ['weather', 'http'],
})
export class WeatherClientComponent extends ComponentBase {
  @Component.UseVariables()
  declare values: WeatherClientVariables;

  protected async _start(abortSignal?: AbortSignal): Promise<void> {
    await super._start(abortSignal);
    this.logger?.info(`Reading ${this.values.url}`);
  }

  protected async _stop(): Promise<void> {
    /* Close what _start opened */
    await super._stop();
  }
}
```

An element's URI is `<package>:<className>`. A component's class name is
its class's without `Component` (`@acme/weather:WeatherClient`); an app's
is its class's (`@acme/weather:WeatherStationApp`). Give `className` to
choose another.

## An app

An app extends `AppBase`, decorated with `@App`. It names the components it
uses with `UseComponent`, by URI. SyncBridge creates them with the values the
worker's profile gives, and starts them before the app:

```ts
import { App, AppBase, DefineVariable } from '@syncbridge/common';
import type { WeatherClientComponent } from './weather-client.component.js';

export class WeatherStationVariables {
  @DefineVariable({ label: 'Station name', default: 'Station 1' })
  declare name: string;
}

@App({ displayName: 'Weather station' })
export class WeatherStationApp extends AppBase {
  @App.UseVariables()
  declare values: WeatherStationVariables;

  @App.UseComponent({
    uri: '@acme/weather:WeatherClient',
    required: true,
  })
  declare readonly weather: WeatherClientComponent;

  protected async _start(abortSignal?: AbortSignal): Promise<void> {
    await super._start(abortSignal);
    this.logger?.info(`${this.values.name} started`);
  }
}
```

A slot may name itself with `label`, a short name, and tell what it is for
with `description`: each text, or text by language - `label: { en:
'Mirror stream', tr: 'Ayna akışı' }`. The worker's component map names
the slot by its label, else by its property name in words. A slot
redeclared in a subclass keeps the base's label and description when it
gives none. `locales/` may tell them too (`"components": { "mirror": {
"label": "Ayna akışı" } }`).

A component may use components too, with `Component.UseComponent`. A URI
can name another module's component, for example
`@syncbridge/net:TcpClient`. Declare that module as a peer as well.

A slot may take one of several kinds that share no interface - a device
reached as a client or as a server - with `oneOf`, each a class or its
URI. Required, one of them must be chosen, and only one can be:

```ts
@App.UseComponent({ oneOf: [HL7Client, HL7Server], required: true })
declare readonly hl7: HL7Client | HL7Server;
```

The app tells which it was given (`this.hl7 instanceof HL7Server`). Where
the kinds do share what the app uses, an abstract base they both extend
serves better: one slot typed by it, no branching.

A slot may take several components of one kind, as many as a worker is
set up with - an HL7 client for each bed - with `multiple: true`. Give it
`uri` or `oneOf`, since its property is a record and its type tells
nothing. Each component is an entry. Its user adds a device and may name
it (`label`: "Bed 3"); the entry's key is made as it is added, short and
random, and never shown. A profile keeps the entry as `<slot>[<key>]`, and
the property holds the entries by key, an empty record when there are
none. Each one's `label` is the name its user gave it, and `identity` an id
its user gives it to match it by - a device's own id, one entry's alone in
the slot. The user may change both; the key never changes. Read `identity`
when matching, not once at start. Required, the slot takes one entry at
least.

```ts
@App.UseComponent({ uri: HL7Client.uri, multiple: true, required: true })
declare readonly beds: Record<string, HL7Client>;

// profile: { components: { 'beds[k3f9a2xq]': { uri, label: 'Bed 3', identity: 'BED-03', values }, ... } }
const client = Object.values(this.beds).find(c => c.identity === msg.bedId);
```

Each entry is a component of its own: its path (`beds[bed1]`), its logs
and its dashboards. A dashboard's `include` that names the slot takes
every entry. An entry added, removed, disabled or enabled while the worker
runs is applied when the worker restarts, unless the slot is `hotPlug`
(below). `ProfileEditor.addEntry('components/beds', uri,
{ label })` adds one, its key made (`newSlotEntryKey`); `slotEntryKey` and
`parseSlotKey` write and read such keys. A key is letters, digits, `_` and
`-`. A module using `multiple` needs `@syncbridge/common`
2.34.0 or later. Turning a slot into a multiple one, or back, is a
breaking change: move the profiles in `migrateProfile`, with
`ProfileEditor.move('components/hl7', 'components/beds[bed1]')` - a key
of your own is fine there.

With `hotPlug: true`, a multiple slot's entries change while the worker
runs, the others left running. An entry added, or enabled, is initialized,
put in the record and started; one removed, or disabled, is taken out of
the record and stopped. Disabling an entry keeps its settings in the
profile. An entry whose class or a setting that is not `hotPlug` changes
is stopped and put in anew, by itself; its `label`, its `identity` and its
`hotPlug` settings change in place. The app is told: `component-added`
once the entry is initialized and before it starts, to listen to it
first; `component-removed` once it is out of the record and before it
stops. Both come from any depth below, so check `component.parent`. A
module that keeps an entry elsewhere, or listens to one, needs them; one
that reads the record each time does not. A hot-plug slot needs
`@syncbridge/common` 2.34.0 or later.

```ts
@App.UseComponent({ uri: HL7Client.uri, multiple: true, hotPlug: true })
declare readonly beds: Record<string, HL7Client>;

protected async _init() {
  await super._init();
  this.on('component-added', c => c.parent === this && this.listen(c));
  this.on('component-removed', c => c.parent === this && this.forget(c));
}
```

A slot may give the class put in it other defaults for its settings:
`variables` for every class, `variablesOf` for one class of its `oneOf`
alone, by the class's name. A setting the chosen class does not define
is passed over.

```ts
@App.UseComponent({
  oneOf: [UdpListener, PacketCapture],
  required: true,
  variables: { port: { default: 24000 } },
  variablesOf: { PacketCapture: { filter: { default: 'udp port 24000' } } },
})
declare readonly mirror: UdpListener | PacketCapture;
```

## Variables

`@DefineVariable` describes a setting. Its type is read from the
property's TypeScript type when not given. Some options:

| Option | Meaning |
| --- | --- |
| `label`, `description` | How it is shown: text, or text by language - `{ en: 'Port', tr: 'Bağlantı noktası' }` - shown in the reader's language in the server's UI and the Marketplace, else in English |
| `type` | `VariableType`: `String`, `Secret` (a password or key, kept encrypted in the profile), `Number`, `Integer` (a whole number, as a port or a count is: a fraction is refused, not rounded; needs `@syncbridge/common` 2.45.0, which SyncBridge provides from 1.42.0 on), `BigInt`, `Boolean`, `Enum`, `Nested` |
| `default`, `required` | Its default value, and whether it must be given |
| `enumValues` | The values of an enum |
| `enumSource` | Values SyncBridge fills in from the server it runs on: `EnumSource.SerialPorts`, `EnumSource.NetworkAddresses` |
| `format`, `pattern` | A string's format (`url`, `email`, `date-time`...) or pattern |
| `minValue`, `maxValue` | A number's range |
| `isArray` | A list of values |
| `hotPlug` | A change applies while running, without a restart |
| `managed` | The worker may add rows to the list itself, and change the fields it names: [see below](#a-worker-changing-its-own-configuration) |
| `index` | Its order in the UI |

A group may have a switch: a `Boolean` variable beside it, named as the
group with `_enabled` after it. The form shows it as the group's own:

```ts
@DefineVariable({ default: false })
declare proxy_enabled: boolean;

@DefineVariable({ variables: ProxyVariables })
declare proxy?: ProxyVariables;
```

While the switch is not true, nothing in the group is checked: what is
required may be missing, what is wrong is refused only once it is switched
on. The values are kept, and the app may still get them, checked by
nothing: read the switch before the group. Needs `@syncbridge/common`
2.46.1; one before it checks the group whatever its switch says.

A worker's configuration may name a value its server or its workspace
keeps, set once in SyncBridge Console, instead of holding it:
`${{ vars.HBYS_URL }}/api`. SyncBridge puts the value in before the app
starts and checks it as any value, so the app sees a plain value of the
variable's type. `parseValueRefs`, `resolveValueRefs` and
`profileValueRefs` read such references; `$${{` writes `${{` itself.

## A worker changing its own configuration

A device appears for the first time, has a new address, or sends the result
of a test nobody defined. The module writes it, and the user only corrects
it:

```ts
class Device {
  @DefineVariable({ required: true })
  declare deviceId: string;

  @DefineVariable()
  declare address?: string;

  @DefineVariable({ description: 'The room it is in: filled in by the user' })
  declare room?: string;
}

class GatewayVariables {
  @DefineVariable({
    variables: Device,
    isArray: true,
    hotPlug: true,
    managed: { unique: 'deviceId', update: ['address'] },
  })
  declare devices?: Device[];
}

const { added } = await this.addConfigRow('devices', {
  deviceId: 'dev-17',
  address: '10.0.4.17',
});
const { found, updated } = await this.updateConfigRow('devices', 'dev-17', {
  address: '10.0.4.18',
});
```

- `managed` is the permission: an app or a component changes its own lists
  marked so, and nothing else. Rows are never removed.
- `unique` names the row's field that tells it apart, a required text or
  number. Adding a row whose value is there already does nothing: `added` is
  `false`.
- `update` names the fields that may be changed in a row, those of rows the
  user made too: what the user corrects there may be written over, so name
  only what the device knows better. It cannot name `unique`, a secret, or a
  field within a group. Without it, rows are only added.
- Changing a row that is not there makes none: `found` is `false`. With the
  same values nothing is saved: `updated` is `false`. `null` empties a
  field that is not `required`.
- The list is one of groups (`variables`, `isArray`), and `hotPlug`. One in
  a group is named by its dotted path, `lab.devices`, and the outermost group
  is what is `hotPlug`. A class that defines it otherwise is refused.
- Values are checked as a user's are, and a row not complete is refused.
  What the user fills in later cannot be `required`: take a row without it
  as not set up yet.
- Both resolve once saved. The change comes with the next `values-updated`,
  the list replaced whole: not necessarily before they resolve.
- Each change is saved: what changes all the time, a last seen time or a
  state, belongs on a dashboard.
- A row the user deletes comes back when the module adds it again. To keep
  it out, give the rows a field that turns them off.
- Texts are data: a `${{ secrets.X }}` a device sends stays that text.
- They fail with an `SbError` whose `code` is a `ConfigChangeError`:
  `CONFIG_CHANGE_NOT_SUPPORTED` (an older SyncBridge),
  `CONFIG_CHANGE_NOT_ALLOWED`, `CONFIG_CHANGE_INVALID` (its `issues` tell
  where), `CONFIG_CHANGE_FULL` (the list's `maxOccurs`, else 1000 rows) or
  `CONFIG_CHANGE_FAILED`.

Needs `@syncbridge/common` 2.42.0.

## Changing what a profile holds

Workers keep the values written for your module's earlier versions. A
new version that renames what they hold declares it, and SyncBridge
carries their profiles across as the version is taken - no code of yours
run:

```ts
@App({ className: 'LisGateway', formerly: 'LisBridge' })   // a class renamed
export class LisGateway extends AppBase {
  @App.UseComponent({ formerly: 'conn' })                  // a slot renamed
  declare link: TcpClient;
}

class Settings {
  @DefineVariable({ formerly: ['address', 'addr'] })     // a setting renamed
  declare host: string;

  @DefineVariable({
    enumValues: ['tcp-client', 'tcp-server'],
    formerlyValues: { tcp: 'tcp-client' },                // a choice renamed
  })
  declare mode: string;

  @DefineVariable({ required: true, default: 30 })         // added: a default
  declare timeout: number;
}
```

`formerly` names every earlier name, not the last alone; a class's is its
own, not its base's, and in its own package. A setting no longer defined
has its value dropped. The profiles written with an earlier version than
the one a worker takes - or with one not told - are carried
(`carryProfile`), the changes told in the worker's changes.

What no declaration tells - a value split in two, a unit changed - a
class carries itself, in a static method marked `@App.MigrateProfile()`
or `@Component.MigrateProfile()`:

```ts
@App.MigrateProfile()
static migrateProfile(m: ProfileMigration) {
  /* { values, from, to, path }: its own values, after what it declares */
  if (semver.lt(m.from ?? '0.0.0', '2.0.0')) {
    const [host, port] = String(m.values.address ?? '').split(':');
    return { ...m.values, host, port: Number(port) || 2575 };
  }
  return m.values;
}
```

It runs where the worker runs - in a process of the worker's, its
packages installed, never in SyncBridge's own - as the worker starts or
its page is opened, once, when its values were written with an earlier
version. What it reads may no longer be defined: such values are kept
for it, and dropped after it. A sealed secret in them is a token: moved
or dropped, never made or changed. Should it fail, or leave values that
are not valid, the worker is held on the version they were written with,
told why. `profileMigrations` and `runProfileMigrations` run them as
SyncBridge does.

A class renamed - several model apps folded into one, their names in its
`formerly` - is told which one a profile was written for: `m.fromUri`,
the former class's uri; undefined when the class kept its name.

```ts
@App({ formerly: ['EfficiaCM10App', 'EfficiaCM12App'] })
class EfficiaCmApp extends AppBase {
  @App.MigrateProfile()
  static migrateProfile(m: ProfileMigration) {
    const model = m.fromUri?.match(/EfficiaCM(\d+)App$/)?.[1];
    return model ? { ...m.values, model: `CM${model}` } : m.values;
  }
}
```

`spm publish` compares the version with its package's last published one:
a class, a slot, a setting or a choice gone with nothing declared, or a
setting newly required with no default, refuses a version that is not a
major (a 0.x minor counts as one), and is told in a major.

It does not compare a setting's rules. One made stricter - a `minValue`
raised, a `Number` made an `Integer` - refuses the values saved before that break it, and
the worker does not start until they are corrected. Correct them in
`migrateProfile` where the right value is known: a count of 3.5 to 4.

## Lifecycle

Apps and components are `Runnable`s. Override the protected methods, and
always call `super`:

- `_init()`: once, before the first start.
- `_start(abortSignal)`: start working. The signal aborts when a stop comes
  while starting.
- `_stop()`: stop, and release what `_start` took. Close every timer,
  socket and pool: what is left open is logged as a warning when the
  worker ends.
- `_restart()`: stop and start in place, for example when values change.

`status` is a `ServiceStatus`: `stopped`, `starting`, `started`,
`unhealthy`, `stopping`. Report trouble with
`this.setStatus(ServiceStatus.unhealthy, message)`. An app's status
follows its components'. `start()` leaves one already running as it is, also
while it is `unhealthy`; `stop()` it first to start it anew.

## Glance and activity

Two short lines an app or component writes of itself as it runs. The
worker's component map shows them on its card:

- **Glance**: what it would say first about itself, under its name.
  Examples: an address, a port, a database.
- **Activity**: what it is doing now, under its state. Examples: its
  rate, its queue, the last thing it handled.

```ts
this.setGlance(`${remote.address}:${remote.port}`);
this.setActivity(`↓ ${inMin} ↑ ${outMin} /min`);
this.setActivity('Queue 980 / 1000', 'warning');
this.setActivity(undefined); // none
```

- **Your words, your units.** Nothing is counted or worked out for you:
  write what is worth telling, as often as it changes. The worker sends
  at most one change a second for each app or component, the latest.
- **Data, not prose.** The lines are shown as they are, not translated.
- **Short.** One line each, at most 80 characters; a longer one is cut.
- **Tone.** The second argument colours the line, with the same tones as
  dashboards (`muted`, `ok`, `info`, `accent`, `warning`, `error`).
  - It is your view of your work, not your state: a started component
    may show `Queue 980 / 1000` in `warning`.
  - Trouble that stops you is still your status (`setStatus`).
- **Never a secret.** The lines are shown to everyone who can see the
  worker.
- **While the worker is stopped:**
  - the last glance stays on the map, marked as old;
  - the activity goes, so set it again when you start.

## Memory pressure

Where its worker's profile sets memory limits, SyncBridge tells the app
when its worker runs short of memory, and when that is over. Override
`onMemoryPressure` to use less; the `memory-pressure` event follows it,
and `memoryPressure` holds the last level, `normal` at start.

```ts
protected onMemoryPressure(pressure: AppBase.MemoryPressure) {
  if (pressure.level === 'normal') this.cache.limit = 10_000;
  else this.cache.clear();
  this.inbox.paused = pressure.level === 'critical';
}
```

| Level      | What it means                                                       |
| ---------- | ------------------------------------------------------------------- |
| `warning`  | Over its memory warning. Nothing else is done: a chance to tidy up. |
| `high`     | Held at its memory ceiling: slowed down, its memory taken back.     |
| `critical` | At 90% of its hard memory limit: it is ended if it goes on growing. |
| `normal`   | Over: none of them any longer, for about a minute.                  |

- `used` is its memory in use and `limit` the limit the level is about,
  in bytes; `normal` has no `limit`.
- It is told only when the level changes, while it runs.
- **The app alone is told**, not its components. It decides what each
  does, such as dropping a cache or taking in less work, through their own
  methods.
- An error in `onMemoryPressure` is logged; it never stops the app.
- In a test, call `app.tellMemoryPressure({ level: 'high', used, limit })`.
- A worker without memory limits is never told: the app runs as it always
  has.

## Logging

`this.logger` writes the element's log. A log channel is a log of its own
that the user can turn on, filter and keep apart, such as what a
connection sends and receives:

```ts
import { LogChannel } from '@syncbridge/common';

@LogChannel({ name: 'communication', title: 'Communication', kind: 'transmit' })
declare readonly ioLog: LogChannel;

// later
this.ioLog.info('Sent', { bytes: 42 });
```

A profile sets each channel under `settings.logs.channels`. With
`enabledUntil` a channel that is on writes until that time, given with its
UTC offset (`2026-12-22T23:15:00+03:00`), and then stops by itself; it
never turns a channel on. `ioLog.enabled` tells whether it writes now, so
read it each time rather than keep it. A worker's own `settings.logs`
also takes `maxSize`, the most its log may take on disk, in bytes, which
the engine applies. Both need `@syncbridge/common` 2.39.0.

## Dashboards

A dashboard is a screen of the worker's page, filled live as it runs: its
numbers, charts and lists, apart from its logs. It is a class extending
`DashboardBase`, its widgets properties decorated with `@Widget.*`; an
app gives itself one with `@UseDashboard`, each such property a tab of
its own:

```ts
import {
  App,
  AppBase,
  DashboardBase,
  DashboardSections,
  UseDashboard,
  Widget,
} from '@syncbridge/common';

@DashboardSections([
  { id: 'queue', title: 'Queue' },
  { id: 'devices', title: 'Devices', dynamic: true },
])
export class OperationsDashboard extends DashboardBase {
  @Widget.Stat({ title: 'Waiting', section: 'queue', unit: 'msg' })
  declare readonly queue: Widget.Stat;

  @Widget.Chart({ title: 'Throughput', section: 'queue',
    series: ['received', 'sent'], size: { width: 2 } })
  declare readonly throughput: Widget.Chart;

  @Widget.Table({ title: 'Devices', section: 'devices',
    columns: [{ field: 'name' }, { field: 'seen', format: 'time' }] })
  declare readonly devices: Widget.Table<{ name: string; seen: Date }>;
}

@App({ displayName: 'Gateway' })
export class GatewayApp extends AppBase {
  @UseDashboard({ title: 'Operations' })
  declare readonly operations: OperationsDashboard;

  onMessage(device: string) {
    this.operations.throughput.point('received', 1);
    this.operations.devices.upsert(device, { name: device, seen: new Date() });
  }
}
```

A widget holds its data, of one of four kinds whatever it looks like:

| Kind | Written with | Widgets |
| --- | --- | --- |
| value | `set(value, { tone?, hint? })` | `Stat`, `Status` (`set('warning', 'Slow')`), `Gauge`, `Progress` |
| series | `point(series, value, at?)`, `count(series, amount?)`, `clear(series?)` | `Chart`: `style` line, area, bar or stacked |
| table | `upsert(key, row)`, `remove(key)`, `replace(rows)`, `clear()` | `Table`, `Cards` (a `template` per row, `cardWidth` s, m or l, `surface` default, light or dark), `Bars`, `Pie` |
| feed | `append(row)`, `clear()` | `Feed`: its newest rows |

- A chart keeps its last 200 points per series unless told (`points`,
  at most 1000) and, with `window` (`'15m'`, `'1h'`, seconds), only
  those inside it. A table keeps 500 rows, a feed 200, unless `max` is
  smaller.
- A rate - bytes or messages a second - is counted, not pointed:
  `count('rx', chunk.length)` adds to a sum kept in the worker, and
  SyncBridge writes it as one point each `interval` (default `'1s'`, from
  1 s to 1 h), however many events came. Nothing leaves the worker as it
  counts, and the component needs no timer. An interval with no count is
  written as 0 once the series was counted; what is counted when the
  worker stops is written then. The chart shows `points` x `interval`:
  200 points of 1 s, the last 200 seconds. Use `point` or `count` for a
  series, not both.
- `size`: `width` 1 to 4 columns, `height` `s`, `m` or `l`. `maxWidth`
  lets a widget grow where its row has room: `{ width: 1, maxWidth: 2 }`
  takes one column, two when a column beside it would stay empty.
- `order` and `position` place a widget in its section. `order` works
  as CSS's: lower first, 0 when not given, widgets of the same order as
  they are written - `-1` puts one before the rest, `1` after them.
  `position: 'flexible'` (the default) lets SyncBridge stand a widget
  beside others of its own height, so a row's cards end together; they
  stay in `order` among themselves. `position: 'fixed'` keeps it exactly
  where `order` puts it, and a table or a feed beside a shorter card is
  fitted to that card's height and scrolled:

  ```ts
  @Widget.Stat({ title: 'Waiting', section: 'queue', order: -1 })
  declare readonly queue: Widget.Stat;

  @Widget.Chart({ title: 'Throughput', section: 'queue',
    series: ['received'], position: 'fixed' })
  declare readonly throughput: Widget.Chart;
  ```
- Texts - titles, descriptions, units, columns' titles, a chart's
  `labels` for its series - are in the package's language, translated in
  `locales/` as its settings' are (`@syncbridge/syncbuild`'s README), or
  told by language in the code: `title: { en: 'Traffic', tr: 'Trafik' }`.
- A text in the data - a stat's value, a status's `text`, a `hint`, a
  row's field - is not translated in `locales/`. Written by language, each
  viewer reads it in their own (else in its base language, in English, the
  first given); in a test it reads as it was written:

  ```ts
  const none = { en: 'No patient', tr: 'Hasta yok' };
  this.monitor.patient.set(none);
  this.monitor.link.set('warning', { text: { en: 'Slow', tr: 'Yavaş' } });
  this.monitor.beds.upsert('bed-3', { patient: none });
  ```

  A value or a row is at most 4 KB with all its languages.
  `isTextByLanguage` tells such a value from any other. Needs
  `@syncbridge/common` 2.41.0.
- `Cards`' `surface` is their theme: `default` follows the viewer's,
  `light` and `dark` keep theirs whatever the viewer's is - `dark` as a
  bedside monitor's screen. Needs `@syncbridge/common` 2.41.0.
- A write is checked where it is made: one of the wrong kind or over a
  bound is refused in the element's log, once, and never thrown.
  SyncBridge gathers the writes and sends them at most once a second.
- Everything is held in memory by SyncBridge, never kept: a worker
  started again begins empty. What must survive is the app's to keep.
- A user may hide a dashboard or a widget, for everyone.

### Tone, hint and attention

A widget only draws: it never judges a value. The worker tells how a
value looks as it writes it, whatever the value is - a number, a text,
a state:

```ts
this.monitor.hr.set(132, {
  tone: 'error',
  hint: 'Over 130 three times in the last 5 minutes',
});
this.monitor.hr.set(72); // its tone and hint go with a set without them
```

- `tone`: `muted`, `ok`, `info`, `accent`, `warning` or `error` - a
  color, not a meaning; none, drawn neutral. A status's tone is its
  status.
- `hint`: why the value is what it is, shown by an (i) beside it on
  hover, focus or tap. Plain text, at most 500 characters, or text by
  language: 500 each, 4 KB in all. It is data, not translated in
  `locales/`; a widget's `description` tells what the widget is.

A row holds its tones and hints in its own fields, and the widget says
which field is which:

```ts
@Widget.Cards({
  template: { type: 'number', value: 'row.hr', unit: 'bpm',
    tone: 'row.hrTone', hint: 'row.hrHint' },
  cardTone: 'row.tone', cardHint: 'row.note',
})
declare readonly beds: Widget.Cards;

@Widget.Table({ columns: [{ field: 'hr', tone: 'hrTone', hint: 'hrHint' }],
  rowTone: 'tone' })
declare readonly list: Widget.Table;
```

`cardTone` is a light on the card, telling its state; `cardColor` colors
the card's ground. It is a tone or a color as `#rrggbb`, for every card
(`cardColor: '#0b1f3a'`) or for each, from its row's field
(`cardColor: 'row.ground'`). Choose one clearly dark or clearly light: on
one between, not every tone can be read. Needs `@syncbridge/common` 2.41.0.

A template node's `tone` may be a tone itself (`tone: 'muted'`). `Bars`'
and `Pie`'s rows take a `tone` and a `hint` of their own.

A text, number or badge node can also have its own steady `color`,
whatever it tells, as a bedside monitor draws each parameter. The color is
one of `Widget.Color` (`green`, `teal`, `blue`, `indigo`, `yellow`,
`orange`, `red`, `pink`, `fuchsia`) or a binding to one. Its tone, when it
has one, is drawn over it, so an alarm still shows:
`{ type: 'number', value: 'row.hr', color: 'green', tone: 'row.hrTone' }`.
Needs `@syncbridge/common` 2.38.0.

A node with `ifValue` is drawn, its children with it, only while the field
it binds has a value, so a card leaves out what a row does not have rather
than showing an empty place:

```ts
{ type: 'stack', direction: 'row', ifValue: 'row.spo2', children: [
  { type: 'text', value: 'row.spo2Label' },
  { type: 'number', value: 'row.spo2', unit: '%' },
] }
```

Undefined, `null` and `''` are no value; `0` and `false` are values. A
`stack` or a `grid` with every child left out this way is not drawn
either. A server too old for it draws the node always. Needs
`@syncbridge/common` 2.46.0.

`attend` draws attention to a widget, a table's row or a row's field,
whenever the worker decides - a value changed, or did not change for
too long:

```ts
this.monitor.hr.attend({ attention: 'pulse' });                 // until ended
this.monitor.firmware.attend({ attention: 'highlight', duration: '3s' });
this.monitor.beds.attend({ key: 'bed-3', field: 'hr', attention: 'pulse', duration: '2m' });
this.monitor.hr.attend({ attention: null });                    // ended
```

- `highlight` glows steady, `pulse` comes and goes - steady where the
  viewer asks for less motion.
- It lasts until ended, or its `duration` (`'3s'`, `'2m'`, seconds; 1 s
  to 24 h). A later one for the same widget, row or field takes its
  place; a row's goes with the row.
- A dashboard is a monitoring view, not an alarm: nobody may be looking.
  What must reach someone is the app's to send.

A gauge's or a template's `thresholds` are deprecated: give the value its
tone.

### Actions on a card

`Cards` can offer their user actions, in each card's menu. SyncBridge draws
them and carries the click to the worker; what an action does is the app's:

```ts
@Widget.Cards({
  template: { type: 'text', value: 'row.name' },
  actions: [
    {
      name: 'rename',
      label: { en: 'Rename', tr: 'Yeniden adlandır' },
      icon: 'edit',
      when: ({ key, row, dashboard }) => row.online === true,
    },
  ],
})
declare readonly devices: Widget.Cards;

// as the app starts
this.monitor.devices.onAction('rename', async ({ key, row, user, ask }) => {
  const answer = await ask({
    title: { en: 'Name the device', tr: 'Cihaza ad verin' },
    input: DeviceInput, // a class of @DefineVariable fields
    values: { name: String(row.name) },
    choices: { unit: await this.loadUnits() }, // values, or { value, label }
  });
  if (!answer) return; // the user gave up
  await this.rename(key, answer.name);
  return { message: { en: 'Renamed', tr: 'Adı değişti' } };
});
```

- `when` tells whether a card has the action: a row's field
  (`'row.canRename'`) or a function. Without it, every card has it. The
  function runs in the worker, as the row is written and again as the action
  is run. It answers at once, not with a promise; one that throws offers no
  action. Where it looks at more than the row, call
  `devices.refreshActions(key?)` when that changes.
- An action with no handler is not offered. `onAction` returns what removes
  the handler; a later one for the same action takes its place.
- The handler gets the row as last written, not changed while it runs. It
  may answer a `message`, at most 500 characters in each language. An error
  it throws is told the user by its message, so it says nothing they should
  not read. An action runs once at a time on a row.
- `ask` asks the user who ran it, one thing at a time. The answer is checked
  by the variables and the `choices` (at most 1000 a field). Without
  `input` it is a yes or no question, answered `true`. It is `undefined`
  when the user gives up, does not answer in time, or the worker stops.
- To refuse an answer yourself, ask again with it as `values` and why as
  `error`: nothing is typed twice.
- `ask` takes no secret, no list of groups (a single group it does), and a
  variable with an `enumSource` only with its `choices`. The fields' labels are by language in the code: `locales/` does
  not reach them. The actions' own labels it does.
- A user needs SyncBridge's permission to run an action, and a server too
  old for actions draws the cards without them. Needs `@syncbridge/common`
  2.42.0.

A widget the class cannot foresee - a device's own - is defined as the
worker runs, into a section marked `dynamic`; `define` returns its writer,
and defining an id again replaces it:

```ts
this.operations
  .define('bed-3', Widget.gauge({ title: 'Bed 3', max: 100, section: 'devices' }))
  .set(72);
this.operations.undefine('bed-3');
```

Define it with the same id each time the worker starts, and a user's
hiding it is kept across restarts.

### Components' widgets

A component declares dashboards the same way, but they are never tabs of
their own: the app decides how many tabs there are and what is on them.
It takes a component's widgets into one of its dashboards with
`include` - all of a dashboard's, or those its ids match (`*` any
characters) - into one of its sections or in the component's own:

```ts
@App({ displayName: 'Lab' })
export class LabApp extends AppBase {
  @App.UseComponent({ required: true })
  declare readonly io: DeviceIoComponent;

  @UseDashboard({
    title: 'Operations',
    include: [{ component: 'io', dashboard: 'device',
      widgets: ['errors', 'rx*'], section: 'device' }],
  })
  declare readonly operations: OperationsDashboard;

  // A tab of a component's widgets alone
  @UseDashboard({ title: 'Device', include: [{ component: 'io' }] })
  declare readonly device: DashboardBase;
}
```

- A widget no app takes is not written at all: its writes, counts and
  definitions return at once, and nothing of it leaves the worker. A
  component may declare widgets freely; it costs only where they are
  shown.
- A component takes its own components' widgets into its dashboards the
  same way, and the app takes them from there: a widget is shown when
  each owner up to the app takes it.
- An include naming a component or dashboard that is not there is told
  in the app's log.

A plugin may bring widget types of its own; a widget names one by its id,
and is drawn plainer where the plugin is not installed:

```ts
@Widget('acme.battery@1', { data: { kind: 'value' }, properties: { device: 'Bed 3' } })
declare readonly battery: Widget.Value<number>;
```

`@syncbridge/testing` reads what a test's app wrote to its dashboards
(`env.dashboard(app, 'operations/queue')`).

## Permissions

SyncBridge runs each worker as a Linux user of its own, under Node's
permission model. A component or app that needs more than its own data
directory declares it:

```ts
@Component({
  displayName: 'Serial client',
  permissions: [
    WorkerPermission.SerialPortConnect,
    WorkerPermission.NativeCodeExecute,
  ],
})
```

- `SerialPortConnect` (`serial-port:connect`): the serial devices.
- `NativeCodeExecute` (`native-code:execute`): native addons (`.node`),
  such as `serialport` or `oracledb`.
- `ChildProcessSpawn` (`child-process:spawn`): starting other programs.

Each code is `<subject>:<action>`. The first codes - `serial-ports`,
`native-code`, `child-processes` - and their names are still taken, as
the ones they became; the names are deprecated.

A subclass has its base's permissions. `spm verify` runs a module under
the permission model and tells you what it failed to declare.

### Network

SyncBridge may hold a worker to network rules: the addresses it connects to,
the ports it listens on. What no rule covers waits for an admin. A component
asks for what it needs before it opens it:

```ts
protected async _start(abortSignal: AbortSignal) {
  await super._start(abortSignal);
  const { host, port } = this.values;
  await this.requestNetwork({
    connect: { host, port },
    reason: { en: 'The laboratory database', tr: 'Laboratuvar veritabanı' },
  });
  this._client = connect(port, host);
}

protected async _stop() {
  this._client?.destroy(); // none yet when stopped while it waited
  await super._stop();
}
```

- `connect: { host, port }` and `listen: { port }`, one or a list each, are
  asked for together. `protocol` is `tcp` unless given as `udp`; a port may be
  a range, `'5000-5010'`.
- Port 0, any free one, is not asked for: which one is not known yet. Who
  connects to it is still refused where rules are held, and an admin asked.
- Do not ask for a port of the worker's own on `127.0.0.1`: it needs no rule,
  and an admin would be asked for nothing.
- It resolves once all is allowed: at once where a rule covers it, and where
  no rules are held - a test, a SyncBridge that holds no network.
- While it waits, however long, this component alone is `unhealthy`, telling
  what it waits for. The app has started meanwhile, so call a component only
  while it is `started`. Allowed, it goes on by itself.
- `_stop()` may come while it waits: what `_start()` opens after it is not
  there yet. `_restart()` ends the wait and asks with the new values.
- Refused, it throws `NETWORK_REFUSED`, the error's `targets` telling which.
  Leave it uncaught in `_start()`: this component stays `unhealthy` until its
  settings change or the worker restarts, and the others run.
- After a wait, any other error of `_start()` leaves the component `unhealthy`
  too. The app has started by then, and is not stopped for it. `_stop()` runs
  only as it is restarted or stopped: close what `_start()` opened before it
  failed.
- Let `NETWORK_REQUEST_ENDED` (it stopped, or was restarted, as it waited)
  through as well.
- `NETWORK_REQUEST_INVALID` is a request written wrong: no host, no such
  address or port, or one made before the start. Uncaught in `_start()`, it
  leaves this component alone `unhealthy`, as a refusal does.

A component that does not ask works as before: its connection is refused
(`ECONNREFUSED`, for a UDP send `EPERM`), and the refusal is what the admin is
asked about, without a reason.

Needs `@syncbridge/common` 2.47.0: ask for it in the module's peer range.

## Times with their offset

A `Date` holds an instant and no offset, and `toISOString()` writes `Z`:
the clock a time was made on is lost. `ZonedTime` keeps it. A time is
written, read and sent on with the UTC offset it was made with, and is
never turned into the reader's zone.

```ts
const t = ZonedTime.of(new Date('2026-12-04T10:00:00Z'), 'Europe/Istanbul');
t.text; // '2026-12-04T13:00:00+03:00'
t.offsetMinutes; // 180
t.wallTime; // '2026-12-04T13:00:00'
ZonedTime.from('2026-12-04T13:00:00+03:00').equals(t); // the same instant
t.toZone('Europe/Berlin').text; // '2026-12-04T11:00:00+01:00'
```

- **Not known is not UTC.** A time whose offset is not known
  (`ZonedTime.unknown(at)`) is written with `Z`. A time made on a UTC clock
  is written with `+00:00`.
- `from` takes `YYYY-MM-DDTHH:mm:ss[.fff](Z|±HH:MM)` (`ZonedTime.PATTERN`)
  and refuses a text with no offset, `-00:00`, or a field out of range
  (`24:00`, February 30).
- Compare and sort by `value` or `ZonedTime.compare`, never by `text`.
- It has no arithmetic. Work out a later time on the instant and make it
  again, so that it gets the offset of its own date across a DST change:
  `ZonedTime.of(new Date(t.value.getTime() + ms), zone)`.
- JSON carries the text. A copy that loses the class (`{ ...t }`,
  `structuredClone`) is `{ value, offsetMinutes }`. `ZonedTime.revive`
  makes a `ZonedTime` again from either.
- `format(options?, locales?)` shows a time on its own clock, or on the
  viewer's when its offset is not known.

It is in `@syncbridge/common/web` too, and needs `@syncbridge/common`
2.34.0 or later.

## Descriptions in other languages

The models carry their descriptions in English. `@syncbridge/common/i18n` has
them in Turkish too, for an API document that has the models in it:

```ts
import { MODEL_TRANSLATIONS } from '@syncbridge/common/i18n';

await ApiDocumentFactory.createDocument({
  types: [...],
  translations: { en: {}, tr: { types: { ...MODEL_TRANSLATIONS.tr } } },
});
```

They are by model name, each with its `description` and its `fields`, or an
enum's `values`.

## Examples

The modules SyncBridge ships are open source:
[syncbridge-io/public-modules](https://github.com/syncbridge-io/public-modules).

## License

[MIT](LICENSE)

[npm-image]: https://img.shields.io/npm/v/@syncbridge/common.svg
[npm-url]: https://npmjs.org/package/@syncbridge/common
[downloads-image]: https://img.shields.io/npm/dm/@syncbridge/common.svg
[downloads-url]: https://npmjs.org/package/@syncbridge/common
[ci-test-image]: https://github.com/syncbridge-io/node-sdk/actions/workflows/test.yml/badge.svg
[ci-test-url]: https://github.com/syncbridge-io/node-sdk/actions/workflows/test.yml
[coveralls-image]: https://img.shields.io/coveralls/syncbridge-io/node-sdk/main.svg
[coveralls-url]: https://coveralls.io/r/syncbridge-io/node-sdk
