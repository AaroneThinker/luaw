import { Prisma } from '../../generated/prisma/client.js';

/**
 * Money helpers. Amounts are Prisma.Decimal (DECIMAL(18,2) in MySQL) and go
 * over the API as strings, so no value ever passes through a JS float.
 */
export const Money = {
  zero: () => new Prisma.Decimal(0),

  of(value: string | number | Prisma.Decimal): Prisma.Decimal {
    return new Prisma.Decimal(value);
  },

  /** Formats for the API: fixed decimals for the currency, e.g. UGX -> "50000", USD -> "12.50". */
  toApi(value: Prisma.Decimal, decimalPlaces = 2): string {
    return value.toFixed(decimalPlaces);
  },

  /** True when the amount is positive and has no more decimals than the currency allows. */
  isValidAmount(value: Prisma.Decimal, decimalPlaces: number): boolean {
    return value.greaterThan(0) && value.decimalPlaces() <= decimalPlaces;
  },
};
