/** Uganda: local numbers like 0772 123 456 get this country code. */
export const DEFAULT_COUNTRY_CODE = '256';

/**
 * Turns what staff type into the international format the API takes:
 * "0772 123 456" -> "+256772123456", "256772123456" -> "+256772123456",
 * "+44 7700 900123" -> "+447700900123". Returns null when it can't be a
 * phone number.
 */
export function toInternationalPhone(
  input: string,
  countryCode: string = DEFAULT_COUNTRY_CODE,
): string | null {
  const trimmed = input.trim();
  if (trimmed === '') return null;
  if (/[^\d\s+()-]/.test(trimmed)) return null;
  const plus = trimmed.startsWith('+');
  const digits = trimmed.replace(/\D/g, '');
  let full: string;
  if (plus) full = digits;
  else if (digits.startsWith('00')) full = digits.slice(2);
  else if (digits.startsWith('0')) full = countryCode + digits.slice(1);
  else if (digits.startsWith(countryCode)) full = digits;
  else full = countryCode + digits;
  return /^[1-9]\d{7,14}$/.test(full) ? `+${full}` : null;
}
