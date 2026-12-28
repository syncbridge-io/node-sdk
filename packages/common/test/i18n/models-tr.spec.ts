import {
  type ApiDocument,
  ApiDocumentFactory,
  EnumType,
  extractTranslations,
  type TranslationBundle,
} from '@opra/common';
import { expect } from 'expect';
import { HostPermission } from '../../src/host-link/host-permissions.js';
import { MODEL_TRANSLATIONS } from '../../src/i18n.js';
import * as models from '../../src/models/index.js';

/*
 * A new description without its Turkish fails here, and so does a Turkish
 * text whose model, field or value is gone
 */
describe('i18n: the models in Turkish', () => {
  let document: ApiDocument;

  before(async () => {
    document = await ApiDocumentFactory.createDocument({
      types: [...Object.values(models)],
      /* As the engine takes them: Opra's type holds them as they are */
      translations: {
        en: {},
        tr: { types: MODEL_TRANSLATIONS.tr satisfies TranslationBundle },
      },
    });
  });

  /** Each text by its place, such as `Profile.fields.id.description` */
  const placesOf = (bundle: object, at: string[] = []): [string, string][] =>
    Object.entries(bundle).flatMap(([key, value]): [string, string][] =>
      typeof value === 'string'
        ? value
          ? [[at.concat(key).join('.'), value]]
          : []
        : placesOf(value, at.concat(key)),
    );

  const english = () => {
    const bundle = extractTranslations(document).bundle;
    const places = placesOf(bundle.types as TranslationBundle);
    /* Opra looks a value's text up, but does not gather it */
    for (const type of document.types.values())
      if (type instanceof EnumType)
        for (const [value, { description }] of Object.entries(type.attributes))
          if (description)
            places.push([
              `${type.name}.values.${value}.description`,
              description,
            ]);
    return places;
  };

  /** Its English is the engine's own: its values alone are known here */
  const { HostPermission: hostPermission, ...ofModels } = MODEL_TRANSLATIONS.tr;

  it('Should each description have its Turkish, and no other be there', () => {
    const written = english();
    expect(written.length).toBeGreaterThan(200);
    expect(
      placesOf(ofModels)
        .map(([place]) => place)
        .sort(),
    ).toEqual(written.map(([place]) => place).sort());
  });

  it('Should each permission of a host have its Turkish', () => {
    expect(hostPermission.description).toBeTruthy();
    expect(Object.keys(hostPermission.values!).sort()).toEqual(
      Object.values(HostPermission).sort(),
    );
  });

  it('Should the code words of a text be kept as they are', () => {
    const turkish = new Map(placesOf(ofModels));
    /* What is quoted, an example, an address, a path, a time */
    const words = (text = '') =>
      [
        ...new Set(
          text.match(
            /`[^`\n]+`|\{ .+ \}|https?:[^\s)]+|<\w+>:<\w+>|@syncbridge\/[\w:]+|docs\/[\w/.]+|plugins\.<name>|\d{4}-\d\d-\d\dT[\d:+]+/g,
          ),
        ),
      ].sort();
    for (const [place, text] of english())
      expect([place, words(turkish.get(place))]).toEqual([place, words(text)]);
  });

  it('Should no word that is not Turkish take a Turkish suffix', () => {
    const suffixed = placesOf(MODEL_TRANSLATIONS.tr).filter(([, text]) =>
      /[\p{L}\d`]['’]\p{L}/u.test(text),
    );
    expect(suffixed).toEqual([]);
  });

  it('Should a document tell them as Turkish is asked for', () => {
    const told = (lang?: string) => (document.export({ lang }) as any).types;
    const { Profile, ServiceStatus } = told('tr');
    expect(Profile.description).toMatch(/^Bir dağıtımın yapılandırması/);
    expect(Profile.fields.description.description).toMatch(/^Dağıtımı/);
    expect(ServiceStatus.attributes.stopped.description).toBe('Çalışmıyor.');
    for (const lang of [undefined, 'en'])
      expect(told(lang).Profile.description).toMatch(/^The configuration/);
  });
});
