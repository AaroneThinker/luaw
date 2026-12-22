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
