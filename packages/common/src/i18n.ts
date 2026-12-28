/*
 * The descriptions of the models in other languages
 * (`@syncbridge/common/i18n`), for an API document that has the models in
 * it. Apart from the package's main entry: a worker does not need them
 */
import type { ModelTexts } from './i18n/model-texts.js';
import { MODELS_TR } from './i18n/models.tr.js';

export type { ModelTexts };

/**
 * By language, then by model name: what goes under `types` in Opra's
 * `translations[language]`. English is not here, it is in the models
 */
export const MODEL_TRANSLATIONS: { tr: Record<string, ModelTexts> } = {
  tr: MODELS_TR,
};
