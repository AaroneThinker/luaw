/// Number formatting for every screen in the mobile app, on phones and POS
/// terminals, and for printed receipts.
///
/// Rule: any number shown to a person separates thousands with commas
/// (350,000 · 1,234.50 · 18 collections). Identifiers are NOT numbers and are
/// shown exactly as they are: account and customer numbers, receipt numbers,
/// phone numbers, national IDs, PINs and codes, years and dates.
///
/// Amounts arrive from the API as strings ("350000"), so they are grouped as
/// text and never pass through a double. The API also sends a ready
/// `...Formatted` copy of each amount; either gives the same result.
library;

final _group = RegExp(r'\B(?=(\d{3})+(?!\d))');
final _decimal = RegExp(r'^-?\d+(\.\d+)?$');

/// "350000" -> "350,000", "1234567.50" -> "1,234,567.50", 2418 -> "2,418".
///
/// Takes a String, int, BigInt or double. [decimals] fixes the decimals of a
/// double (percentages); strings from the API already carry their currency's
/// decimals and are only grouped. Anything that isn't a plain number is
/// returned unchanged.
String formatNumber(Object value, {int? decimals}) {
  final text = switch (value) {
    double d when d.isFinite && decimals != null => d.toStringAsFixed(decimals),
    _ => value.toString().trim(),
  };
  if (!_decimal.hasMatch(text)) return value.toString();

  final negative = text.startsWith('-');
  final parts = (negative ? text.substring(1) : text).split('.');
  final grouped = parts[0].replaceAll(_group, ',');
  final fraction = parts.length > 1 ? '.${parts[1]}' : '';
  return '${negative ? '-' : ''}$grouped$fraction';
}

/// "350000", "UGX" -> "UGX 350,000".
String formatAmount(String amount, String currency) =>
    '$currency ${formatNumber(amount)}';

/// Re-formats an amount box on every keystroke, so the Admin sees commas as
/// they type on the numeric keypad: "3500" -> "3,500", "1234.5" -> "1,234.5".
/// Keeps digits and, for currencies with decimals, one point and at most
/// [decimals] digits after it.
String formatAmountInput(String input, int decimals) {
  var cleaned = input.replaceAll(RegExp(r'[^\d.]'), '');
  String? fraction;
  final point = cleaned.indexOf('.');
  if (point >= 0) {
    if (decimals > 0) {
      final after = cleaned.substring(point + 1).replaceAll('.', '');
      fraction = after.length > decimals ? after.substring(0, decimals) : after;
    }
    cleaned = cleaned.substring(0, point);
  }
  final whole = cleaned.replaceFirst(RegExp(r'^0+(?=\d)'), '');
  if (whole.isEmpty && fraction == null) return '';
  final grouped = (whole.isEmpty ? '0' : whole).replaceAll(_group, ',');
  return fraction == null ? grouped : '$grouped.$fraction';
}

/// Turns what was typed back into the plain string the API takes:
/// "350,000" -> "350000". Returns null when it isn't a positive amount with
/// at most [decimals] decimals.
String? parseAmountInput(String input, int decimals) {
  final plain = input.replaceAll(RegExp(r'[,\s]'), '');
  final pattern = decimals > 0
      ? RegExp('^\\d+(\\.\\d{1,$decimals})?\$')
      : RegExp(r'^\d+$');
  if (!pattern.hasMatch(plain)) return null;
  final parts = plain.split('.');
  final whole = parts[0].replaceFirst(RegExp(r'^0+(?=\d)'), '');
  final normalized = parts.length > 1 ? '$whole.${parts[1]}' : whole;
  return RegExp('[1-9]').hasMatch(normalized) ? normalized : null;
}
