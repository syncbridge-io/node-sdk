import { ZonedTime } from '@syncbridge/common';
import { expect } from 'expect';

describe('ZonedTime', () => {
  const instant = new Date('2026-12-04T10:00:00Z');

  describe('text', () => {
    it('should keep the offset it was made with', () => {
      const t = new ZonedTime(instant, 180);
      expect(t.known).toBe(true);
      expect(t.offset).toBe('+03:00');
      expect(t.wallTime).toBe('2026-12-04T13:00:00');
      expect(t.text).toBe('2026-12-04T13:00:00+03:00');
      expect(String(t)).toBe(t.text);
      expect(JSON.stringify({ at: t })).toBe(
        '{"at":"2026-12-04T13:00:00+03:00"}',
      );
    });

    it('should write Z for an offset not known, and +00:00 for a UTC clock', () => {
      const unknown = ZonedTime.unknown(instant);
      expect(unknown.known).toBe(false);
      expect(unknown.offset).toBeUndefined();
      expect(unknown.wallTime).toBeUndefined();
      expect(unknown.text).toBe('2026-12-04T10:00:00Z');
      expect(new ZonedTime(instant, 0).text).toBe('2026-12-04T10:00:00+00:00');
    });

    it('should write milliseconds only when there are some', () => {
      expect(
        new ZonedTime(Date.parse('2026-12-04T10:00:00.5Z'), -300).text,
      ).toBe('2026-12-04T05:00:00.500-05:00');
    });

    it('should write a quarter-hour offset and a negative one', () => {
      expect(new ZonedTime(instant, 345).text).toBe(
        '2026-12-04T15:45:00+05:45',
      );
      expect(new ZonedTime(instant, -570).text).toBe(
        '2026-12-04T00:30:00-09:30',
      );
    });

    it('should refuse an offset that is not whole minutes in range', () => {
      expect(() => new ZonedTime(instant, 841)).toThrow(RangeError);
      expect(() => new ZonedTime(instant, -721)).toThrow(RangeError);
      expect(() => new ZonedTime(instant, 1.5)).toThrow(RangeError);
      expect(() => new ZonedTime(new Date(NaN), 0)).toThrow(RangeError);
    });

    it('should treat an absent offset as not known, as a database row gives it', () => {
      const row = Object.create(ZonedTime.prototype);
      row.value = instant;
      expect(row.known).toBe(false);
      expect(row.text).toBe('2026-12-04T10:00:00Z');
      row.offsetMinutes = 120;
      expect(row.text).toBe('2026-12-04T12:00:00+02:00');
    });
  });

  describe('from', () => {
    it('should read the offset, and Z as not known', () => {
      const t = ZonedTime.from('2026-12-04T13:00:00+03:00');
      expect(t.value).toEqual(instant);
      expect(t.offsetMinutes).toBe(180);
      expect(ZonedTime.from('2026-12-04T10:00:00Z').known).toBe(false);
      expect(ZonedTime.from('2026-12-04T10:00:00+00:00').offsetMinutes).toBe(0);
      expect(ZonedTime.from('2026-12-04T15:45:00+05:45').value).toEqual(
        instant,
      );
    });

    it('should give back the text it read', () => {
      for (const text of [
        '2026-12-04T13:00:00+03:00',
        '2026-12-04T10:00:00Z',
        '2026-12-04T10:00:00+00:00',
        '2026-03-29T01:59:59.999-12:00',
        '2026-12-04T10:00:00.120+14:00',
        '0099-01-01T00:00:00Z',
      ])
        expect(ZonedTime.from(text).text).toBe(text);
      expect(ZonedTime.from('2026-12-04T10:00:00.5Z').text).toBe(
        '2026-12-04T10:00:00.500Z',
      );
    });

    it('should read a year before 100 as it is', () => {
      expect(
        ZonedTime.from('0099-01-01T00:00:00Z').value.getUTCFullYear(),
      ).toBe(99);
    });

    it('should refuse other forms', () => {
      for (const text of [
        '2026-12-04T13:00:00',
        '2026-12-04 13:00:00+03:00',
        '2026-12-04T13:00+03:00',
        '2026-12-04T13:00:00.1234+03:00',
        '2026-12-04T13:00:00UTC+03:00',
        'UTC+03:00',
        '2026-12-04T13:00:00+0300',
        '2026-12-04T13:00:00+3:00',
        '2026-12-04T13:00:00z',
      ])
        expect(() => ZonedTime.from(text)).toThrow(TypeError);
      expect(() => ZonedTime.from(undefined as any)).toThrow(TypeError);
    });

    it('should refuse -00:00', () => {
      expect(() => ZonedTime.from('2026-12-04T10:00:00-00:00')).toThrow(
        /-00:00 is not an offset/,
      );
    });

    it('should refuse a field out of range', () => {
      for (const text of [
        '2026-02-30T10:00:00Z',
        '2026-02-29T10:00:00Z',
        '2026-12-04T24:00:00Z',
        '2026-12-04T10:60:00Z',
        '2026-12-04T10:00:60Z',
        '2026-13-01T10:00:00Z',
        '2026-00-01T10:00:00Z',
        '2026-12-00T10:00:00Z',
        '2026-12-04T10:00:00+14:01',
        '2026-12-04T10:00:00-12:01',
        '2026-12-04T10:00:00+03:60',
      ])
        expect(() => ZonedTime.from(text)).toThrow(RangeError);
      expect(ZonedTime.from('2028-02-29T10:00:00Z').text).toBe(
        '2028-02-29T10:00:00Z',
      );
    });
  });

  describe('of', () => {
    it("should take a zone's offset at the instant, across a DST change", () => {
      expect(
        ZonedTime.of(new Date('2026-01-15T12:00:00Z'), 'Europe/Berlin').text,
      ).toBe('2026-01-15T13:00:00+01:00');
      expect(
        ZonedTime.of(new Date('2026-07-15T12:00:00Z'), 'Europe/Berlin').text,
      ).toBe('2026-07-15T14:00:00+02:00');
      /* The hour on either side of the change, on 29 March 2026 */
      expect(
        ZonedTime.of(new Date('2026-03-29T00:59:59Z'), 'Europe/Berlin').text,
      ).toBe('2026-03-29T01:59:59+01:00');
      expect(
        ZonedTime.of(new Date('2026-03-29T01:00:00Z'), 'Europe/Berlin').text,
      ).toBe('2026-03-29T03:00:00+02:00');
      expect(
        ZonedTime.of(new Date('2026-11-01T06:00:00Z'), 'America/New_York').text,
      ).toBe('2026-11-01T01:00:00-05:00');
    });

    it('should take odd offsets and the far ends', () => {
      expect(ZonedTime.of(instant, 'Asia/Kathmandu').offset).toBe('+05:45');
      expect(ZonedTime.of(instant, 'Pacific/Kiritimati').offset).toBe('+14:00');
      expect(ZonedTime.of(instant, 'Etc/GMT+12').offset).toBe('-12:00');
      expect(ZonedTime.of(instant, 'UTC').text).toBe(
        '2026-12-04T10:00:00+00:00',
      );
    });

    it('should take an offset as a zone', () => {
      expect(ZonedTime.of(instant, '+03:00').text).toBe(
        '2026-12-04T13:00:00+03:00',
      );
      expect(ZonedTime.of(instant, '-09:30').offsetMinutes).toBe(-570);
      expect(() => ZonedTime.of(instant, '-00:00')).toThrow(RangeError);
      expect(() => ZonedTime.of(instant, '+15:00')).toThrow(RangeError);
    });

    it('should refuse a zone that is not known', () => {
      expect(() => ZonedTime.of(instant, 'Mars/Olympus')).toThrow(RangeError);
      expect(() => ZonedTime.of(instant, 'Z')).toThrow(RangeError);
      expect(() => ZonedTime.of(instant, '')).toThrow(RangeError);
    });

    it('should keep the instant of a date whose offset had seconds', () => {
      /* Istanbul's clock was +01:56:56 (its mean time) until 1910 */
      const at = new Date('1899-06-01T00:00:00Z');
      const t = ZonedTime.of(at, 'Europe/Istanbul');
      expect(t.offset).toBe('+01:57');
      expect(t.value).toEqual(at);
      expect(ZonedTime.from(t.text).value).toEqual(at);
    });

    it('should make now on a zone', () => {
      const before = Date.now();
      const t = ZonedTime.now('Asia/Tokyo');
      expect(t.offset).toBe('+09:00');
      expect(t.value.getTime()).toBeGreaterThanOrEqual(before);
    });
  });

  describe('toZone', () => {
    it('should give the same instant on another clock', () => {
      const t = ZonedTime.from('2026-12-04T13:00:00+03:00');
      const berlin = t.toZone('Europe/Berlin');
      expect(berlin.text).toBe('2026-12-04T11:00:00+01:00');
      expect(berlin.equals(t)).toBe(true);
      expect(t.toZone('-05:00').text).toBe('2026-12-04T05:00:00-05:00');
    });
  });

  describe('compare and equals', () => {
    it('should go by the instant, not the text or the offset', () => {
      const a = ZonedTime.from('2026-12-04T13:00:00+03:00');
      const b = ZonedTime.from('2026-12-04T11:00:00+01:00');
      const c = ZonedTime.from('2026-12-04T10:00:01Z');
      expect(a.equals(b)).toBe(true);
      expect(a.equals(c)).toBe(false);
      expect(ZonedTime.compare(a, b)).toBe(0);
      expect(ZonedTime.compare(a, c)).toBe(-1);
      expect(ZonedTime.compare(c, a)).toBe(1);
      /* By text, 13:00+03:00 would come after 10:00:01Z */
      expect([c, a].sort(ZonedTime.compare)).toEqual([a, c]);
    });
  });

  describe('format', () => {
    it('should show a time on its own clock', () => {
      const t = ZonedTime.from('2026-12-04T13:00:00+03:00');
      expect(
        t.format(
          { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' },
          'en-GB',
        ),
      ).toBe('13:00');
      expect(t.format(undefined, 'en-GB')).toBe('4 Dec 2026, 13:00:00');
    });

    it('should show it on its own clock where no offset is taken as a zone', () => {
      const Original = Intl.DateTimeFormat;
      /* A runtime that refuses '+03:00' as a timeZone, as some browsers do */
      const Stub = function (locales?: any, options?: any) {
        if (/^[+-]/.test(options?.timeZone || ''))
          throw new RangeError('Invalid time zone');
        return new Original(locales, options);
      } as any;
      Intl.DateTimeFormat = Stub;
      try {
        const t = ZonedTime.from('2026-12-04T13:00:00+03:00');
        expect(
          t.format(
            { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' },
            'en-GB',
          ),
        ).toBe('13:00');
        expect(t.format({ timeStyle: 'long' }, 'en-GB')).toBe('13:00:00');
      } finally {
        Intl.DateTimeFormat = Original;
      }
    });

    it("should show one whose offset is not known on the viewer's clock", () => {
      const t = ZonedTime.unknown(instant);
      const options: Intl.DateTimeFormatOptions = {
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
      };
      expect(t.format(options, 'en-GB')).toBe(
        new Intl.DateTimeFormat('en-GB', options).format(instant),
      );
    });
  });

  describe('immutable', () => {
    it('should freeze what is made in code, and keep its own Date', () => {
      const source = new Date(instant);
      const t = new ZonedTime(source, 180);
      expect(Object.isFrozen(t)).toBe(true);
      expect(() => {
        (t as any).offsetMinutes = 0;
      }).toThrow(TypeError);
      source.setTime(0);
      expect(t.text).toBe('2026-12-04T13:00:00+03:00');
    });
  });

  describe('revive', () => {
    it('should make one again from its text or from a copy', () => {
      const t = ZonedTime.from('2026-12-04T13:00:00+03:00');
      expect(ZonedTime.revive(t)).toBe(t);
      expect(ZonedTime.revive(JSON.parse(JSON.stringify(t)))!.text).toBe(
        t.text,
      );
      expect(ZonedTime.revive({ ...t })!.text).toBe(t.text);
      expect(ZonedTime.revive(structuredClone(t))!.text).toBe(t.text);
      expect(
        ZonedTime.revive({
          value: '2026-12-04T10:00:00.000Z',
          offsetMinutes: 180,
        })!.text,
      ).toBe(t.text);
      expect(ZonedTime.revive({ value: instant.getTime() })!.known).toBe(false);
      expect(ZonedTime.revive(null)).toBeUndefined();
      expect(ZonedTime.revive(undefined)).toBeUndefined();
      expect(
        ZonedTime.revive(ZonedTime.revive('2026-12-04T10:00:00Z'))!.text,
      ).toBe('2026-12-04T10:00:00Z');
    });

    it('should refuse what is not one', () => {
      expect(() => ZonedTime.revive(42)).toThrow(TypeError);
      expect(() => ZonedTime.revive({ at: 1 })).toThrow(TypeError);
      expect(() => ZonedTime.revive({ value: 'soon' })).toThrow(RangeError);
      expect(() => ZonedTime.revive('2026-12-04T10:00:00')).toThrow(TypeError);
    });
  });
});
