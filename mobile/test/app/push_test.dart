import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:luaw/app/push_controller.dart';
import 'package:luaw/core/auth/models.dart';
import 'package:luaw/core/push/push_client.dart';
import 'package:luaw/core/storage/secure_store.dart';
import 'package:luaw/main.dart';
import 'package:material_ui/material_ui.dart';

import '../support/fake_server.dart';
import '../support/harness.dart';

void main() {
  late Fakes fakes;
  late FakeServer server;

  /// Sets up a saver signed in from last time, or staff with [me].
  void prepare({Map<String, dynamic>? me, Map<String, String>? stored}) {
    fakes = Fakes(stored: stored ?? {StoreKeys.refreshToken: 'r0'});
    server = fakes.server
      ..on('POST /auth/refresh', Reply.ok(tokens('a1')))
      ..on('GET /auth/me', Reply.ok(me ?? meJson()))
      ..on('GET /currencies', const Reply.ok(currenciesJson))
      ..on('GET /accounts/me', Reply.ok([myAccountJson()]))
      ..on('GET /withdrawals/me', Reply.ok(page([myWithdrawalJson()])))
      ..on(
        'GET /notifications/me',
        Reply.ok({
          ...page([messageJson()]),
          'unread': 1,
        }),
      )
      ..on('POST /notifications/me/devices', const Reply(204))
      ..on('DELETE /notifications/me/devices/push-1', const Reply(204))
      ..on('POST /auth/logout', const Reply(204))
      ..on('GET /sync/savers', Reply.ok(saversPage([saverItem()])))
      ..on('GET /cash-in-hand', Reply.ok([cashRow()]))
      ..on('GET /cash-handovers', Reply.ok(page([])))
      ..on('GET /day-end', Reply.ok(dayEndJson([dayEndRow()])));
  }

  Future<void> launch(WidgetTester tester) async {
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

  List<Map<String, dynamic>?> registered() => server
      .callsTo('POST /notifications/me/devices')
      .map((c) => c.body)
      .toList();

  group('which screen a push opens', () {
    PushNote note(Map<String, String> data) => PushNote(data: data);

    test('savers go to what it is about, or their messages', () {
      expect(
        pushRoute(
          note({
            'type': 'withdrawal_paid',
            'withdrawalId': 'w',
            'accountId': 'a',
          }),
          Role.saver,
        ),
        '/saver/withdrawals',
      );
      expect(
        pushRoute(
          note({
            'type': 'monthly_statement',
            'accountId': 'a',
            'month': '2026-11',
          }),
          Role.saver,
        ),
        '/saver/accounts/a/statement?month=2026-11',
      );
      expect(
        pushRoute(
          note({'type': 'collection_recorded', 'accountId': 'a'}),
          Role.saver,
        ),
        '/saver/accounts/a',
      );
      expect(
        pushRoute(note({'type': 'announcement'}), Role.saver),
        '/saver/messages',
      );
    });

    test('staff go to their cash for flags, otherwise their messages', () {
      expect(
        pushRoute(
          note({'type': 'day_end_flagged', 'summaryId': 's', 'date': 'd'}),
          Role.admin,
        ),
        '/agent/cash',
      );
      expect(
        pushRoute(
          note({'type': 'cash_handover_flagged', 'handoverId': 'h'}),
          Role.admin,
        ),
        '/agent/cash',
      );
      expect(
        pushRoute(
          note({'type': 'reversal_approved', 'reversalId': 'r'}),
          Role.admin,
        ),
        '/agent/messages',
      );
      expect(
        pushRoute(note({'type': 'announcement'}), Role.superAdmin),
        '/agent/messages',
      );
    });
  });

  testWidgets('sends the token after sign-in, and again when it changes', (
    tester,
  ) async {
    prepare();
    await launch(tester);

    expect(registered(), [
      {'token': 'push-1', 'platform': 'ANDROID'},
    ]);
    expect(
      server.callsTo('POST /notifications/me/devices').single.auth,
      'Bearer a1',
    );

    server.on('DELETE /notifications/me/devices/push-1', const Reply(204));
    fakes.push.refresh('push-new');
    await tester.pumpAndSettle();
    expect(registered().last, {'token': 'push-new', 'platform': 'ANDROID'});
    expect(
      server.callsTo('DELETE /notifications/me/devices/push-1'),
      hasLength(1),
    );

    await finish(tester);
  });

  testWidgets('sends nothing when notifications are not allowed', (
    tester,
  ) async {
    prepare();
    fakes.push.allowed = false;
    await launch(tester);

    expect(fakes.push.starts, 1);
    expect(registered(), isEmpty);
    expect(find.text('Hello, Jane'), findsOneWidget);

    await finish(tester);
  });

  testWidgets('signing out stops pushes to this phone first', (tester) async {
    prepare();
    await launch(tester);

    await tester.tap(find.text('You'));
    await tester.pumpAndSettle();
    await tester.scrollUntilVisible(
      find.text('Sign out'),
      200,
      scrollable: find.byType(Scrollable).first,
    );
    await tester.tap(find.text('Sign out'));
    await tester.pumpAndSettle();

    final order = server.calls
        .map((c) => c.key)
        .where((k) => k.contains('devices') || k.contains('logout'))
        .toList();
    expect(order, [
      'POST /notifications/me/devices',
      'DELETE /notifications/me/devices/push-1',
      'POST /auth/logout',
    ]);
    expect(fakes.push.deleted, 1);
    expect(find.text('Sign in'), findsWidgets);

    // The next person to sign in here gets a fresh token.
    server
      ..on('POST /auth/login', Reply.ok(tokens('a2')))
      ..set(
        'GET /auth/me',
        Reply.ok(meJson(id: 'saver-2', fullName: 'Ruth Two')),
      );
    await tester.enterText(find.bySemanticsLabel('Username or email'), 'ruth');
    await tester.enterText(find.bySemanticsLabel('Password'), 'secret123');
    await tester.tap(find.widgetWithText(FilledButton, 'Sign in'));
    await tester.pumpAndSettle();
    expect(registered().last, {'token': 'push-2', 'platform': 'ANDROID'});

    await finish(tester);
  });

  testWidgets('a push while the app is open is shown and reloads balances', (
    tester,
  ) async {
    prepare();
    await launch(tester);
    final accountLoads = server.callsTo('GET /accounts/me').length;
    server
      ..set(
        'GET /accounts/me',
        Reply.ok([
          myAccountJson(balance: '400000', balanceFormatted: '400,000'),
        ]),
      )
      ..set(
        'GET /notifications/me',
        Reply.ok({
          ...page([messageJson()]),
          'unread': 2,
        }),
      )
      ..on('POST /notifications/me/n-9/read', const Reply(204))
      ..on(
        'GET /accounts/me/acc-1/transactions',
        Reply.ok({
          ...page([txnJson()]),
          'currency': 'UGX',
        }),
      );

    fakes.push.deliver(
      const PushNote(
        title: 'Savings received',
        body: 'UGX 50,000 received. New balance: UGX 400,000.',
        data: {
          'type': 'collection_recorded',
          'notificationId': 'n-9',
          'accountId': 'acc-1',
        },
      ),
    );
    await tester.pumpAndSettle();

    expect(find.textContaining('UGX 50,000 received'), findsOneWidget);
    expect(
      server.callsTo('GET /accounts/me').length,
      greaterThan(accountLoads),
    );
    expect(find.text('UGX 400,000'), findsOneWidget);
    expect(find.text('2'), findsOneWidget); // the unread badge

    await tester.tap(find.text('Open'));
    await tester.pumpAndSettle();
    expect(find.text('UGX savings'), findsOneWidget);
    expect(server.callsTo('POST /notifications/me/n-9/read'), hasLength(1));

    await finish(tester);
  });

  testWidgets('a tapped push opens its screen and is marked read', (
    tester,
  ) async {
    prepare();
    await launch(tester);
    server.on('POST /notifications/me/n-5/read', const Reply(204));

    fakes.push.tap(
      const PushNote(
        title: 'Withdrawal approved',
        data: {
          'type': 'withdrawal_approved',
          'notificationId': 'n-5',
          'withdrawalId': 'wd-1',
        },
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Ask to withdraw'), findsOneWidget);
    expect(server.callsTo('POST /notifications/me/n-5/read'), hasLength(1));

    await finish(tester);
  });

  testWidgets('a push that started the app waits for the PIN, then opens', (
    tester,
  ) async {
    // A linked staff device with no session yet starts locked.
    prepare(me: staffJson(), stored: {...linkedDevice});
    server
      ..on('POST /auth/pin-login', Reply.ok(tokens('a1')))
      ..on('POST /notifications/me/n-7/read', const Reply(204));
    fakes.push.launch = const PushNote(
      title: 'Count flagged',
      data: {
        'type': 'day_end_flagged',
        'notificationId': 'n-7',
        'summaryId': 's-1',
        'date': '2026-12-24',
      },
    );
    await launch(tester);
    expect(find.text('Cash in hand'), findsNothing);

    expect(find.text('Enter your PIN to carry on.'), findsOneWidget);
    // Six digits unlock by themselves.
    await tester.enterText(find.byType(TextField).first, '482913');
    await tester.pumpAndSettle();

    expect(find.text('Cash in hand'), findsWidgets);
    expect(find.text('UGX 150,000'), findsOneWidget);

    await finish(tester);
  });
}
