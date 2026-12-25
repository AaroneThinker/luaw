import 'package:material_ui/material_ui.dart';

/// One page of a list the API sends in pages: `{ items, nextCursor }`.
class Page<T> {
  const Page(this.items, this.nextCursor);

  /// Reads `{ items: [...], nextCursor }` with [item] for each entry.
  factory Page.fromJson(
    Map<String, dynamic> json,
    T Function(Map<String, dynamic>) item,
  ) => Page(
    (json['items'] as List).cast<Map<String, dynamic>>().map(item).toList(),
    json['nextCursor'] as String?,
  );

  final List<T> items;

  /// Pass back as `?cursor=` for the next page; null on the last one.
  final String? nextCursor;
}

/// A list loaded a page at a time, newest first: [load] gets the first
/// page (and starts over on a refresh), [more] adds the next.
class Paged<T> extends ChangeNotifier {
  Paged(this._fetch);

  final Future<Page<T>> Function(String? cursor) _fetch;

  List<T> items = const [];
  String? _cursor;

  /// The first page has arrived.
  bool loaded = false;
  bool loading = false;

  /// What went wrong with the last load, if it failed.
  Object? error;

  bool get hasMore => _cursor != null;

  Future<void> load() => _get(null);

  Future<void> more() async {
    if (_cursor == null || loading) return;
    await _get(_cursor);
  }

  Future<void> _get(String? cursor) async {
    loading = true;
    error = null;
    notifyListeners();
    try {
      final page = await _fetch(cursor);
      items = cursor == null ? page.items : [...items, ...page.items];
      _cursor = page.nextCursor;
      loaded = true;
    } catch (e) {
      error = e;
    } finally {
      loading = false;
      if (!_disposed) notifyListeners();
    }
  }

  bool _disposed = false;

  @override
  void notifyListeners() {
    if (!_disposed) super.notifyListeners();
  }

  @override
  void dispose() {
    _disposed = true;
    super.dispose();
  }
}
