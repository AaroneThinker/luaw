/**
 * How amounts arrive in requests: a plain string of digits with up to 2
 * decimals, no commas ("50000", "12.50"). The apps strip the commas they
 * show before sending. Whether the decimals suit the currency is checked
 * later with Money.isValidAmount.
 */
export const AMOUNT_PATTERN = /^\d{1,16}(\.\d{1,2})?$/;

export const amountMessage = (field: string) =>
  `${field} must be a plain amount like "50000" or "12.50" (no commas; the app strips them)`;
