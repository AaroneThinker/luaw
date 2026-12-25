import 'package:flutter_test/flutter_test.dart';
import 'package:luaw/core/utils/dates.dart';
import 'package:luaw/core/utils/money.dart';

void main() {
  group('sumAmounts', () {
    test('adds whole-number currencies exactly', () {
      expect(sumAmounts(['50000', '20000', '1'], 0), '70001');
      expect(sumAmounts([], 0), '0');
    });

    test('adds decimals without rounding errors', () {
      expect(sumAmounts(['0.10', '0.20'], 2), '0.30');
      expect(sumAmounts(['12.5', '0.05', '100'], 2), '112.55');
      expect(sumAmounts(['0.01'], 2), '0.01');
    });

    test('takes amounts too big for a double', () {
      expect(
        sumAmounts(['9999999999999999.99', '0.01'], 2),
        '10000000000000000.00',
      );
    });
  });

  test('minor units both ways', () {
    expect(toMinorUnits('12.5', 2), BigInt.from(1250));
    expect(fromMinorUnits(BigInt.from(5), 2), '0.05');
    expect(fromMinorUnits(BigInt.from(-1250), 2), '-12.50');
  });

  group('dates', () {
    final t = DateTime(2026, 12, 25, 9, 5);

    test('time and date', () {
      expect(formatTime(t), '09:05');
      expect(formatDateTime(t), '25 Dec 2026, 09:05');
    });

    test('time ago', () {
      expect(timeAgo(t, t.add(const Duration(seconds: 30))), 'just now');
      expect(timeAgo(t, t.add(const Duration(minutes: 5))), '5 min ago');
      expect(timeAgo(t, t.add(const Duration(hours: 3))), '3 h ago');
      expect(timeAgo(t, t.add(const Duration(days: 2))), '25 Dec 2026, 09:05');
    });
  });
}
