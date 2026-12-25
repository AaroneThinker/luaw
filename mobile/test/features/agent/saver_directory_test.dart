import 'package:flutter_test/flutter_test.dart';
import 'package:luaw/core/storage/local_db.dart';
import 'package:luaw/features/agent/savers/saver_directory.dart';

import '../../support/fake_server.dart';
import '../../support/harness.dart';

void main() {
  late Harness h;
  late SaverDirectory dir;

  setUp(() {
    h = Harness();
    dir = h.container.read(saverDirectoryProvider);
    h.server.on('GET /currencies', const Reply.ok(currenciesJson));
  });
  tearDown(() => h.dispose());

  Future<void> download(List<Map<String, dynamic>> savers) async {
    h.server.set('GET /sync/savers', Reply.ok(saversPage(savers)));
    await dir.refresh();
  }

  test('downloads every page, then only what changed', () async {
    h.server
      ..on(
        'GET /sync/savers',
        Reply.ok(saversPage([saverItem()], nextCursor: 'saver-1')),
      )
      ..on(
        'GET /sync/savers',
        Reply.ok(
          saversPage([
            saverItem(id: 'saver-2', fullName: 'Moses Kato'),
          ], serverTime: '2026-12-25T07:30:05.000Z'),
        ),
      );

    await dir.refresh();

    final pages = h.server.callsTo('GET /sync/savers');
    expect(pages.map((c) => c.query), [
      {'limit': '500'},
      {'limit': '500', 'cursor': 'saver-1'},
    ]);
    expect(await dir.count(), 2);
    expect(await dir.lastUpdated(), isNotNull);
    final currencies = await h.db.select(h.db.currencies).get();
    expect(currencies.map((c) => '${c.code}:${c.decimalPlaces}'), [
      'UGX:0',
      'USD:2',
    ]);

    // Next time: since the first page's server time.
    h.server.set('GET /sync/savers', Reply.ok(saversPage([])));
    await dir.refresh();
    expect(h.server.callsTo('GET /sync/savers').last.query, {
      'limit': '500',
      'since': '2026-12-25T07:30:00.000Z',
    });
  });

  test('an update replaces the saver and their accounts', () async {
    await download([saverItem()]);
    await download([
      saverItem(
        fullName: 'Jane Saver Nambi',
        accounts: [
          {
            'id': 'acc-saver-1-ugx',
            'accountNumber': 'UGX-C-000123',
            'currency': 'UGX',
            'status': 'FROZEN',
          },
          {
            'id': 'acc-saver-1-usd',
            'accountNumber': 'USD-C-000123',
            'currency': 'USD',
            'status': 'ACTIVE',
          },
        ],
      ),
    ]);

    final s = (await dir.withAccounts('saver-1'))!;
    expect(s.saver.fullName, 'Jane Saver Nambi');
    expect(s.accounts.map((a) => '${a.currency} ${a.status}'), [
      'UGX FROZEN',
      'USD ACTIVE',
    ]);
    expect(s.openAccounts.single.currency, 'USD');
  });

  group('search', () {
    setUp(
      () => download([
        saverItem(),
        saverItem(
          id: 'saver-2',
          fullName: 'Moses Kato',
          phone: '+256772555666',
          customerNumber: 'C-000456',
        ),
        saverItem(id: 'saver-3', fullName: 'Jane Gone', status: 'DEACTIVATED'),
      ]),
    );

    Future<List<String>> names(String q) async =>
        (await dir.search(q)).map((s) => s.fullName).toList();

    test('by any words of the name, in any order', () async {
      expect(await names('jane'), ['Jane Saver']);
      expect(await names('saver JA'), ['Jane Saver']);
      expect(await names('kato mo'), ['Moses Kato']);
      expect(await names('nobody'), isEmpty);
    });

    test('by phone, typed the local way', () async {
      expect(await names('0772 555 666'), ['Moses Kato']);
      expect(await names('+256 700 111'), ['Jane Saver']);
    });

    test('by customer or account number', () async {
      expect(await names('c-000456'), ['Moses Kato']);
      expect(await names('UGX-C-000123'), ['Jane Saver']);
    });

    test('leaves out savers who are not active', () async {
      expect(await names('gone'), isEmpty);
    });

    test('nothing for an empty box or bare wildcards', () async {
      expect(await names('  '), isEmpty);
      expect(await names('%'), isEmpty);
    });
  });

  test('looks a saver up by card or number', () async {
    await download([saverItem()]);
    Future<String?> find(String code) async => (await dir.lookup(code))?.id;

    expect(await find('QR-saver-1'), 'saver-1');
    expect(await find('NFC-saver-1'), 'saver-1');
    expect(await find('c-000123'), 'saver-1');
    expect(await find('ugx-c-000123'), 'saver-1');
    expect(await find('QR-other'), isNull);
    expect(await find(''), isNull);
  });

  test('searchWords', () {
    expect(searchWords(' Jane  SAVER '), ['jane', 'saver']);
    expect(searchWords('0700 111 222'), ['700111222']);
    expect(searchWords('+256-700'), ['256700']);
    expect(searchWords('50%_off'), ['50off']);
  });

  test('a saver with no row comes back as null', () async {
    expect(await dir.withAccounts('missing'), isNull);
    expect(await h.db.select(h.db.savers).get(), <LocalSaver>[]);
  });
}
