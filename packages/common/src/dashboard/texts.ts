import {
  isTextByLanguage,
  type LocalizedText,
} from '../registry/localized-text.js';
import { DASHBOARD_LIMITS } from './limits.js';

/**
 * Whether a value is a short text a worker tells - a hint, an action's
 * message: each language's its length, all of them an item's
 */
export function isShortText(v: unknown): v is LocalizedText {
  if (typeof v === 'string') return v.length <= DASHBOARD_LIMITS.hintLength;
  return (
    isTextByLanguage(v) &&
    Object.values(v).every(t => t.length <= DASHBOARD_LIMITS.hintLength) &&
    JSON.stringify(v).length <= DASHBOARD_LIMITS.itemBytes
  );
}

/** A text by language copied: changed by the app later, what was written stays */
export function copyText(text: LocalizedText): LocalizedText {
  return typeof text === 'string' ? text : { ...text };
}
