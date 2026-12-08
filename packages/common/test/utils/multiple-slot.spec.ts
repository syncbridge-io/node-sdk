import { expect } from 'expect';
import {
  App,
  AppBase,
  AppFactory,
  carryProfile,
  Component,
  ComponentBase,
  DashboardBase,
  DashboardVisibility,
  decodeProfileSilent,
  DefineVariable,
  ExtensionRegistry,
  isSlotEntryKey,
  materializeMetadataSilent,
  newSlotEntryKey,
  parseSlotKey,
  type Profile,
  ProfileEditor,
  slotEntryKey,
  UseDashboard,
  Widget,
} from '../../src/index.js';

class MultiLineDashboard extends DashboardBase {
  @Widget.Stat({ title: 'Frames' })
  declare readonly frames: Widget.Stat;
}

class MultiHl7Variables {
  @DefineVariable({ default: 2575 })
  declare port: number;
}

@Component({ className: 'MultiHl7Client' })
class MultiHl7Client extends ComponentBase {
  @Component.UseVariables(MultiHl7Variables)
  declare values: MultiHl7Variables;

  @UseDashboard({ title: 'Line' })
  declare readonly line: MultiLineDashboard;
}

@Component({ className: 'MultiOther' })
class MultiOther extends ComponentBase {}

class MultiOpsDashboard extends DashboardBase {
  @Widget.Stat({ title: 'Queue' })
  declare readonly queue: Widget.Stat;
}

@App({ className: 'MultiApp' })
class MultiApp extends AppBase {
  @UseDashboard({
    title: 'Operations',
    include: [{ component: 'beds', widgets: ['frames'] }],
  })
  declare readonly ops: MultiOpsDashboard;

  @App.UseComponent({ uri: MultiHl7Client.uri, multiple: true })
  declare beds: Record<string, MultiHl7Client>;
}

@App({ className: 'MultiRequiredApp' })
class MultiRequiredApp extends AppBase {
  @App.UseComponent({
    uri: MultiHl7Client.uri,
    multiple: true,
    required: true,
    formerly: 'clients',
  })
  declare beds: Record<string, MultiHl7Client>;
}

const profile = (
  appUri: string,
  components: Record<string, any> = {},
): Profile =>
  ({ id: 'w', displayName: 'W', appUri, components }) as unknown as Profile;

