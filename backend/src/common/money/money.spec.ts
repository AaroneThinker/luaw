import { Money } from './money.js';

describe('Money', () => {
  it('adds without float errors', () => {
    expect(Money.of('0.1').plus('0.2').toString()).toBe('0.3');
  });

  it('formats UGX with no decimals and USD with two', () => {
    expect(Money.toApi(Money.of('350000'), 0)).toBe('350000');
    expect(Money.toApi(Money.of('12.5'), 2)).toBe('12.50');
  });

  it('separates thousands with commas for display', () => {
    expect(Money.format(Money.of('350000'), 0)).toBe('350,000');
    expect(Money.format(Money.of('1234567.5'), 2)).toBe('1,234,567.50');
    expect(Money.format(Money.of('999'), 0)).toBe('999');
    expect(Money.format(Money.of('1000'), 0)).toBe('1,000');
    expect(Money.format(Money.of('0'), 2)).toBe('0.00');
    expect(Money.format(Money.of('-2500000'), 0)).toBe('-2,500,000');
  });

  it('rejects zero, negative and over-precise amounts', () => {
    expect(Money.isValidAmount(Money.of('0'), 2)).toBe(false);
    expect(Money.isValidAmount(Money.of('-5'), 2)).toBe(false);
    expect(Money.isValidAmount(Money.of('100.5'), 0)).toBe(false);
    expect(Money.isValidAmount(Money.of('100.50'), 2)).toBe(true);
  });
});
