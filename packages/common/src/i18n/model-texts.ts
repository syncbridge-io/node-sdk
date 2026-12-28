type Texts = Record<string, { description: string }>;

/**
 * The texts of a model or an enum in another language, by the place each
 * has in an API document. A type, not an interface: it is taken as Opra's
 * `TranslationBundle` as it is
 */
export type ModelTexts = {
  description: string;
  /** A model's fields, by name */
  fields?: Texts;
  /** An enum's values, by the value itself: `serial-port:connect` */
  values?: Texts;
};

const textsOf = (texts: Record<string, string>): Texts =>
  Object.fromEntries(
    Object.entries(texts).map(([name, description]) => [name, { description }]),
  );

/** A model's own text, and its fields' */
export const model = (
  description: string,
  fields?: Record<string, string>,
): ModelTexts =>
  fields ? { description, fields: textsOf(fields) } : { description };

/** An enum's own text, and its values' */
export const enumeration = (
  description: string,
  values?: Record<string, string>,
): ModelTexts =>
  values ? { description, values: textsOf(values) } : { description };
