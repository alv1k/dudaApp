import { formatDate, parseDate } from '../dateFormat';

describe('dateFormat', () => {
  test('parseDate returns null for empty and invalid values', () => {
    expect(parseDate(null)).toBeNull();
    expect(parseDate(undefined)).toBeNull();
    expect(parseDate('')).toBeNull();
    expect(parseDate('not-a-date')).toBeNull();
  });

  test('parseDate parses date-only string as local calendar day', () => {
    const date = parseDate('2026-10-31');
    expect(date).not.toBeNull();
    expect(date!.getFullYear()).toBe(2026);
    expect(date!.getMonth()).toBe(9);
    expect(date!.getDate()).toBe(31);
  });

  test('parseDate treats server timestamp without timezone as UTC', () => {
    const date = parseDate('2026-10-31 12:30:00');
    expect(date).not.toBeNull();
    expect(date!.toISOString()).toBe('2026-10-31T12:30:00.000Z');
  });

  test('formatDate formats Russian short month', () => {
    const date = new Date(2026, 9, 31, 12, 0, 0);
    expect(formatDate(date)).toBe('31 окт. 2026');
  });

  test('formatDate handles empty value', () => {
    expect(formatDate(null)).toBe('');
  });
});
