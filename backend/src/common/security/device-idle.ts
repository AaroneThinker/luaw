/**
 * Sessions on a device lock when it has made no request for the idle limit
 * (DEVICE_IDLE_MINUTES): the app must unlock with the PIN or fingerprint.
 */
export function isIdle(
  lastSeenAt: Date | null,
  idleMinutes: number,
  now = new Date(),
) {
  return (
    !lastSeenAt || now.getTime() - lastSeenAt.getTime() > idleMinutes * 60_000
  );
}

export const idleMessage = (idleMinutes: number) =>
  `Locked after ${idleMinutes} minutes without use. Unlock with your PIN or fingerprint.`;
