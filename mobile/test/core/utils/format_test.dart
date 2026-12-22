import 'package:flutter_test/flutter_test.dart';
import 'package:luaw/core/utils/format.dart';

void main() {
  group('formatNumber', () {
    const cases = {
      '350000': '350,000',
      '1234567.50': '1,234,567.50',
      '999': '999',
      '1000': '1,000',
      '0.00': '0.00',
      '-2500000': '-2,500,000',
      '9999999999999999.99': '9,999,999,999,999,999.99',
    };
    cases.forEach((input, expected) {
      test('groups the API amount $input as $expected', () {
        expect(formatNumber(input), expected);
      });
    });

    test('formats ints, BigInts and doubles too', () {
      expect(formatNumber(2418), '2,418');
      expect(formatNumber(12.5, decimals: 2), '12.50');
      expect(formatNumber(BigInt.parse('1234567')), '1,234,567');
    });

    test('leaves anything that is not a plain number alone', () {
      expect(formatNumber('UGX-482910375'), 'UGX-482910375');
      expect(formatNumber('+256700123456'), '+256700123456');
    });
  });

  test('formatAmount puts the currency in front', () {
    expect(formatAmount('350000', 'UGX'), 'UGX 350,000');
    expect(formatAmount('1234.50', 'USD'), 'USD 1,234.50');
  });

  group('formatAmountInput', () {
    const cases = [
      ('3500', 0, '3,500'),
      ('3,5000', 0, '35,000'),
      ('1234.5', 2, '1,234.5'),
      ('1234.567', 2, '1,234.56'),
      ('12.3.4', 2, '12.34'),
      ('5000.', 2, '5,000.'),
      ('5000.5', 0, '5,000'),
      ('UGX 7000', 0, '7,000'),
      ('007', 0, '7'),
      ('.5', 2, '0.5'),
      ('', 0, ''),
    ];
    for (final (input, decimals, expected) in cases) {
      test('shows "$input" typed (decimals $decimals) as "$expected"', () {
        expect(formatAmountInput(input, decimals), expected);
      });
    }
  });

  group('parseAmountInput', () {
    test('reads typed amounts back without commas', () {
      expect(parseAmountInput('350,000', 0), '350000');
      expect(parseAmountInput('1,234.50', 2), '1234.50');
      expect(parseAmountInput('007', 0), '7');
    });

    const refused = [
      ('0', 0),
      ('0.00', 2),
      ('12.5', 0),
      ('12.345', 2),
      ('-5', 0),
      ('abc', 0),
      ('', 0),
    ];
    for (final (input, decimals) in refused) {
      test('refuses "$input" (decimals $decimals)', () {
        expect(parseAmountInput(input, decimals), isNull);
      });
    }
  });
}