describe('A multiple slot: several components, each by its key', () => {
  before(async () => {
    for (const cls of [MultiHl7Client, MultiOther, MultiApp, MultiRequiredApp])
      await ExtensionRegistry.registerClass(cls as any);
  });

  it('should key an entry by its slot and its key', () => {
    expect(slotEntryKey('beds', 'bed-1')).toBe('beds[bed-1]');
    expect(parseSlotKey('beds[bed_1]')).toEqual({
      slot: 'beds',
      entry: 'bed_1',
    });
    expect(parseSlotKey('beds')).toEqual({ slot: 'beds' });
    expect(parseSlotKey('beds[a.b]')).toEqual({ slot: 'beds[a.b]' });
    expect(isSlotEntryKey('a/b')).toBe(false);
    expect(() => slotEntryKey('beds', 'a.b')).toThrow(/letters, digits/);
  });

  it('should need uri or oneOf, its property a record', () => {
    expect(() => {
      @App({ className: 'MultiNoUri' })
      class MultiNoUri extends AppBase {
        @App.UseComponent({ multiple: true })
        declare beds: Record<string, MultiHl7Client>;
      }
      return MultiNoUri;
    }).toThrow(/takes uri or oneOf/);
    const slot = ExtensionRegistry.getApp(MultiApp.uri).metadata.components!
      .beds;
    expect(slot).toMatchObject({
      interfaceUri: MultiHl7Client.uri,
      multiple: true,
    });
  });

  it('should materialize each entry by its key', () => {
    const r = materializeMetadataSilent(
      profile(MultiApp.uri, {
        'beds[bed1]': { uri: MultiHl7Client.uri },
        'beds[bed2]': { uri: MultiHl7Client.uri, values: { port: 2576 } },
      }),
    );
    expect(r.result).toBe(true);
    const components = (r as any).metadata.components;
    expect(Object.keys(components)).toEqual(['beds[bed1]', 'beds[bed2]']);
    expect(components['beds[bed1]']).toMatchObject({
      classUri: MultiHl7Client.uri,
      multiple: true,
      propertyKey: 'beds',
    });
    expect(components['beds[bed1]'].variables.port).toBeDefined();
  });

  it('should keep the slot abstract beside its entries, for one more', () => {
    const r = materializeMetadataSilent(
      profile(MultiApp.uri, { 'beds[bed1]': { uri: MultiHl7Client.uri } }),
      { returnUndefinedComponentsAsAbstract: true },
    );
    const components = (r as any).metadata.components;
    expect(Object.keys(components)).toEqual(['beds[bed1]', 'beds']);
    expect(components.beds).toEqual({
      interfaceUri: MultiHl7Client.uri,
      multiple: true,
      required: undefined,
      description: undefined,
    });
  });

  it('should leave the slot itself, as an earlier version wrote it, to migrations when abstract', () => {
    const r = materializeMetadataSilent(
      profile(MultiApp.uri, { beds: { uri: MultiHl7Client.uri } }),
      { returnUndefinedComponentsAsAbstract: true },
    );
    expect(r.result).toBe(true);
    expect(Object.keys((r as any).metadata.components)).toEqual(['beds']);
  });

  it('should refuse the slot itself, a bad key or a class it does not take', () => {
    const bare = materializeMetadataSilent(
      profile(MultiApp.uri, { beds: { uri: MultiHl7Client.uri } }),
    );
    expect(bare.result).toBe(false);
    expect(bare.issues[0].message).toMatch(/each by its key: "beds\[<key>\]"/);
    const bad = materializeMetadataSilent(
      profile(MultiApp.uri, { 'beds[a.b]': { uri: MultiHl7Client.uri } }),
    );
    expect(bad.result).toBe(false);
    expect(bad.issues[0].message).toMatch(/names no entry of "beds"/);
    const other = materializeMetadataSilent(
      profile(MultiApp.uri, { 'beds[x]': { uri: MultiOther.uri } }),
    );
    expect(other.result).toBe(false);
    expect(other.issues[0].message).toMatch(/do not implement/);
  });

  it('should need one entry at least when required, a disabled one besides', () => {
    const none = materializeMetadataSilent(profile(MultiRequiredApp.uri));
    expect(none.result).toBe(false);
    expect(none.issues[0].message).toMatch(/one at least/);
    const disabled = materializeMetadataSilent(
      profile(MultiRequiredApp.uri, {
        'beds[a]': { uri: MultiHl7Client.uri, disabled: true },
      }),
    );
    expect(disabled.result).toBe(false);
    const ok = materializeMetadataSilent(
      profile(MultiRequiredApp.uri, {
        'beds[a]': { uri: MultiHl7Client.uri, disabled: true },
        'beds[b]': { uri: MultiHl7Client.uri },
      }),
    );
    expect(ok.result).toBe(true);
  });

  it('should decode each entry, its defaults set', () => {
    const r = decodeProfileSilent(
      profile(MultiRequiredApp.uri, {
        'beds[bed1]': { uri: MultiHl7Client.uri },
      }),
    );
    expect(r.result).toBe(true);
    expect((r as any).profile.components['beds[bed1]'].values).toEqual({
      port: 2575,
    });
  });

  it('should create each, in a record by key, its path by its key', async () => {
    const app = (await AppFactory.createApp(
      profile(MultiApp.uri, {
        'beds[bed1]': { uri: MultiHl7Client.uri },
        'beds[bed2]': { uri: MultiHl7Client.uri, values: { port: 2576 } },
      }),
    )) as MultiApp;
    expect(Object.keys(app.beds)).toEqual(['bed1', 'bed2']);
    expect(app.beds.bed2).toBeInstanceOf(MultiHl7Client);
    expect(app.beds.bed2.values.port).toBe(2576);
    expect(app.beds.bed1.path).toBe('beds[bed1]');
    expect(app.components['beds[bed1]']).toBe(app.beds.bed1);
  });

  it('should give an empty record when none is put in', async () => {
    const app = (await AppFactory.createApp(profile(MultiApp.uri))) as MultiApp;
    expect(app.beds).toEqual({});
  });

  it('should create an entry added on an update, keeping the others', async () => {
    const app = (await AppFactory.createApp(
      profile(MultiApp.uri, { 'beds[bed1]': { uri: MultiHl7Client.uri } }),
    )) as MultiApp;
    const bed1 = app.beds.bed1;
    await AppFactory.updateApp(
      app,
      profile(MultiApp.uri, {
        'beds[bed1]': { uri: MultiHl7Client.uri, values: { port: 3000 } },
        'beds[bed2]': { uri: MultiHl7Client.uri },
      }),
    );
    expect(app.beds.bed1).toBe(bed1);
    expect(app.beds.bed2).toBeInstanceOf(MultiHl7Client);
  });

  it("should take each entry's dashboard an include names the slot of", () => {
    const r = materializeMetadataSilent(
      profile(MultiApp.uri, {
        'beds[bed1]': { uri: MultiHl7Client.uri },
        'beds[bed2]': { uri: MultiHl7Client.uri },
      }),
    );
    const v = new DashboardVisibility((r as any).metadata);
    expect(v.issues).toEqual([]);
    expect(v.shows('beds[bed1]', 'beds[bed1]/line', 'frames')).toBe(true);
    expect(v.shows('beds[bed2]', 'beds[bed2]/line', 'frames')).toBe(true);
    expect(v.shows('beds[bed2]', 'beds[bed2]/line', 'other')).toBe(false);
  });

  it('should carry the entries of a former name, by their keys', () => {
    const { profile: carried, changes } = carryProfile(
      profile(MultiRequiredApp.uri, {
        'clients[a]': { uri: MultiHl7Client.uri, values: {} },
        'clients[b]': { uri: MultiHl7Client.uri, values: {} },
      }),
    );
    expect(Object.keys(carried.components!)).toEqual(['beds[a]', 'beds[b]']);
    expect(changes.map(c => c.location)).toContain('components/beds[a]');
  });

  it('should move a single component into an entry, as a migration does', () => {
    const p = new ProfileEditor(
      profile(MultiApp.uri, { bed: { uri: MultiHl7Client.uri } }),
    );
    expect(p.move('components/bed', 'components/beds[bed1]')).toBe(true);
    expect(Object.keys(p.profile.components!)).toEqual(['beds[bed1]']);
    expect(materializeMetadataSilent(p.profile).result).toBe(true);
  });

  it('should make a key no entry has, a user never giving one', () => {
    const key = newSlotEntryKey('beds', { 'beds[a]': {} });
    expect(isSlotEntryKey(key)).toBe(true);
    expect(key).toMatch(/^[a-z][a-z0-9]{7}$/);
    const keys = new Set(
      Array.from({ length: 200 }, () => newSlotEntryKey('beds')),
    );
    expect(keys.size).toBe(200);
  });

  it('should add an entry by its slot, its key made, its label kept', async () => {
    const p = new ProfileEditor(profile(MultiApp.uri));
    const a = p.addEntry('components/beds', MultiHl7Client.uri, {
      label: 'Bed 3',
    });
    const b = p.addEntry('components/beds', MultiHl7Client.uri);
    expect(a.key).not.toBe(b.key);
    expect(Object.keys(p.profile.components!)).toEqual([
      `beds[${a.key}]`,
      `beds[${b.key}]`,
    ]);
    expect(a.component).toEqual({ uri: MultiHl7Client.uri, label: 'Bed 3' });
    expect(() => p.addEntry('values/port', MultiHl7Client.uri)).toThrow(
      /not a component's place/,
    );
    const decoded = decodeProfileSilent(p.profile);
    expect((decoded as any).profile.components[`beds[${a.key}]`].label).toBe(
      'Bed 3',
    );
    const app = (await AppFactory.createApp(p.profile)) as MultiApp;
    expect(app.beds[a.key].label).toBe('Bed 3');
    expect(app.beds[b.key].label).toBeUndefined();
    const renamed = structuredClone(p.profile);
    renamed.components![`beds[${a.key}]`].label = 'Bed 4';
    await AppFactory.updateApp(app, renamed);
    expect(app.beds[a.key].label).toBe('Bed 4');
  });

  it("should keep the id its user gives each entry, one entry's alone, changed as it runs", async () => {
    const twice = materializeMetadataSilent(
      profile(MultiApp.uri, {
        'beds[a]': { uri: MultiHl7Client.uri, identity: 'BED-03' },
        'beds[b]': { uri: MultiHl7Client.uri, identity: 'BED-03' },
      }),
    );
    expect(twice.result).toBe(false);
    expect(twice.issues[0].message).toMatch(/given to "beds\[a\]" too/);
    const empty = materializeMetadataSilent(
      profile(MultiApp.uri, {
        'beds[a]': { uri: MultiHl7Client.uri, identity: ' ' },
      }),
    );
    expect(empty.result).toBe(false);
    const p = profile(MultiApp.uri, {
      'beds[a]': { uri: MultiHl7Client.uri, identity: 'BED-03' },
      'beds[b]': { uri: MultiHl7Client.uri, identity: 'BED-04' },
    });
    const decoded = decodeProfileSilent(p);
    expect((decoded as any).profile.components['beds[a]'].identity).toBe(
      'BED-03',
    );
    const app = (await AppFactory.createApp(p)) as MultiApp;
    expect(app.beds.a.identity).toBe('BED-03');
    const changed = structuredClone(p);
    changed.components!['beds[a]'].identity = 'BED-05';
    await AppFactory.updateApp(app, changed);
    expect(app.beds.a.identity).toBe('BED-05');
  });
});
