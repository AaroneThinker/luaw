/**
 * The business day an instant falls in, in the organisation's time zone
 * (BUSINESS_TIMEZONE, e.g. Africa/Kampala). Daily collection limits and
 * end-of-day summaries count from local midnight to local midnight, not UTC.
 */
export function businessDay(
  at: Date,
  timeZone: string,
): { date: string; start: Date; end: Date } {
  // en-CA formats as YYYY-MM-DD.
  const date = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(at);
  return businessDayOf(date, timeZone);
}

/** The business day for a date written YYYY-MM-DD. */
export function businessDayOf(
  date: string,
  timeZone: string,
): { date: string; start: Date; end: Date } {
  const [y, m, d] = date.split('-').map(Number);
  return {
    date,
    start: localMidnight(y, m, d, timeZone),
    end: localMidnight(y, m, d + 1, timeZone), // Date.UTC rolls the month over
  };
}

/** The UTC instant of 00:00 on y-m-d in the time zone. */
function localMidnight(y: number, m: number, d: number, timeZone: string) {
  const asIfUtc = Date.UTC(y, m - 1, d);
  let instant = asIfUtc - offsetMs(new Date(asIfUtc), timeZone);
  // Around a daylight-saving change the offset at midnight can differ from
  // the first guess; one correction settles it.
  const corrected = asIfUtc - offsetMs(new Date(instant), timeZone);
  if (corrected !== instant) instant = corrected;
  return new Date(instant);
}

/** How far the zone's wall clock is ahead of UTC at that instant, in ms. */
function offsetMs(instant: Date, timeZone: string): number {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    })
      .formatToParts(instant)
      .map((p) => [p.type, p.value]),
  );
  const wallClockAsUtc = Date.UTC(
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day),
    Number(parts.hour),
    Number(parts.minute),
    Number(parts.second),
  );
  return wallClockAsUtc - Math.floor(instant.getTime() / 1000) * 1000;
}
