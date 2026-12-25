import 'package:flutter_test/flutter_test.dart';
import 'package:luaw/core/utils/money.dart';
import 'package:luaw/features/agent/cash/cash_api.dart';
import 'package:luaw/features/agent/collections/collections_repo.dart';
import 'package:luaw/features/agent/savers/saver_directory.dart';

import '../../support/fake_server.dart';
import '../../support/harness.dart';

void main() {
  late Harness h;
  late CashRepo cash;

  setUp(() {
    h = Harness();
    cash = h.container.read(cashRepoProvider);
    h.server
      ..on('GET /cash-in-hand', Reply.ok([cashRow()]))
      ..on(
        'GET /cash-handovers',
        Reply.ok({
          'items': [handoverJson()],
          'nextCursor': null,
        }),
      )
      ..on('GET /day-end', Reply.ok(dayEndJson([dayEndRow()])));
  });
  tearDown(() => h.dispose());

  test('an Admin gets cash, handovers and the day end', () async {
    final o = await cash.overview(declaresDayEnd: true);

    expect(o.rows.single.cashInHandFormatted, '150,000');
    expect(o.handovers.single.status, 'SUBMITTED');
    expect(o.dayEnd!.date, '2026-12-25');
    expect(o.dayEnd!.rows.single.expectedFormatted, '150,000');
    expect(o.waitingOnPhone, isEmpty);
    expect(h.server.callsTo('GET /cash-handovers').single.query, {
      'limit': '10',
    });
  });

  test('the Super Admin gets no day end', () async {
    final o = await cash.overview(declaresDayEnd: false);

    expect(o.dayEnd, isNull);
    expect(h.server.callsTo('GET /day-end'), isEmpty);
  });

  test('adds up collections still on the phone, per currency', () async {
    h.server
      ..on('GET /currencies', const Reply.ok(currenciesJson))
      ..on(
        'GET /sync/savers',
        Reply.ok(
          saversPage([
            saverItem(
              accounts: [
                {
                  'id': 'acc-ugx',
                  'accountNumber': 'UGX-1',
                  'currency': 'UGX',
                  'status': 'ACTIVE',
                },
                {
                  'id': 'acc-usd',
                  'accountNumber': 'USD-1',
                  'currency': 'USD',
                  'status': 'ACTIVE',
                },
              ],
            ),
          ]),
        ),
      );
    final dir = h.container.read(saverDirectoryProvider);
    await dir.refresh();
    final jane = (await dir.withAccounts('saver-1'))!;
    final repo = h.container.read(collectionsRepoProvider);
    h.server.offline = true;
    final ugx = jane.accounts.firstWhere((a) => a.currency == 'UGX');
    final usd = jane.accounts.firstWhere((a) => a.currency == 'USD');
    await repo.record(saver: jane, account: ugx, amount: '20000');
    await repo.record(saver: jane, account: ugx, amount: '5000');
    await repo.record(saver: jane, account: usd, amount: '12.5');

    expect(await cash.waitingOnPhone(), {'UGX': '25000', 'USD': '12.50'});
  });

  test('hands over cash with the key, time and place', () async {
    h.server.on('POST /cash-handovers', Reply.ok(handoverJson()));
    final key = cash.newKey();

    final ho = await cash.handOver(
      key: key,
      currency: 'UGX',
      amount: '100000',
      method: 'CASH',
    );

    expect(ho.amountFormatted, '100,000');
    expect(h.server.callsTo('POST /cash-handovers').single.body, {
      'idempotencyKey': key,
      'currencyCode': 'UGX',
      'amount': '100000',
      'method': 'CASH',
      'handedOverAt': testNow.toUtc().toIso8601String(),
      'latitude': 0.3476,
      'longitude': 32.5825,
    });
  });

  test('banking sends the account and the deposit slip', () async {
    h.server.on(
      'POST /cash-handovers',
      Reply.ok(handoverJson(method: 'BANK', reference: 'DS-778')),
    );

    final ho = await cash.handOver(
      key: cash.newKey(),
      currency: 'UGX',
      amount: '100000',
      method: 'BANK',
      bankAccountId: 'bank-1',
      reference: 'DS-778',
    );

    final body = h.server.callsTo('POST /cash-handovers').single.body!;
    expect(body['bankAccountId'], 'bank-1');
    expect(body['reference'], 'DS-778');
    expect(ho.bankName, 'Stanbic');
  });

  test('declares the day for the date the server gave', () async {
    h.server.on(
      'POST /day-end',
      Reply.ok(
        dayEndJson([
          dayEndRow(
            status: 'SUBMITTED',
            declared: '148000',
            declaredFormatted: '148,000',
            difference: '-2000',
            differenceFormatted: '-2,000',
          ),
        ]),
      ),
    );

    final day = await cash.declareDayEnd(
      date: '2026-12-25',
      declared: {'UGX': '148000'},
      note: '  Change given to a saver  ',
    );

    expect(h.server.callsTo('POST /day-end').single.body, {
      'date': '2026-12-25',
      'declared': [
        {'currencyCode': 'UGX', 'amount': '148000'},
      ],
      'note': 'Change given to a saver',
    });
    final row = day.rows.single;
    expect(
      differenceText(row.difference, row.differenceFormatted),
      'Short 2,000',
    );
  });

  test('an empty note is left out', () async {
    h.server.on('POST /day-end', Reply.ok(dayEndJson([])));

    await cash.declareDayEnd(
      date: '2026-12-25',
      declared: {'UGX': '0'},
      note: '   ',
    );

    expect(
      h.server.callsTo('POST /day-end').single.body!.containsKey('note'),
      isFalse,
    );
  });

  test('differenceText', () {
    expect(differenceText('-2000', '-2,000'), 'Short 2,000');
    expect(differenceText('500', '500'), 'Over 500');
    expect(differenceText('0', '0'), 'Balanced');
    expect(differenceText('0.00', '0.00'), 'Balanced');
    expect(differenceText(null, null), '—');
  });

  test('isZeroAmount', () {
    expect(isZeroAmount('0'), isTrue);
    expect(isZeroAmount('0.00'), isTrue);
    expect(isZeroAmount('-0'), isTrue);
    expect(isZeroAmount('0.01'), isFalse);
    expect(isZeroAmount('100'), isFalse);
  });
}
