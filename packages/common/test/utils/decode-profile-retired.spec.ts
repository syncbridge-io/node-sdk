import { expect } from 'expect';
import {
  App,
  AppBase,
  decodeProfileSilent,
  encodeProfileSilent,
  ExtensionRegistry,
} from '../../src/index.js';

@App({ displayName: 'Retired' })
class RetiredApp extends AppBase {}

describe('A setting a profile no longer has', () => {
  before(() => ExtensionRegistry.registerClass(RetiredApp));

  it('should be left out of a profile saved with it, with nothing refused', () => {
    const saved: any = {
      id: 'retired',
      displayName: 'Retired',
      appUri: (RetiredApp as any).uri,
      /* `dashboard`: until common 2.43 */
      settings: { autostart: true, dashboard: { hidden: ['ops/beds'] } },
    };
    for (const read of [decodeProfileSilent, encodeProfileSilent]) {
      const r = read(structuredClone(saved));
      expect(r.issues || []).toEqual([]);
      if (!r.result) throw new Error('Refused');
      expect(r.profile.settings).toMatchObject({ autostart: true });
      expect(r.profile.settings).not.toHaveProperty('dashboard');
    }
  });
});
