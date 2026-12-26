import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:luaw/core/storage/local_db.dart';
import 'package:luaw/core/storage/secure_store.dart';
import 'package:luaw/main.dart';
import 'package:material_ui/material_ui.dart';

import '../support/fake_server.dart';
import '../support/harness.dart';

/// An Admin signed in on a linked device, with the saver list downloaded.
void main() {
  late Fakes fakes;
  late FakeServer server;

  Future<void> launch(WidgetTester tester) async {
    fakes = Fakes(stored: {...linkedDevice, StoreKeys.refreshToken: 'r0'});
    server = fakes.server
      ..on('POST /auth/refresh', Reply.ok(tokens('a1')))
      ..on('GET /auth/me', Reply.ok(staffJson()))
      ..on('GET /currencies', const Reply.ok(currenciesJson))
      ..on(
        'GET /sync/savers',
        Reply.ok(
          saversPage([
            saverItem(),
            saverItem(
              id: 'saver-2',
              fullName: 'Moses Kato',
              customerNumber: 'C-000456',
              phone: '+256772555666',
            ),
            saverItem(
              id: 'saver-3',
              fullName: 'Paul Okello',
              customerNumber: 'C-000789',
              phone: '+256701999888',
              status: 'SUSPENDED',
            ),
          ]),
        ),
      );
    await tester.pumpWidget(
      ProviderScope(overrides: fakes.overrides, child: const LuawApp()),
    );
    await tester.pumpAndSettle();
  }

  Future<void> finish(WidgetTester tester) async {
    await tester.pumpWidget(const SizedBox());
    await tester.pump(const Duration(seconds: 1));
    await fakes.db.close();
  }

  /// From the home screen to the confirm dialog for Jane.
  Future<void> collectFromJane(WidgetTester tester, String amount) async {
    await tester.tap(find.text('New collection'));
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextField), 'jane');
    await tester.pump(const Duration(milliseconds: 300));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Jane Saver'));
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextField), amount);
    await tester.pump();
    await tester.tap(find.widgetWithText(FilledButton, 'Record collection'));
    await tester.pumpAndSettle();
  }

  Future<void> confirm(WidgetTester tester) async {
    await tester.tap(find.widgetWithText(FilledButton, 'Confirm'));
    await tester.pumpAndSettle();
  }

  testWidgets('the home screen downloads the saver list', (tester) async {
    await launch(tester);

    expect(find.text('Hello, Peter'), findsOneWidget);
    expect(find.textContaining('2 savers on this phone'), findsOneWidget);
    expect(find.textContaining('No collections yet today'), findsOneWidget);

    await finish(tester);
  });

  testWidgets('online: find, confirm, receipt, and the day total', (
    tester,
  ) async {
    await launch(tester);
    server.on('POST /collections', Reply.ok(receiptJson()));

    await collectFromJane(tester, '50000');

    // The amount box puts in commas; the dialog checks with the Admin.
    expect(find.text('Collect UGX 50,000?'), findsOneWidget);
    expect(find.textContaining('account UGX-C-000123'), findsOneWidget);
    await confirm(tester);

    expect(find.text('Collection recorded'), findsOneWidget);
    expect(find.text('RC-20261225-0001'), findsOneWidget);
    expect(find.text('UGX 350,000'), findsOneWidget);
    expect(find.text('Peter Okello'), findsOneWidget);
    expect(server.callsTo('POST /collections').single.body!['amount'], '50000');

    await tester.scrollUntilVisible(find.text('Done'), 200);
    await tester.tap(find.text('Done'));
    await tester.pumpAndSettle();
    expect(find.text('Collected today'), findsOneWidget);
    expect(find.text('UGX 50,000'), findsWidgets);
    expect(find.textContaining('RC-20261225-0001'), findsOneWidget);

    await finish(tester);
  });

  testWidgets('going back from the dialog saves nothing', (tester) async {
    await launch(tester);

    await collectFromJane(tester, '50000');
    await tester.tap(find.text('Go back'));
    await tester.pumpAndSettle();

    expect(find.text('Record collection'), findsWidgets);
    expect(server.callsTo('POST /collections'), isEmpty);
    expect(await fakes.db.select(fakes.db.collections).get(), isEmpty);

    await finish(tester);
  });

  testWidgets('an empty amount is refused', (tester) async {
    await launch(tester);

    await collectFromJane(tester, '');

    expect(find.text('Enter the amount collected'), findsOneWidget);
    expect(find.byType(AlertDialog), findsNothing);

    await finish(tester);
  });

  testWidgets('offline: saved on the phone, then sent from the home screen', (
    tester,
  ) async {
    await launch(tester);
    server.offline = true;

    await collectFromJane(tester, '20000');
    await confirm(tester);

    expect(find.text('Saved on this phone'), findsOneWidget);
    expect(find.text('UGX 20,000'), findsOneWidget);

    await tester.scrollUntilVisible(find.text('Done'), 200);
    await tester.tap(find.text('Done'));
    await tester.pumpAndSettle();
    expect(find.text('1 collection is waiting to be sent'), findsOneWidget);

    final key = (await fakes.db.select(fakes.db.collections).getSingle()).key;
    server
      ..offline = false
      ..on(
        'POST /sync',
        Reply.ok({
          'results': [
            {
              'idempotencyKey': key,
              'status': 'ACCEPTED',
              'result': receiptJson(amount: '20000', amountFormatted: '20,000'),
            },
          ],
        }),
      );
    await tester.tap(find.text('Send now'));
    await tester.pumpAndSettle();

    expect(find.textContaining('waiting to be sent'), findsNothing);
    expect(find.textContaining('RC-20261225-0001'), findsOneWidget);
    final row = await fakes.db.select(fakes.db.collections).getSingle();
    expect(row.state, CollectionState.sent);

    await finish(tester);
  });

  testWidgets('refused by the server: the reason shows and nothing is kept', (
    tester,
  ) async {
    await launch(tester);
    server.on(
      'POST /collections',
      const Reply(400, {'message': 'amount can have no decimals in UGX'}),
    );

    await collectFromJane(tester, '50000');
    await confirm(tester);

    expect(find.text('amount can have no decimals in UGX'), findsOneWidget);
    expect(find.text('Record collection'), findsWidgets);
    expect(await fakes.db.select(fakes.db.collections).get(), isEmpty);

    await finish(tester);
  });

  testWidgets('search finds savers by phone and says when none match', (
    tester,
  ) async {
    await launch(tester);
    await tester.tap(find.text('New collection'));
    await tester.pumpAndSettle();

    await tester.enterText(find.byType(TextField), '0772555');
    await tester.pump(const Duration(milliseconds: 300));
    await tester.pumpAndSettle();
    expect(find.text('Moses Kato'), findsOneWidget);
    expect(find.text('Jane Saver'), findsNothing);

    await tester.enterText(find.byType(TextField), 'nobody');
    await tester.pump(const Duration(milliseconds: 300));
    await tester.pumpAndSettle();
    expect(find.textContaining('No active saver matches'), findsOneWidget);

    await finish(tester);
  });

  testWidgets("scanning a saver's card opens them", (tester) async {
    await launch(tester);
    await tester.tap(find.text('New collection'));
    await tester.pumpAndSettle();

    fakes.scanner.codes.add('QR-saver-2');
    await tester.tap(find.text('Scan card'));
    await tester.pumpAndSettle();

    expect(fakes.scanner.scans, 1);
    expect(find.text('Moses Kato'), findsWidgets);
    expect(
      find.widgetWithText(FilledButton, 'Record collection'),
      findsOneWidget,
    );

    await finish(tester);
  });

  testWidgets('a scan says when the card is unknown or the saver inactive', (
    tester,
  ) async {
    await launch(tester);
    await tester.tap(find.text('New collection'));
    await tester.pumpAndSettle();

    // Went back from the camera: nothing happens.
    await tester.tap(find.text('Scan card'));
    await tester.pumpAndSettle();
    expect(find.text('Find the saver'), findsOneWidget);
    expect(find.byType(SnackBar), findsNothing);

    fakes.scanner.codes.add('QR-nobody');
    await tester.tap(find.text('Scan card'));
    await tester.pumpAndSettle();
    expect(find.textContaining('No saver with this card'), findsOneWidget);

    fakes.scanner.codes.add('QR-saver-3');
    await tester.tap(find.text('Scan card'));
    await tester.pumpAndSettle();
    expect(
      find.text("Paul Okello's account isn't active. Ask the office."),
      findsOneWidget,
    );
    expect(find.text('Find the saver'), findsOneWidget);

    await finish(tester);
  });
}
