import { businessDay, businessDayOf } from './business-day.js';

describe('businessDay', () => {
  it('counts the day from midnight in Kampala (UTC+3), not UTC', () => {
    // 22:30 UTC on the 20th is 01:30 on the 21st in Kampala.
    const day = businessDay(new Date('2026-12-20T22:30:00Z'), 'Africa/Kampala');
    expect(day.date).toBe('2026-12-21');
    expect(day.start.toISOString()).toBe('2026-12-20T21:00:00.000Z');
    expect(day.end.toISOString()).toBe('2026-12-21T21:00:00.000Z');
  });

  it('gives the same day from a YYYY-MM-DD date', () => {
    const day = businessDayOf('2026-12-21', 'Africa/Kampala');
    expect(day.start.toISOString()).toBe('2026-12-20T21:00:00.000Z');
    expect(day.end.toISOString()).toBe('2026-12-21T21:00:00.000Z');
  });

  it('rolls over the end of a month', () => {
    const day = businessDay(new Date('2026-12-31T12:00:00Z'), 'Africa/Kampala');
    expect(day.date).toBe('2026-12-31');
    expect(day.end.toISOString()).toBe('2026-12-31T21:00:00.000Z');
  });

  it('handles a daylight-saving day (23 hours long)', () => {
    const day = businessDay(new Date('2026-03-29T12:00:00Z'), 'Europe/London');
    expect(day.start.toISOString()).toBe('2026-03-29T00:00:00.000Z');
    expect(day.end.toISOString()).toBe('2026-03-29T23:00:00.000Z');
  });
});
