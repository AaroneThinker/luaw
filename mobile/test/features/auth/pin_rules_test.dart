import 'package:flutter_test/flutter_test.dart';
import 'package:luaw/features/auth/pin_rules.dart';

void main() {
  test('only 6 digits make a PIN', () {
    expect(pinPattern.hasMatch('482915'), isTrue);
    expect(pinPattern.hasMatch('48291'), isFalse);
    expect(pinPattern.hasMatch('4829150'), isFalse);
    expect(pinPattern.hasMatch('48a915'), isFalse);
  });

  test('refuses the same PINs as the API', () {
    expect(weakPinReason('000000'), 'it is one digit repeated');
    expect(weakPinReason('123456'), 'it is a straight run of digits');
    expect(weakPinReason('987654'), 'it is a straight run of digits');
    expect(weakPinReason('121212'), 'it repeats a short pattern');
    expect(weakPinReason('123123'), 'it repeats a short pattern');
    expect(
      weakPinReason('111222', phone: '+256 700 111222'),
      'it is part of your phone number',
    );
  });

  test('accepts a PIN that is hard to guess', () {
    expect(weakPinReason('482915'), isNull);
    expect(weakPinReason('482915', phone: '+256700111222'), isNull);
    expect(weakPinReason('135790'), isNull);
  });
}
