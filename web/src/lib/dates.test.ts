import { dayWithYear, shortDay, timeAgo } from './dates';

describe('timeAgo', () => {
  const now = new Date('2026-12-23T12:00:00Z');

  it('uses the largest unit that fits', () => {
    expect(timeAgo('2026-12-20T11:00:00Z', now)).toBe('3 days ago');
    expect(timeAgo('2026-12-22T12:00:00Z', now)).toBe('yesterday');
    expect(timeAgo('2026-12-23T10:30:00Z', now)).toBe('1 hour ago');
    expect(timeAgo('2026-12-23T11:55:00Z', now)).toBe('5 minutes ago');
    expect(timeAgo('2026-12-23T11:59:30Z', now)).toBe('just now');
  });
});

describe('business dates', () => {
  it('reads YYYY-MM-DD as that calendar day', () => {
    expect(shortDay('2026-12-22')).toBe('Tue 22 Dec');
    expect(dayWithYear('2026-01-01')).toBe('1 Jan 2026');
  });
});
