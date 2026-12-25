/// The country code a phone number typed the local way belongs to.
const homeCountryCode = '256';

/// A phone number in the international form the API takes (+256700123456),
/// from what was typed: "0700 123 456", "256700123456" or "+256 700 123456".
/// Null when it can't be a phone number.
String? normalizePhone(String input) {
  final typed = input.trim();
  if (typed.isEmpty) return null;
  final hasPlus = typed.startsWith('+');
  final digits = typed.replaceAll(RegExp(r'[\s()\-.]'), '');
  final body = hasPlus ? digits.substring(1) : digits;
  if (!RegExp(r'^\d+$').hasMatch(body)) return null;

  final String full;
  if (hasPlus) {
    full = body;
  } else if (body.startsWith('0') && !body.startsWith('00')) {
    full = '$homeCountryCode${body.substring(1)}';
  } else if (body.startsWith('00')) {
    full = body.substring(2);
  } else if (body.startsWith(homeCountryCode)) {
    full = body;
  } else {
    // Nine digits without the 0 (700123456) are a local number too.
    full = body.length == 9 ? '$homeCountryCode$body' : body;
  }
  // The API's rule: + then 8 to 15 digits, not starting with 0.
  return RegExp(r'^[1-9]\d{7,14}$').hasMatch(full) ? '+$full' : null;
}
