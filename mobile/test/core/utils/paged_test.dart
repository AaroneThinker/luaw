import 'package:flutter_test/flutter_test.dart';
import 'package:luaw/core/utils/paged.dart';

void main() {
  test('loads the first page, then the next, then stops', () async {
    final asked = <String?>[];
    final list = Paged<int>((cursor) async {
      asked.add(cursor);
      return cursor == null ? const Page([1, 2], 'c2') : const Page([3], null);
    });

    await list.load();
    expect(list.items, [1, 2]);
    expect(list.hasMore, isTrue);

    await list.more();
    expect(list.items, [1, 2, 3]);
    expect(list.hasMore, isFalse);

    await list.more();
    expect(asked, [null, 'c2']);
  });

  test('a refresh starts over', () async {
    var round = 0;
    final list = Paged<int>((_) async => Page([++round], 'next'));
    await list.load();
    await list.more();
    await list.load();
    expect(list.items, [3]);
  });

  test('keeps what it had when a page fails', () async {
    var fail = false;
    final list = Paged<int>((cursor) async {
      if (fail) throw Exception('offline');
      return const Page([1], 'c2');
    });
    await list.load();
    fail = true;
    await list.more();

    expect(list.items, [1]);
    expect(list.error, isNotNull);
    expect(list.loaded, isTrue);
    expect(list.loading, isFalse);
  });

  test('reads { items, nextCursor }', () {
    final page = Page.fromJson({
      'items': [
        {'n': 1},
      ],
      'nextCursor': null,
    }, (j) => j['n'] as int);
    expect(page.items, [1]);
    expect(page.nextCursor, isNull);
  });
}
