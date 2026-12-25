import 'package:flutter_test/flutter_test.dart';
import 'package:luaw/core/storage/local_db.dart';
import 'package:luaw/features/agent/collections/collections_repo.dart';
import 'package:luaw/features/agent/savers/saver_directory.dart';

import '../../support/fake_server.dart';
import '../../support/harness.dart';

void main() {
  late Harness h;
  late CollectionsRepo repo;
  late SaverWithAccounts jane;

  setUp(() async {
    h = Harness();
    h.server
      ..on('GET /currencies', const Reply.ok(currenciesJson))
      ..on('GET /sync/savers', Reply.ok(saversPage([saverItem()])));
    final dir = h.container.read(saverDirectoryProvider);
    await dir.refresh();
    jane = (await dir.withAccounts('saver-1'))!;
    repo = h.container.read(collectionsRepoProvider);
  });
  tearDown(() => h.dispose());

  Future<String> record([String amount = '50000']) =>
      repo.record(saver: jane, account: jane.accounts.first, amount: amount);

  Future<LocalCollection> row(String key) => (h.db.select(
    h.db.collections,
  )..where((c) => c.key.equals(key))).getSingle();

  group('record', () {
    test('sends it at once and keeps the receipt', () async {
      h.server.on('POST /collections', Reply.ok(receiptJson()));

      final key = await record();

      final body = h.server.callsTo('POST /collections').single.body!;
      expect(body, {
        'idempotencyKey': key,
        'accountId': 'acc-saver-1-ugx',
        'amount': '50000',
        'collectedAt': testNow.toUtc().toIso8601String(),
        'latitude': 0.3476,
        'longitude': 32.5825,
      });
      expect(
        RegExp(r'^[0-9a-f-]{36}$').hasMatch(key),
        isTrue,
        reason: 'a UUID',
      );
      final saved = await row(key);
      expect(saved.state, CollectionState.sent);
      expect(saved.parsedReceipt!.receiptNumber, 'RC-20261225-0001');
      expect(saved.parsedReceipt!.balanceAfterFormatted, '350,000');
    });

    test('without GPS it is still recorded', () async {
      h.fakes.location.point = null;
      h.server.on('POST /collections', Reply.ok(receiptJson()));

      await record();

      final body = h.server.callsTo('POST /collections').single.body!;
      expect(body.containsKey('latitude'), isFalse);
      expect(body.containsKey('longitude'), isFalse);
    });

    test('offline it waits on the phone', () async {
      h.server.offline = true;

      final key = await record();

      expect((await row(key)).state, CollectionState.waiting);
      expect(await repo.waitingCount(), 1);
    });

    test('server trouble: it waits on the phone too', () async {
      h.server.on('POST /collections', const Reply(500, {'message': 'Oops'}));

      final key = await record();

      expect((await row(key)).state, CollectionState.waiting);
    });

    test('a clear no from the server keeps nothing', () async {
      h.server.on(
        'POST /collections',
        const Reply(400, {'message': 'The account is frozen'}),
      );

      await expectLater(
        record(),
        throwsA(
          isA<CollectionRefused>().having(
            (e) => e.message,
            'message',
            'The account is frozen',
          ),
        ),
      );
      expect(await h.db.select(h.db.collections).get(), isEmpty);
    });

    test('above a limit the receipt says it waits for approval', () async {
      h.server.on(
        'POST /collections',
        Reply.ok(
          receiptJson(status: 'PENDING', note: 'Above the per-day limit'),
        ),
      );

      final key = await record('9000000');

      final receipt = (await row(key)).parsedReceipt!;
      expect(receipt.awaitingApproval, isTrue);
      expect(receipt.note, 'Above the per-day limit');
    });
  });

  group('sendWaiting', () {
    Future<List<String>> queue(int n) async {
      h.server.offline = true;
      final keys = <String>[];
      for (var i = 0; i < n; i++) {
        h.fakes.now = testNow.add(Duration(minutes: i));
        keys.add(await record('${1000 * (i + 1)}'));
      }
      h.server.offline = false;
      return keys;
    }

    test('sends the queue in order and handles each result', () async {
      final keys = await queue(3);
      h.server.on(
        'POST /sync',
        Reply.ok({
          'results': [
            {
              'idempotencyKey': keys[0],
              'status': 'ACCEPTED',
              'result': receiptJson(),
            },
            {
              'idempotencyKey': keys[1],
              'status': 'REJECTED',
              'error': 'The account is frozen',
            },
            {
              'idempotencyKey': keys[2],
              'status': 'RETRY',
              'error': 'Could not be saved right now',
            },
          ],
        }),
      );

      final outcome = await repo.sendWaiting();

      final items = h.server.callsTo('POST /sync').first.body!['items'] as List;
      expect(items.first, {
        'type': 'collection',
        'idempotencyKey': keys[0],
        'data': {
          'accountId': 'acc-saver-1-ugx',
          'amount': '1000',
          'collectedAt': testNow.toUtc().toIso8601String(),
          'latitude': 0.3476,
          'longitude': 32.5825,
        },
      });
      expect(items.map((i) => (i as Map)['idempotencyKey']), keys);
      expect(h.server.callsTo('POST /sync'), hasLength(1));
      expect(outcome.sent, 1);
      expect(outcome.refused, 1);
      expect(outcome.left, 1);
      expect((await row(keys[0])).state, CollectionState.sent);
      final refused = await row(keys[1]);
      expect(refused.state, CollectionState.refused);
      expect(refused.error, 'The account is frozen');
      expect((await row(keys[2])).state, CollectionState.waiting);
    });

    test('a duplicate counts as sent', () async {
      final keys = await queue(1);
      h.server.on(
        'POST /sync',
        Reply.ok({
          'results': [
            {
              'idempotencyKey': keys[0],
              'status': 'DUPLICATE',
              'result': receiptJson(),
            },
          ],
        }),
      );

      expect((await repo.sendWaiting()).sent, 1);
      expect((await row(keys[0])).state, CollectionState.sent);
    });

    test('sends more than 100 in batches', () async {
      await queue(CollectionsRepo.batchSize + 5);
      h.server.on(
        'POST /sync',
        (Call c) => Reply.ok({
          'results': [
            for (final i in c.body!['items'] as List)
              {
                'idempotencyKey': (i as Map)['idempotencyKey'],
                'status': 'ACCEPTED',
                'result': receiptJson(),
              },
          ],
        }),
      );

      final outcome = await repo.sendWaiting();

      final batches = h.server.callsTo('POST /sync');
      expect(batches.map((c) => (c.body!['items'] as List).length), [100, 5]);
      expect(outcome.sent, 105);
      expect(outcome.left, 0);
    });

    test('offline it keeps everything', () async {
      await queue(2);
      h.server.offline = true;

      final outcome = await repo.sendWaiting();

      expect(outcome.offline, isTrue);
      expect(outcome.left, 2);
    });

    test('two calls at once send once', () async {
      final keys = await queue(1);
      h.server.on(
        'POST /sync',
        Reply.ok({
          'results': [
            {
              'idempotencyKey': keys[0],
              'status': 'ACCEPTED',
              'result': receiptJson(),
            },
          ],
        }),
      );

      await Future.wait([repo.sendWaiting(), repo.sendWaiting()]);

      expect(h.server.callsTo('POST /sync'), hasLength(1));
    });

    test('nothing waiting: nothing sent', () async {
      final outcome = await repo.sendWaiting();
      expect(outcome.sent, 0);
      expect(h.server.callsTo('POST /sync'), isEmpty);
    });
  });

  test('a refused collection can be taken off the list', () async {
    h.server.offline = true;
    final key = await record();
    h.server
      ..offline = false
      ..on(
        'POST /sync',
        Reply.ok({
          'results': [
            {'idempotencyKey': key, 'status': 'REJECTED', 'error': 'No'},
          ],
        }),
      );
    await repo.sendWaiting();

    await repo.dismiss(key);

    expect(await h.db.select(h.db.collections).get(), isEmpty);
  });

  test("today's list keeps earlier collections still waiting", () async {
    h.server.offline = true;
    h.fakes.now = testNow.subtract(const Duration(days: 1));
    final yesterdayWaiting = await record('1000');
    h.server
      ..offline = false
      ..on('POST /collections', Reply.ok(receiptJson()));
    final yesterdaySent = await record('2000');
    h.fakes.now = testNow;
    final today = await record('3000');

    final keys = (await repo.watchToday().first).map((c) => c.key).toList();

    expect(keys, [today, yesterdayWaiting]);
    expect(keys, isNot(contains(yesterdaySent)));
  });
}
