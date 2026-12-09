/**
 * The entries of a `multiple` slot: one component each, kept in a profile's
 * `components` under the slot's name and the entry's key -
 * `hl7Clients[bed1]`. An entry key is letters, digits, `_` and `-`: no `/`
 * or `.`, which join a component's path and the keys of a form.
 */
export const SLOT_ENTRY_KEY_PATTERN = /^[A-Za-z0-9_-]+$/;

/** Whether a key may name an entry of a `multiple` slot */
export function isSlotEntryKey(entry: string): boolean {
  return SLOT_ENTRY_KEY_PATTERN.test(entry);
}

/**
 * The key an entry of a `multiple` slot is kept by in a profile's
 * `components`: `slotEntryKey('hl7Clients', 'bed1')` is `hl7Clients[bed1]`
 */
export function slotEntryKey(slot: string, entry: string): string {
  if (!isSlotEntryKey(entry))
    throw new TypeError(
      `"${entry}" cannot name an entry of "${slot}": letters, digits, "_" and "-" only`,
    );
  return `${slot}[${entry}]`;
}

/**
 * A key of a profile's `components`, read: its slot, and the entry's key
 * for an entry of a `multiple` slot - `{ slot: 'hl7Clients', entry: 'bed1' }`
 * for `hl7Clients[bed1]`, `{ slot: 'device' }` for `device`. An entry key
 * not of letters, digits, `_` and `-` is read as no entry: the whole key
 * its slot.
 */
export function parseSlotKey(key: string): { slot: string; entry?: string } {
  const m = /^([^[\]]+)\[([^[\]]+)]$/.exec(key);
  if (m && isSlotEntryKey(m[2])) return { slot: m[1], entry: m[2] };
  return { slot: key };
}

/**
 * A new key for an entry of a `multiple` slot, none of `components` has:
 * short and random, so an entry added after one removed does not take its
 * key, nor its logs and dashboards. Its user never sees it: an entry is
 * shown by its `label`.
 */
export function newSlotEntryKey(
  slot: string,
  components?: Record<string, unknown>,
): string {
  for (;;) {
    const key = randomKey();
    if (!components?.[slotEntryKey(slot, key)]) return key;
  }
}

const KEY_CHARS = 'abcdefghijklmnopqrstuvwxyz0123456789';

/** Eight characters, a letter first */
function randomKey(): string {
  const bytes = new Uint8Array(8);
  if (globalThis.crypto?.getRandomValues)
    globalThis.crypto.getRandomValues(bytes);
  else
    for (let i = 0; i < bytes.length; i++)
      bytes[i] = Math.floor(Math.random() * 256);
  let key = '';
  for (let i = 0; i < bytes.length; i++)
    key += KEY_CHARS[bytes[i] % (i === 0 ? 26 : KEY_CHARS.length)];
  return key;
}
