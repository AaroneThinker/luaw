const relative = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });

const STEPS: [Intl.RelativeTimeFormatUnit, number][] = [
  ['day', 86_400_000],
  ['hour', 3_600_000],
  ['minute', 60_000],
];

/** "3 days ago", "2 hours ago", "just now". */
export function timeAgo(when: string | Date, now: Date = new Date()): string {
  const ms = now.getTime() - new Date(when).getTime();
  for (const [unit, size] of STEPS) {
    if (Math.abs(ms) >= size)
      return relative.format(-Math.floor(ms / size), unit);
  }
  return 'just now';
}

const dateFormat = new Intl.DateTimeFormat('en-GB', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

/** "Wednesday, 23 December 2026". */
export function longDate(when: Date = new Date()): string {
  return dateFormat.format(when);
}

const dateTimeFormat = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

/** "22 Dec 2026, 14:05". */
export function dateTime(when: string | Date): string {
  return dateTimeFormat.format(new Date(when));
}

const timeFormat = new Intl.DateTimeFormat('en-GB', {
  hour: '2-digit',
  minute: '2-digit',
});

/** "14:05". */
export function clockTime(when: string | Date): string {
  return timeFormat.format(new Date(when));
}

/** A YYYY-MM-DD business date as local midnight, so it never shifts a day. */
function calendarDate(date: string): Date {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d);
}

const dayFormat = new Intl.DateTimeFormat('en-GB', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
});

/** "Tue 22 Dec", from a YYYY-MM-DD business date. */
export function shortDay(date: string): string {
  return dayFormat.format(calendarDate(date));
}

const dayYearFormat = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

/** "22 Dec 2026", from a YYYY-MM-DD business date. */
export function dayWithYear(date: string): string {
  return dayYearFormat.format(calendarDate(date));
}
