import {
  App,
  AppBase,
  Component,
  ComponentBase,
  DefineVariable,
  ExtensionRegistry,
  materializeMetadataSilent,
  type Profile,
  type ProfileMigration,
} from '@syncbridge/common';
import { expect } from 'expect';
import { migrateProfileTo } from '../src/index.js';
import { buildProfile, type ProfileOptions } from '../src/profile-builder.js';

class BedVariables {
  @DefineVariable({ default: 2575 })
  declare port: number;
}

@Component({ className: 'BuilderBedClient' })
class BuilderBedClient extends ComponentBase {
  @Component.UseVariables(BedVariables)
  declare values: BedVariables;
}

@App({ className: 'BuilderBedsApp' })
class BuilderBedsApp extends AppBase {
  @App.UseComponent({ uri: BuilderBedClient.uri, multiple: true })
  declare beds: Record<string, BuilderBedClient>;
}

describe('A profile built with the entries of a multiple slot', () => {
  let end: () => void;
  let registry: ExtensionRegistry;

  before(async () => {
    registry = new ExtensionRegistry();
    end = ExtensionRegistry.use(registry);
    await ExtensionRegistry.registerClass(BuilderBedClient as any);
    await ExtensionRegistry.registerClass(BuilderBedsApp as any);
  });

  after(() => end());

  it('should keep each entry by its slot and its key', async () => {
    const options: ProfileOptions<BuilderBedsApp> = {
      components: {
        beds: { bed1: true, bed2: { values: { port: 2576 } }, bed3: false },
      },
    };
    const profile = await buildProfile(registry, BuilderBedsApp, options);
    expect(Object.keys(profile.components!)).toEqual([
      'beds[bed1]',
      'beds[bed2]',
    ]);
    expect(profile.components!['beds[bed2]']).toMatchObject({
      uri: BuilderBedClient.uri,
      values: { port: 2576 },
    });
  });

  it('should refuse a component given for the slot, not by key', async () => {
    await expect(
      buildProfile(registry, BuilderBedsApp, {
        components: { beds: true } as any,
      }),
    ).rejects.toThrow(/give them by their keys/);
    await expect(
      buildProfile(registry, BuilderBedsApp, {
        components: { beds: { 'a.b': true } },
      }),
    ).rejects.toThrow(/letters, digits/);
  });
});

@Component({ className: 'MigrateBedClient' })
class MigrateBedClient extends ComponentBase {
  @Component.UseVariables(BedVariables)
  declare values: BedVariables;
}

/* 1.x took one client, in a slot of the same name */
@App({ className: 'MigrateBedsApp' })
class MigrateBedsApp extends AppBase {
  @App.UseComponent({ uri: MigrateBedClient.uri, multiple: true })
  declare beds: Record<string, MigrateBedClient>;

  @App.MigrateProfile()
  static migrateProfile(m: ProfileMigration) {
    if (m.profile?.has('components/beds'))
      m.profile.move('components/beds', 'components/beds[bed1]');
    return m.values;
  }
}

describe('A profile of one component moved into a multiple slot', () => {
  let end: () => void;

  before(async () => {
    end = ExtensionRegistry.use(new ExtensionRegistry());
    await ExtensionRegistry.registerClass(MigrateBedClient as any);
    await ExtensionRegistry.registerClass(MigrateBedsApp as any);
  });

  after(() => end());

  it("should be moved into an entry by the app's migrateProfile", async () => {
    const r = await migrateProfileTo({
      id: 'g',
      displayName: 'G',
      appUri: (MigrateBedsApp as any).uri,
      writtenWith: '1.0.0',
      components: {
        beds: { uri: MigrateBedClient.uri, values: { port: 2576 } },
      },
    } as unknown as Profile);
    expect(r.issues).toEqual([]);
    expect(Object.keys(r.profile.components!)).toEqual(['beds[bed1]']);
    expect(r.profile.components!['beds[bed1]'].values).toEqual({
      port: 2576,
    });
    expect(
      materializeMetadataSilent(r.profile, {
        returnUndefinedComponentsAsAbstract: true,
      }).result,
    ).toBe(true);
  });
});
