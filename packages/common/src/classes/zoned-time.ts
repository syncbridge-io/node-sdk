/**
 * A time with the UTC offset it was made with. It keeps that offset end
 * to end: it is written, read and sent on with it, and never turned into
 * the reader's zone.
 *
 * - The instant and the offset are the truth; `text` is made from them.
 * - An offset that is not known is not UTC: its text ends in `Z`, while a
 *   time made on a UTC clock ends in `+00:00`.
 * - Compare and sort by `value` or {@link ZonedTime.compare}, never by text.
 * - It has no arithmetic. Work a later time out on the instant and make it
 *   again with the zone that acts, so it gets the offset of its own date:
 *   `ZonedTime.of(new Date(t.value.getTime() + ms), zone)`.
 * - Instances made in code are frozen. A subclass declares its fields
 *   (`declare readonly value: Date`) and adds none.
 * - A copy that loses the class (`{ ...t }`, `structuredClone`) is
 *   `{ value, offsetMinutes }`, and JSON is the text: make it again with
 *   {@link ZonedTime.revive}.
 */
export class ZonedTime {
  /**
   * The one form `from` takes and `text` writes:
   * `YYYY-MM-DDTHH:mm:ss[.fff](Z|±HH:MM)`
   */
  static readonly PATTERN =
    /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,3}))?(Z|[+-]\d{2}:\d{2})$/;

  /** The least offset there is, in minutes east of UTC (-12:00) */
  static readonly MIN_OFFSET = -720;
  /** The greatest offset there is, in minutes east of UTC (+14:00) */
  static readonly MAX_OFFSET = 840;

  /** The instant: the instance's own Date, not to be changed */
  declare readonly value: Date;
  /**
   * Minutes east of UTC where it was made. `null` or absent: not known.
   * A row read from a database may lack it, so it is tested with `== null`.
   */
  declare readonly offsetMinutes?: number | null;

  /**
   * @param value - The instant
   * @param offsetMinutes - Minutes east of UTC; `null` or absent: not known
   * @throws RangeError when the instant is invalid, or the offset is not
   *   whole minutes from -12:00 to +14:00
   */
  constructor(value: Date | number, offsetMinutes?: number | null) {
    const ms = typeof value === 'number' ? value : value?.getTime?.();
    if (typeof ms !== 'number' || !Number.isFinite(ms))
      throw new RangeError('ZonedTime needs a valid instant');
    if (offsetMinutes != null) checkOffset(offsetMinutes);
    this.value = new Date(ms);
    if (offsetMinutes != null) this.offsetMinutes = offsetMinutes;
    else this.offsetMinutes = null;
    wallFields(ms + (offsetMinutes ?? 0) * 60000);
    Object.freeze(this);
  }

  /** Whether the offset where it was made is known */
  get known(): boolean {
    return this.offsetMinutes != null;
  }

  /** The offset, as `+03:00`; undefined when it is not known */
  get offset(): string | undefined {
    return this.offsetMinutes == null
      ? undefined
      : offsetText(this.offsetMinutes);
  }

  /**
   * The clock where it was made, as `2026-12-04T13:00:00`, with `.fff`
   * when there are milliseconds; undefined when the offset is not known
   */
  get wallTime(): string | undefined {
    return this.offsetMinutes == null
      ? undefined
      : wallText(this.value.getTime() + this.offsetMinutes * 60000);
  }

  /**
   * As it is written and sent: `2026-12-04T13:00:00+03:00`, or the UTC
   * clock and `Z` when the offset is not known
   */
  get text(): string {
    return this.offsetMinutes == null
      ? wallText(this.value.getTime()) + 'Z'
      : this.wallTime! + this.offset!;
  }

  /**
   * The same instant on another zone's clock
   * @param zone - An IANA zone (`Europe/Berlin`) or an offset (`+01:00`)
   * @throws RangeError for a zone that is not known
   */
  toZone(zone: string): ZonedTime {
    return ZonedTime.of(this.value, zone);
  }

  /**
   * For the screen: on its own clock when the offset is known, else on
   * the viewer's. With no options, the date and the time to the second.
   */
  format(
    options?: Intl.DateTimeFormatOptions,
    locales?: string | string[],
  ): string {
    const shown: Intl.DateTimeFormatOptions = options || {
      dateStyle: 'medium',
      timeStyle: 'medium',
    };
    if (this.offsetMinutes == null)
      return new Intl.DateTimeFormat(locales, shown).format(this.value);
    try {
      return new Intl.DateTimeFormat(locales, {
        ...shown,
        timeZone: this.offset,
      }).format(this.value);
    } catch {
      /* A runtime that takes no offset as a zone: the wall clock read as
       * UTC gives the same fields, without the zone's name */
      const plain: Intl.DateTimeFormatOptions = { ...shown, timeZone: 'UTC' };
      delete plain.timeZoneName;
      if (plain.timeStyle === 'full' || plain.timeStyle === 'long')
        plain.timeStyle = 'medium';
      return new Intl.DateTimeFormat(locales, plain).format(
        this.value.getTime() + this.offsetMinutes * 60000,
      );
    }
  }

  /** The same instant; the offsets are not compared */
  equals(other: ZonedTime): boolean {
    return !!other && this.value.getTime() === other.value?.getTime();
  }

  /** {@link ZonedTime.text} */
  toString(): string {
    return this.text;
  }

  /** {@link ZonedTime.text}: JSON and the APIs carry it with its offset */
  toJSON(): string {
    return this.text;
  }

  /**
   * Reads a text of {@link ZonedTime.PATTERN}: `+03:00` gives 180, `Z`
   * an offset not known.
   * @throws TypeError for a text of another form, one with no offset, or
   *   `-00:00`; RangeError for a field out of range (`24:00`, `:60`,
   *   February 30) or an offset beyond -12:00 to +14:00
   */
  static from(text: string): ZonedTime {
    const m = typeof text === 'string' ? ZonedTime.PATTERN.exec(text) : null;
    if (!m)
      throw new TypeError(
        `"${text}" is not a time with an offset: YYYY-MM-DDTHH:mm:ss[.fff](Z|±HH:MM)`,
      );
    const [, y, mo, d, h, mi, s, frac, zone] = m;
    let offsetMinutes: number | null = null;
    if (zone !== 'Z') {
      if (zone === '-00:00')
        throw new TypeError(
          `"${text}": -00:00 is not an offset; Z is a time whose offset is not known`,
        );
      const oh = Number(zone.slice(1, 3));
      const om = Number(zone.slice(4, 6));
      if (om > 59) throw new RangeError(`"${text}": the offset is not valid`);
      offsetMinutes = (zone[0] === '-' ? -1 : 1) * (oh * 60 + om);
      if (
        offsetMinutes < ZonedTime.MIN_OFFSET ||
        offsetMinutes > ZonedTime.MAX_OFFSET
      )
        throw new RangeError(
          `"${text}": the offset is beyond -12:00 to +14:00`,
        );
    }
    const fields = [y, mo, d, h, mi, s].map(Number);
    const millis = frac ? Number(frac.padEnd(3, '0')) : 0;
    const wall = utcOf(fields, millis);
    /* Date rolls a field out of range on (February 30 is March 2): the
     * text is refused when the fields written back differ */
    const back = wallFields(wall);
    if (fields.some((f, i) => f !== back[i]))
      throw new RangeError(`"${text}" is not a valid time`);
    return new ZonedTime(wall - (offsetMinutes ?? 0) * 60000, offsetMinutes);
  }

  /**
   * An instant on a zone's clock, with that zone's offset at that instant
   * @param zone - An IANA zone (`Europe/Istanbul`) or an offset (`+03:00`).
   *   A zone whose offset then had seconds (local mean times, before
   *   about 1900) gets it to the nearest minute.
   * @throws RangeError for a zone that is not known
   */
  static of(at: Date, zone: string): ZonedTime {
    const ms = at?.getTime?.();
    if (typeof ms !== 'number' || !Number.isFinite(ms))
      throw new RangeError('ZonedTime needs a valid instant');
    return new ZonedTime(ms, offsetAt(ms, zone));
  }

  /** Now, on a zone's clock: an IANA zone or an offset */
  static now(zone: string): ZonedTime {
    return ZonedTime.of(new Date(), zone);
  }

  /** An instant whose offset is not known */
  static unknown(at: Date): ZonedTime {
    return new ZonedTime(at, null);
  }

  /** By instant: negative when `a` is earlier, 0 for the same instant */
  static compare(a: ZonedTime, b: ZonedTime): number {
    return Math.sign(a.value.getTime() - b.value.getTime());
  }

  /**
   * Makes a `ZonedTime` again from what a copy or JSON left of one: its
   * text, or `{ value, offsetMinutes }` (the value a Date, its ISO text or
   * epoch milliseconds). A `ZonedTime` is given back as it is; `null` and
   * `undefined` give `undefined`.
   * @throws TypeError for anything else
   */
  static revive(input: unknown): ZonedTime | undefined {
    if (input == null) return undefined;
    if (input instanceof ZonedTime) return input;
    if (typeof input === 'string') return ZonedTime.from(input);
    if (typeof input === 'object' && 'value' in input) {
      const { value, offsetMinutes } = input as {
        value: unknown;
        offsetMinutes?: number | null;
      };
      const at =
        value instanceof Date
          ? value
          : typeof value === 'number'
            ? new Date(value)
            : typeof value === 'string'
              ? new Date(value)
              : undefined;
      if (at) return new ZonedTime(at, offsetMinutes ?? null);
    }
    throw new TypeError('Not a ZonedTime, its text or its copy');
  }
}

