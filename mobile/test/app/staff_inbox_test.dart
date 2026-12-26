import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:luaw/core/storage/secure_store.dart';
import 'package:luaw/main.dart';
import 'package:material_ui/material_ui.dart';

import '../support/fake_server.dart';
import '../support/harness.dart';

/// An Admin signed in on a linked device, with a flagged handover and an
/// approved reversal unread.
void main() {
  late Fakes fakes;
  late FakeServer server;

  Map<String, dynamic> inbox({required bool read}) => {
    ...page([
      messageJson(
        id: 'n-1',
        type: 'cash_handover_flagged',
        title: 'Handover flagged',
        body: 'Your handover of UGX 50,000 was flagged: Only 45,000 arrived',
        data: {'handoverId': 'h-1'},
        read: read,
      ),
      messageJson(
        id: 'n-2',
        type: 'reversal_approved',
        title: 'Reversal approved',
        body: 'Your reversal of receipt no. RC-1 was approved.',
        data: {'reversalId': 'r-1'},
        read: read,
      ),
    ]),
    'unread': read ? 0 : 2,
  };

  Future<void> launch(WidgetTester tester) async {
    fakes = Fakes(stored: {...linkedDevice, StoreKeys.refreshToken: 'r0'});
    server = fakes.server
      ..on('POST /auth/refresh', Reply.ok(tokens('a1')))
      ..on('GET /auth/me', Reply.ok(staffJson()))
      ..on('GET /currencies', const Reply.ok(currenciesJson))
      ..on('GET /sync/savers', Reply.ok(saversPage([saverItem()])))
      ..on('GET /notifications/me', Reply.ok(inbox(read: false)))
      ..on('GET /cash-in-hand', Reply.ok([cashRow()]))
      ..on('GET /cash-handovers', Reply.ok(page([])))
      ..on('GET /day-end', Reply.ok(dayEndJson([dayEndRow()])))
      ..on('GET /bank-accounts', const Reply.ok(bankAccountsJson));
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

  testWidgets('home shows unread messages; a flag opens cash in hand', (
    tester,
  ) async {
    await launch(tester);
    server.on('POST /notifications/me/n-1/read', const Reply(204));

    expect(find.byTooltip('Messages, 2 unread'), findsOneWidget);
    await tester.tap(find.byTooltip('Messages, 2 unread'));
    await tester.pumpAndSettle();

    expect(find.text('2 unread'), findsOneWidget);
    expect(find.text('Handover flagged'), findsOneWidget);
    // A reversal has no screen in the app: it can only be marked read.
    expect(find.text('See cash in hand'), findsOneWidget);
    expect(find.text('Mark as read'), findsNWidgets(2));

    await tester.tap(find.text('See cash in hand'));
    await tester.pumpAndSettle();
    expect(server.callsTo('POST /notifications/me/n-1/read'), hasLength(1));
    expect(find.text('UGX 150,000'), findsOneWidget);

    await finish(tester);
  });

  testWidgets('marks one or all read, and goes back home', (tester) async {
    await launch(tester);
    server
      ..on('POST /notifications/me/n-2/read', const Reply(204))
      ..on('POST /notifications/me/read-all', const Reply(204));

    await tester.tap(find.byTooltip('Messages, 2 unread'));
    await tester.pumpAndSettle();
    expect(
      find.text('Flagged cash, reversals and news from the office.'),
      findsNothing,
    );

    await tester.tap(find.text('Mark as read').last);
    await tester.pumpAndSettle();
    expect(server.callsTo('POST /notifications/me/n-2/read'), hasLength(1));
    expect(find.text('1 unread'), findsOneWidget);

    server.set('GET /notifications/me', Reply.ok(inbox(read: true)));
    await tester.tap(find.text('Mark all as read'));
    await tester.pumpAndSettle();
    expect(server.callsTo('POST /notifications/me/read-all'), hasLength(1));
    expect(
      find.text('Flagged cash, reversals and news from the office.'),
      findsOneWidget,
    );
    expect(find.text('Mark as read'), findsNothing);

    await tester.tap(find.byTooltip('Back'));
    await tester.pumpAndSettle();
    expect(find.text('LUAW Field'), findsOneWidget);
    expect(find.byTooltip('Messages'), findsOneWidget);

    await finish(tester);
  });
}
