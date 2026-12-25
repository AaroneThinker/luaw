import 'package:flutter_test/flutter_test.dart';
import 'package:luaw/core/utils/phone.dart';

void main() {
  test('a local number gets the country code', () {
    expect(normalizePhone('0700 123 456'), '+256700123456');
    expect(normalizePhone('0700-123-456'), '+256700123456');
    expect(normalizePhone('700123456'), '+256700123456');
  });

  test('international forms are kept', () {
    expect(normalizePhone('+256 700 123456'), '+256700123456');
    expect(normalizePhone('256700123456'), '+256700123456');
    expect(normalizePhone('00254712345678'), '+254712345678');
    expect(normalizePhone('+254 712 345678'), '+254712345678');
  });

  test('what cannot be a phone number is refused', () {
    expect(normalizePhone(''), isNull);
    expect(normalizePhone('0700 12A 456'), isNull);
    expect(normalizePhone('12345'), isNull);
    expect(normalizePhone('+0700123456'), isNull);
    expect(normalizePhone('+2567001234567890'), isNull);
  });
}