const OFFSET_ZONE = /^([+-])(\d{2}):(\d{2})$/;

function checkOffset(offsetMinutes: number) {
  if (
    !Number.isInteger(offsetMinutes) ||
    offsetMinutes < ZonedTime.MIN_OFFSET ||
    offsetMinutes > ZonedTime.MAX_OFFSET
  )
    throw new RangeError(
      `${offsetMinutes} is not an offset: whole minutes from -720 to 840`,
    );
}

function pad(n: number, width = 2) {
  return String(n).padStart(width, '0');
}

function offsetText(offsetMinutes: number) {
  const abs = Math.abs(offsetMinutes);
  return (
    (offsetMinutes < 0 ? '-' : '+') +
    pad(Math.floor(abs / 60)) +
    ':' +
    pad(abs % 60)
  );
}

/**
 * The fields of a wall clock held as UTC milliseconds
 * @throws RangeError outside the years 0000 to 9999, which the text
 *   cannot write
 */
function wallFields(ms: number): number[] {
  const d = new Date(ms);
  const year = d.getUTCFullYear();
  if (!(year >= 0 && year <= 9999))
    throw new RangeError('ZonedTime takes the years 0000 to 9999');
  return [
    year,
    d.getUTCMonth() + 1,
    d.getUTCDate(),
    d.getUTCHours(),
    d.getUTCMinutes(),
    d.getUTCSeconds(),
    d.getUTCMilliseconds(),
  ];
}

