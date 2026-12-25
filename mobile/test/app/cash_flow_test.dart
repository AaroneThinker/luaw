import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:luaw/core/storage/secure_store.dart';
import 'package:luaw/main.dart';
import 'package:material_ui/material_ui.dart';

import '../support/fake_server.dart';
import '../support/harness.dart';

/// An Admin signed in on a linked device, holding UGX 150,000.
void main() {
  late Fakes fakes;
  late FakeServer server;

  Future<void> launch(
    WidgetTester tester, {
    Map<String, dynamic>? me,
    List<Map<String, dynamic>>? dayRows,
  }) async {
    fakes = Fakes(stored: {...linkedDevice, StoreKeys.refreshToken: 'r0'});
    server = fakes.server
      ..on('POST /auth/refresh', Reply.ok(tokens('a1')))
      ..on('GET /auth/me', Reply.ok(me ?? staffJson()))
      ..on('GET /currencies', const Reply.ok(currenciesJson))
      ..on('GET /sync/savers', Reply.ok(saversPage([saverItem()])))
      ..on('GET /cash-in-hand', Reply.ok([cashRow()]))
      ..on(
        'GET /cash-handovers',
        Reply.ok({
          'items': [
            handoverJson(
              status: 'FLAGGED',
              amountFormatted: '50,000',
              note: 'Only 45,000 arrived',
            ),
          ],
          'nextCursor': null,
        }),
      )
      ..on('GET /day-end', Reply.ok(dayEndJson(dayRows ?? [dayEndRow()])))
      ..on('GET /bank-accounts', const Reply.ok(bankAccountsJson));
    await tester.pumpWidget(
      ProviderScope(overrides: fakes.overrides, child: const LuawApp()),
    );
    await tester.pumpAndSettle();
    await tester.tap(find.text('Cash in hand').first);
    await tester.pumpAndSettle();
  }

  Future<void> finish(WidgetTester tester) async {
    await tester.pumpWidget(const SizedBox());
    await tester.pump(const Duration(seconds: 1));
    await fakes.db.close();
  }

  Future<void> tapButton(WidgetTester tester, String label) async {
    final button = find.text(label);
    // Text boxes scroll too: scroll the page's own list.
    await tester.scrollUntilVisible(
      button,
      200,
      scrollable: find.byType(Scrollable).first,
    );
    await tester.tap(button);
    await tester.pumpAndSettle();
  }

  testWidgets('shows cash in hand, the day and recent handovers', (
    tester,
  ) async {
    await launch(tester);

    expect(find.text('UGX 150,000'), findsOneWidget);
    expect(find.text('Collected: UGX 250,000'), findsOneWidget);
    expect(find.textContaining('UGX: not declared yet'), findsOneWidget);
    await tester.scrollUntilVisible(
      find.text('UGX 50,000'),
      200,
      scrollable: find.byType(Scrollable).first,
    );
    expect(find.textContaining('Flagged: Only 45,000 arrived'), findsOneWidget);

    await finish(tester);
  });

  testWidgets('hands cash over at the office', (tester) async {
    await launch(tester);
    server.on(
      'POST /cash-handovers',
      Reply.ok(handoverJson(amountFormatted: '100,000')),
    );

    await tapButton(tester, 'Hand over cash');
    expect(find.text('You hold UGX 150,000'), findsOneWidget);
    await tester.enterText(find.byType(TextFormField).first, '100000');
    await tester.tap(find.widgetWithText(FilledButton, 'Hand over'));
    await tester.pumpAndSettle();
    expect(find.text('Hand over UGX 100,000?'), findsOneWidget);
    await tester.tap(find.widgetWithText(FilledButton, 'Confirm'));
    await tester.pumpAndSettle();

    final body = server.callsTo('POST /cash-handovers').single.body!;
    expect(body['amount'], '100000');
    expect(body['method'], 'CASH');
    expect(find.textContaining('UGX 100,000 handed over'), findsOneWidget);
    expect(find.text('Cash in hand'), findsWidgets);

    await finish(tester);
  });

  testWidgets('refuses more than the Admin holds', (tester) async {
    await launch(tester);

    await tapButton(tester, 'Hand over cash');
    await tester.enterText(find.byType(TextFormField).first, '200000');
    await tester.tap(find.widgetWithText(FilledButton, 'Hand over'));
    await tester.pumpAndSettle();

    expect(find.text('More than you hold (UGX 150,000)'), findsOneWidget);
    expect(find.byType(AlertDialog), findsNothing);

    await finish(tester);
  });

  testWidgets('"All of it" fills in the whole amount', (tester) async {
    await launch(tester);

    await tapButton(tester, 'Hand over cash');
    await tester.tap(find.text('All of it: UGX 150,000'));
    await tester.pump();

    expect(find.widgetWithText(TextFormField, '150,000'), findsOneWidget);

    await finish(tester);
  });

  testWidgets('banking needs the account and the deposit slip', (tester) async {
    await launch(tester);
    server.on(
      'POST /cash-handovers',
      Reply.ok(handoverJson(method: 'BANK', reference: 'DS-778')),
    );

    await tapButton(tester, 'Hand over cash');
    await tester.tap(find.text('Banked'));
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextFormField).first, '150000');
    await tapButton(tester, 'Hand over');
    expect(find.text('Choose the bank account'), findsOneWidget);
    expect(find.text('Enter the number on the deposit slip'), findsOneWidget);

    await tester.tap(find.text('Bank account'));
    await tester.pumpAndSettle();
    await tester.tap(find.textContaining('Stanbic').last);
    await tester.pumpAndSettle();
    await tester.enterText(
      find.widgetWithText(TextFormField, 'Deposit slip number'),
      'DS-778',
    );
    await tapButton(tester, 'Hand over');
    await tester.tap(find.widgetWithText(FilledButton, 'Confirm'));
    await tester.pumpAndSettle();

    final body = server.callsTo('POST /cash-handovers').single.body!;
    expect(body['method'], 'BANK');
    expect(body['bankAccountId'], 'bank-1');
    expect(body['reference'], 'DS-778');

    await finish(tester);
  });

  testWidgets('offline, the handover keeps its key for the next try', (
    tester,
  ) async {
    await launch(tester);
    await tapButton(tester, 'Hand over cash');
    await tester.enterText(find.byType(TextFormField).first, '100000');

    server.offline = true;
    await tester.tap(find.widgetWithText(FilledButton, 'Hand over'));
    await tester.pumpAndSettle();
    await tester.tap(find.widgetWithText(FilledButton, 'Confirm'));
    await tester.pumpAndSettle();
    expect(find.textContaining('Nothing was lost'), findsOneWidget);

    server
      ..offline = false
      ..on('POST /cash-handovers', Reply.ok(handoverJson()));
    await tester.tap(find.widgetWithText(FilledButton, 'Hand over'));
    await tester.pumpAndSettle();
    await tester.tap(find.widgetWithText(FilledButton, 'Confirm'));
    await tester.pumpAndSettle();

    final keys = server
        .callsTo('POST /cash-handovers')
        .map((c) => c.body!['idempotencyKey'])
        .toSet();
    expect(server.callsTo('POST /cash-handovers'), hasLength(2));
    expect(keys, hasLength(1));

    await finish(tester);
  });

  testWidgets('declares the end of the day and shows the difference', (
    tester,
  ) async {
    await launch(tester);
    server.on(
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

    await tapButton(tester, 'End of day');
    expect(find.textContaining('Your records say UGX 150,000'), findsOneWidget);
    await tester.enterText(find.byType(TextFormField).first, '148000');
    await tester.enterText(find.byType(TextFormField).last, 'Change given');
    await tapButton(tester, 'Declare');

    expect(server.callsTo('POST /day-end').single.body, {
      'date': '2026-12-25',
      'declared': [
        {'currencyCode': 'UGX', 'amount': '148000'},
      ],
      'note': 'Change given',
    });
    expect(find.text('Day declared'), findsOneWidget);
    expect(find.textContaining('short 2,000'), findsOneWidget);

    await finish(tester);
  });

  testWidgets('an empty count is refused; 0 is allowed', (tester) async {
    await launch(tester);
    server.on('POST /day-end', Reply.ok(dayEndJson([dayEndRow()])));

    await tapButton(tester, 'End of day');
    await tapButton(tester, 'Declare');
    expect(find.text('Enter the UGX you counted (0 if none)'), findsOneWidget);
    expect(server.callsTo('POST /day-end'), isEmpty);

    await tester.enterText(find.byType(TextFormField).first, '0');
    await tapButton(tester, 'Declare');
    expect(
      (server.callsTo('POST /day-end').single.body!['declared'] as List).single,
      {'currencyCode': 'UGX', 'amount': '0'},
    );

    await finish(tester);
  });

  testWidgets('a flagged count asks the Admin to count again', (tester) async {
    await launch(
      tester,
      dayRows: [
        dayEndRow(
          status: 'FLAGGED',
          declared: '140000',
          declaredFormatted: '140,000',
          difference: '-10000',
          differenceFormatted: '-10,000',
          reviewNote: 'Recount the notes',
        ),
      ],
    );

    expect(
      find.textContaining('flagged this count: Recount the notes'),
      findsOneWidget,
    );

    await finish(tester);
  });

  testWidgets('the Super Admin has no end of day', (tester) async {
    await launch(
      tester,
      me: meJson(id: 'super-1', role: 'SUPER_ADMIN', fullName: 'Grace Nakato'),
    );

    expect(find.text('UGX 150,000'), findsOneWidget);
    expect(find.text('End of day'), findsNothing);
    expect(server.callsTo('GET /day-end'), isEmpty);

    await finish(tester);
  });
}
