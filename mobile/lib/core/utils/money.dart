/// Adding up amounts. Amounts are strings from the API ("350000",
/// "12.50"); they are added as whole numbers of the smallest unit, never as
/// doubles, so totals are exact.
library;

/// "12.5", 2 -> 1250.
BigInt toMinorUnits(String amount, int decimals) {
  final parts = amount.trim().split('.');
  final fraction = (parts.length > 1 ? parts[1] : '').padRight(decimals, '0');
  return BigInt.parse('${parts[0]}${fraction.substring(0, decimals)}');
}

/// 1250, 2 -> "12.50"; 350000, 0 -> "350000".
String fromMinorUnits(BigInt units, int decimals) {
  if (decimals == 0) return units.toString();
  final negative = units.isNegative;
  final digits = units.abs().toString().padLeft(decimals + 1, '0');
  final cut = digits.length - decimals;
  return '${negative ? '-' : ''}${digits.substring(0, cut)}.${digits.substring(cut)}';
}

/// The exact total of [amounts], with [decimals] decimals.
String sumAmounts(Iterable<String> amounts, int decimals) => fromMinorUnits(
  amounts.fold(BigInt.zero, (sum, a) => sum + toMinorUnits(a, decimals)),
  decimals,
);

/// "0", "0.00", "-0" -> true.
bool isZeroAmount(String amount) =>
    RegExp(r'^-?0+(\.0+)?$').hasMatch(amount.trim());
