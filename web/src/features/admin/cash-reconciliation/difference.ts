import { cn } from '@/lib/utils';

/** Declared less expected, as "Short 20,000", "Over 5,000" or "Balanced". */
export function differenceText(
  difference: string | null,
  formatted: string | null,
): string {
  if (difference === null || formatted === null) return '—';
  const n = Number(difference);
  if (n === 0) return 'Balanced';
  return `${n < 0 ? 'Short' : 'Over'} ${formatted.replace(/^-/, '')}`;
}

/** Red for a shortage, amber for cash over. */
export function differenceClass(difference: string | null) {
  const n = difference === null ? 0 : Number(difference);
  return cn(
    n < 0 && 'text-destructive',
    n > 0 && 'text-amber-700 dark:text-amber-300',
  );
}
