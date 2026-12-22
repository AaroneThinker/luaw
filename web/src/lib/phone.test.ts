import { toInternationalPhone } from './phone';

describe('toInternationalPhone', () => {
  it.each([
    ['0772123456', '+256772123456'],
    ['0772 123 456', '+256772123456'],
    ['772123456', '+256772123456'],
    ['256772123456', '+256772123456'],
    ['+256 772-123-456', '+256772123456'],
    ['00256772123456', '+256772123456'],
    ['+44 7700 900123', '+447700900123'],
  ])('%s -> %s', (input, expected) => {
    expect(toInternationalPhone(input)).toBe(expected);
  });

  it.each(['', '   ', '07721', 'call me', '+0772123456', '+1234567890123456'])(
    'rejects %j',
    (input) => {
      expect(toInternationalPhone(input)).toBeNull();
    },
  );
});
