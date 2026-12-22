/** PINs are 6 digits. */
export const PIN_PATTERN = /^\d{6}$/;

/**
 * Why a PIN is too easy to guess, or null if it is fine. Refuses one digit
 * repeated (000000), straight runs (123456, 987654), short patterns repeated
 * (121212, 123123) and the end of the user's own phone number.
 */
export function weakPinReason(pin: string, phone?: string): string | null {
  if (/^(\d)\1+$/.test(pin)) return 'it is one digit repeated';

  const steps = new Set<number>();
  for (let i = 1; i < pin.length; i++) steps.add(+pin[i] - +pin[i - 1]);
  if (steps.size === 1 && (steps.has(1) || steps.has(-1))) {
    return 'it is a straight run of digits';
  }

  if (pin === pin.slice(0, 2).repeat(3) || pin === pin.slice(0, 3).repeat(2)) {
    return 'it repeats a short pattern';
  }

  if (phone && phone.replace(/\D/g, '').endsWith(pin)) {
    return 'it is part of your phone number';
  }
  return null;
}
