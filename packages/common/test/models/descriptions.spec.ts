import { expect } from 'expect';
import { initializeModelsDocument } from '../../src/models-document.js';

/* The engine's API reference shows them to whoever uses the API */
describe('models: descriptions', () => {
  it('Should every model, enum and field have one', async () => {
    const { types = {} } = (await initializeModelsDocument()).toJSON() as {
      types?: Record<string, any>;
    };
    const without: string[] = [];
    for (const [name, type] of Object.entries(types)) {
      if (!type.description) without.push(name);
      for (const [field, def] of Object.entries<any>(type.fields ?? {}))
        if (!def.description) without.push(`${name}.${field}`);
    }
    expect(Object.keys(types)).toContain('Profile');
    expect(without).toEqual([]);
  });

  it('Should each service status tell its meaning', async () => {
    const type = (await initializeModelsDocument()).node.getEnumType(
      'ServiceStatus',
    );
    const without = Object.entries(type.attributes)
      .filter(([, info]) => !info.description)
      .map(([value]) => value);
    expect(without).toEqual([]);
  });
});
