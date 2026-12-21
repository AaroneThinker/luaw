import { BadRequestException } from '@nestjs/common';
import { businessDay, businessDayOf } from '../../common/time/business-day.js';

/** A run of business days, both ends included, as UTC instants [start, end). */
export interface Period {
  from: string;
  to: string;
  start: Date;
  end: Date;
  /** Every date in the period, YYYY-MM-DD, in order. */
  days: string[];
}

/** The date `n` days after a YYYY-MM-DD date (n may be negative). */
export function addDays(date: string, n: number): string {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/** False for dates like 2026-02-30 that the pattern lets through. */
function isRealDate(date: string): boolean {
  return addDays(date, 0) === date;
}

/**
 * The business days from `from` to `to`, both included. Left out, `to` is
 * today and `from` is 29 days before it (30 days in all).
 */
export function period(
  query: { from?: string; to?: string },
  timeZone: string,
  maxDays: number,
): Period {
  const to = query.to ?? businessDay(new Date(), timeZone).date;
  const from = query.from ?? addDays(to, -29);
  for (const [name, value] of [
    ['from', from],
    ['to', to],
  ]) {
    if (!isRealDate(value)) {
      throw new BadRequestException(`${name} is not a real date`);
    }
  }
  if (from > to) {
    throw new BadRequestException('from must be on or before to');
  }
  const days: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) {
    days.push(d);
    if (days.length > maxDays) {
      throw new BadRequestException(
        `Ask for at most ${maxDays} days at a time`,
      );
    }
  }
  return {
    from,
    to,
    start: businessDayOf(from, timeZone).start,
    end: businessDayOf(to, timeZone).end,
    days,
  };
}

/** A calendar month in the business time zone: YYYY-MM to [start, end). */
export function monthPeriod(month: string, timeZone: string) {
  const [y, m] = month.split('-').map(Number);
  const first = `${month}-01`;
  const next = new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10);
  return {
    month,
    from: first,
    to: addDays(next, -1),
    start: businessDayOf(first, timeZone).start,
    end: businessDayOf(next, timeZone).start,
  };
}

/**
 * Turns instants into business dates. Keeps one formatter, since reports
 * convert thousands of times in one go.
 */
export function dateInZone(timeZone: string) {
  const format = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return (at: Date) => format.format(at);
}

/** A YYYY-MM-DD business date as a DATE column stores it. */
export const asDbDate = (date: string) => new Date(`${date}T00:00:00.000Z`);
export const toDateString = (date: Date) => date.toISOString().slice(0, 10);
