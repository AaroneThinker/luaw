/** What the log shows, and what is kept, in place of a one-time code SMS. */
export const HIDDEN_BODY = '[one-time code, hidden]';

/** True for deliveries queued with `sensitive` (one-time codes). */
export function isSensitive(data: unknown): boolean {
  return (
    typeof data === 'object' &&
    data !== null &&
    (data as Record<string, unknown>).sensitive === true
  );
}
