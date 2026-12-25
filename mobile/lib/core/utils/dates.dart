/// Times and dates as people read them: "14:05", "25 Dec 2026, 14:05".
/// Dates are identifiers, so they never get commas (see format.dart).
library;

const _months = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', //
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

String _two(int n) => n.toString().padLeft(2, '0');

/// "14:05", in the phone's time zone.
String formatTime(DateTime t) {
  final l = t.toLocal();
  return '${_two(l.hour)}:${_two(l.minute)}';
}

/// "25 Dec 2026, 14:05".
String formatDateTime(DateTime t) {
  final l = t.toLocal();
  return '${l.day} ${_months[l.month - 1]} ${l.year}, ${formatTime(l)}';
}

/// "just now", "5 min ago", "3 h ago", or the date for anything older
/// than a day.
String timeAgo(DateTime then, DateTime now) {
  final d = now.difference(then);
  if (d.inMinutes < 1) return 'just now';
  if (d.inHours < 1) return '${d.inMinutes} min ago';
  if (d.inDays < 1) return '${d.inHours} h ago';
  return formatDateTime(then);
}
