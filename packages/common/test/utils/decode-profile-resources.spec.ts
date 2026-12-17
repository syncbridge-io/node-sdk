import { expect } from 'expect';
import {
  decodeProfile,
  ExtensionRegistry,
  ProfileResourceOptions,
} from '../../src/index.js';
import { Cmp1Component } from '../_support/cmp1.component.js';
import { Prc1App } from '../_support/prc1.app.js';

describe("A profile's resource limits", () => {
  before(async () => {
    await ExtensionRegistry.registerClass(Cmp1Component);
    await ExtensionRegistry.registerClass(Prc1App);
  });

  const profileWith = (resources: any) => ({
    id: 'worker-1',
    displayName: 'Worker 1',
    appUri: Prc1App.uri,
    values: { var1: 'val1' },
    components: { cmp1: { uri: Cmp1Component.uri, values: { var1: 'c' } } },
    settings: { resources },
  });

  it('should keep the limits given', () => {
    const decoded = decodeProfile(
      profileWith({
        nice: -19,
        cpuQuota: 150,
        memoryHigh: 268435456,
        memoryWarning: 201326592,
        memoryMax: 536870912,
        ioWeight: 10000,
        tasksMax: 32,
      }),
    );
    expect(decoded.settings!.resources).toBeInstanceOf(ProfileResourceOptions);
    expect({ ...decoded.settings!.resources }).toEqual({
      nice: -19,
      cpuQuota: 150,
      memoryHigh: 268435456,
      memoryWarning: 201326592,
      memoryMax: 536870912,
      ioWeight: 10000,
      tasksMax: 32,
    });
  });

  it('should leave a profile without them as it was', () => {
    const decoded = decodeProfile(profileWith(undefined));
    expect(decoded.settings!.resources).toBeUndefined();
    expect({ ...decodeProfile(profileWith({})).settings!.resources }).toEqual(
      {},
    );
  });

  it('should refuse a limit out of range', () => {
    for (const resources of [
      { nice: 20 },
      { nice: -20 },
      { nice: 1.5 },
      { cpuQuota: 0 },
      { cpuQuota: 50.5 },
      { memoryHigh: 0 },
      { memoryHigh: 1.5 },
      { memoryWarning: 0 },
      { memoryMax: -1 },
      { ioWeight: 0 },
      { ioWeight: 10001 },
      { ioWeight: 1.5 },
      { tasksMax: 31 },
      { tasksMax: 64.5 },
    ])
      expect(() => decodeProfile(profileWith(resources))).toThrow(
        /settings\.resources\./,
      );
  });
});
