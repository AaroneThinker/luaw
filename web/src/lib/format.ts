/**
 * Number formatting for every screen in the web app.
 *
 * Rule: any number shown to a person separates thousands with commas
 * (350,000 · 1,234.50 · 2,418 savers). Identifiers are NOT numbers and are
 * shown exactly as they are: account and customer numbers, receipt numbers,
 * phone numbers, national IDs, PINs and codes, years and dates.
 *
 * Amounts arrive from the API as strings ("350000"), so they are grouped as
 * text and never pass through a JS number (which loses precision above
 * about 9 quadrillion). The API also sends a ready `...Formatted` copy of
 * each amount; either gives the same result.
 */

const GROUP = /\B(?=(\d{3})+(?!\d))/g;
const DECIMAL = /^-?\d+(\.\d+)?$/;

/**
 * 350000 -> "350,000", "1234567.50" -> "1,234,567.50", 2418 -> "2,418".
 * `decimals` fixes the decimals of a JS number (counts, percentages);
 * strings from the API already carry their currency's decimals and are
 * only grouped. Anything that isn't a plain number is returned unchanged.
 */
export function formatNumber(
  value: string | number | bigint,
  decimals?: number,
): string {
  const text =
    typeof value === 'number'
      ? Number.isFinite(value)
        ? decimals === undefined
          ? String(value)
          : value.toFixed(decimals)
        : String(value)
      : String(value).trim();
  if (!DECIMAL.test(text)) return String(value);

  const negative = text.startsWith('-');
  const [whole, fraction] = (negative ? text.slice(1) : text).split('.');
  const grouped = whole.replace(GROUP, ',');
  return `${negative ? '-' : ''}${grouped}${fraction === undefined ? '' : `.${fraction}`}`;
}

/** "350000", "UGX" -> "UGX 350,000". */
export function formatAmount(amount: string, currency: string): string {
  return `${currency} ${formatNumber(amount)}`;
}

/**
 * Re-formats an amount box on every keystroke, so the person sees commas as
 * they type: "3500" -> "3,500", "1234.5" -> "1,234.5". Keeps digits and, for
 * currencies with decimals, one point and at most `decimals` digits after it.
 */
export function formatAmountInput(input: string, decimals: number): string {
  let cleaned = input.replace(/[^\d.]/g, '');
  const point = cleaned.indexOf('.');
  let fraction: string | undefined;
  if (point >= 0) {
    fraction =
      decimals > 0
        ? cleaned
            .slice(point + 1)
            .replace(/\./g, '')
            .slice(0, decimals)
        : undefined;
    cleaned = cleaned.slice(0, point);
  }
  const whole = cleaned.replace(/^0+(?=\d)/, '');
  if (whole === '' && fraction === undefined) return '';
  const grouped = (whole === '' ? '0' : whole).replace(GROUP, ',');
  return fraction === undefined ? grouped : `${grouped}.${fraction}`;
}

/**
 * Turns what was typed back into the plain string the API takes:
 * "350,000" -> "350000". Returns null when it isn't a positive amount with
 * at most `decimals` decimals.
 */
export function parseAmountInput(
  input: string,
  decimals: number,
): string | null {
  const plain = input.replace(/[,\s]/g, '');
  const pattern =
    decimals > 0 ? new RegExp(`^\\d+(\\.\\d{1,${decimals}})?$`) : /^\d+$/;
  if (!pattern.test(plain)) return null;
  const [whole, fraction] = plain.split('.');
  const normalized = `${whole.replace(/^0+(?=\d)/, '')}${fraction ? `.${fraction}` : ''}`;
  return /[1-9]/.test(normalized) ? normalized : null;
}