function wallText(ms: number) {
  const [y, mo, d, h, mi, s, millis] = wallFields(ms);
  return (
    `${pad(y, 4)}-${pad(mo)}-${pad(d)}T${pad(h)}:${pad(mi)}:${pad(s)}` +
    (millis ? '.' + pad(millis, 3) : '')
  );
}

/** UTC milliseconds of wall fields; years 0 to 99 are not taken as 19xx */
function utcOf([y, mo, d, h, mi, s]: number[], millis: number) {
  const date = new Date(0);
  date.setUTCFullYear(y, mo - 1, d);
  date.setUTCHours(h, mi, s, millis);
  return date.getTime();
}

const formatters = new Map<string, Intl.DateTimeFormat>();

/** The offset of a zone at an instant, in whole minutes */
function offsetAt(ms: number, zone: string): number {
  const fixed = typeof zone === 'string' ? OFFSET_ZONE.exec(zone) : null;
  if (fixed) {
    const minutes =
      (fixed[1] === '-' ? -1 : 1) * (Number(fixed[2]) * 60 + Number(fixed[3]));
    if (zone === '-00:00' || Number(fixed[3]) > 59)
      throw new RangeError(`"${zone}" is not an offset`);
    checkOffset(minutes);
    return minutes;
  }
  if (typeof zone !== 'string' || !zone || zone === 'Z')
    throw new RangeError(`"${zone}" is not a time zone`);
  let formatter = formatters.get(zone);
  if (!formatter) {
    /* Throws a RangeError for a zone Intl does not know */
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: zone,
      hourCycle: 'h23',
      era: 'short',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
    });
    formatters.set(zone, formatter);
  }
  const whole = Math.floor(ms / 1000) * 1000;
  const parts: Record<string, string> = {};
  for (const part of formatter.formatToParts(whole))
    parts[part.type] = part.value;
  let year = Number(parts.year);
  if (/^B/.test(parts.era)) year = 1 - year;
  const wall = utcOf(
    [
      year,
      Number(parts.month),
      Number(parts.day),
      Number(parts.hour),
      Number(parts.minute),
      Number(parts.second),
    ],
    0,
  );
  const minutes = Math.round((wall - whole) / 60000);
  checkOffset(minutes);
  return minutes;
}
