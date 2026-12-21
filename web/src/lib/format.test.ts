import { describe, expect, it } from 'vitest';
import {
  formatAmount,
  formatAmountInput,
  formatNumber,
  parseAmountInput,
} from './format';

describe('formatNumber', () => {
  it.each([
    ['350000', '350,000'],
    ['1234567.50', '1,234,567.50'],
    ['999', '999'],
    ['1000', '1,000'],
    ['0.00', '0.00'],
    ['-2500000', '-2,500,000'],
    ['9999999999999999.99', '9,999,999,999,999,999.99'],
  ])('groups the API amount %s as %s', (input, expected) => {
    expect(formatNumber(input)).toBe(expected);
  });

  it('formats JS numbers and bigints too', () => {
    expect(formatNumber(2418)).toBe('2,418');
    expect(formatNumber(12.5, 2)).toBe('12.50');
    expect(formatNumber(1234567n)).toBe('1,234,567');
  });

  it('leaves anything that is not a plain number alone', () => {
    expect(formatNumber('UGX-482910375')).toBe('UGX-482910375');
    expect(formatNumber('+256700123456')).toBe('+256700123456');
    expect(formatNumber(Number.NaN)).toBe('NaN');
  });
});

describe('formatAmount', () => {
  it('puts the currency in front', () => {
    expect(formatAmount('350000', 'UGX')).toBe('UGX 350,000');
    expect(formatAmount('1234.50', 'USD')).toBe('USD 1,234.50');
  });
});

describe('formatAmountInput', () => {
  it.each([
    ['3500', 0, '3,500'],
    ['3,5000', 0, '35,000'],
    ['1234.5', 2, '1,234.5'],
    ['1234.567', 2, '1,234.56'],
    ['12.3.4', 2, '12.34'],
    ['5000.', 2, '5,000.'],
    ['5000.5', 0, '5,000'],
    ['UGX 7000', 0, '7,000'],
    ['007', 0, '7'],
    ['.5', 2, '0.5'],
    ['', 0, ''],
  ])('shows %s typed (decimals %i) as %s', (input, decimals, expected) => {
    expect(formatAmountInput(input, decimals)).toBe(expected);
  });
});

describe('parseAmountInput', () => {
  it.each([
    ['350,000', 0, '350000'],
    ['1,234.50', 2, '1234.50'],
    ['007', 0, '7'],
  ])('reads %s as %s', (input, decimals, expected) => {
    expect(parseAmountInput(input, decimals)).toBe(expected);
  });

  it.each([
    ['0', 0],
    ['0.00', 2],
    ['12.5', 0],
    ['12.345', 2],
    ['-5', 0],
    ['abc', 0],
    ['', 0],
  ])('refuses %s (decimals %i)', (input, decimals) => {
    expect(parseAmountInput(input, decimals)).toBeNull();
  });
});
