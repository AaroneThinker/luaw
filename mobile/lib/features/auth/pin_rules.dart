/// The same PIN rules as the API (backend `pin-rules.ts`), so a weak PIN is
/// refused before it is sent. The API still checks.
library;

final pinPattern = RegExp(r'^\d{6}$');

/// Why a PIN is too easy to guess, or null if it is fine.
String? weakPinReason(String pin, {String? phone}) {
  if (RegExp(r'^(\d)\1+$').hasMatch(pin)) return 'it is one digit repeated';

  final steps = <int>{};
  for (var i = 1; i < pin.length; i++) {
    steps.add(pin.codeUnitAt(i) - pin.codeUnitAt(i - 1));
  }
  if (steps.length == 1 && (steps.contains(1) || steps.contains(-1))) {
    return 'it is a straight run of digits';
  }

  if (pin == pin.substring(0, 2) * 3 || pin == pin.substring(0, 3) * 2) {
    return 'it repeats a short pattern';
  }

  if (phone != null && phone.replaceAll(RegExp(r'\D'), '').endsWith(pin)) {
    return 'it is part of your phone number';
  }
  return null;
}
