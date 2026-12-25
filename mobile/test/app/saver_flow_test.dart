import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:luaw/core/storage/secure_store.dart';
import 'package:luaw/main.dart';
import 'package:material_ui/material_ui.dart';

import '../support/fake_server.dart';
import '../support/harness.dart';

/// A saver signed in from last time, with UGX 350,000 of which 100,000 is
/// held for a request.
void main() {
  late Fakes fakes;
  late FakeServer server;

  Future<void> launch(
    WidgetTester tester, {
    List<Map<String, dynamic>>? accounts,
    Map<String, dynamic>? me,
  }) async {
    fakes = Fakes(stored: {StoreKeys.refreshToken: 'r0'});
    server = fakes.server
      ..on('POST /auth/refresh', Reply.ok(tokens('a1')))
      ..on('GET /auth/me', Reply.ok(me ?? meJson()))
      ..on('GET /currencies', const Reply.ok(currenciesJson))
      ..on(
        'GET /accounts/me',
        Reply.ok(
          accounts ??
              [
                myAccountJson(
                  available: '250000',
                  availableFormatted: '250,000',
                ),
              ],
        ),
      )
      ..on('GET /withdrawals/me', Reply.ok(page([myWithdrawalJson()])))
      ..on(
        'GET /notifications/me',
        Reply.ok({
          ...page([messageJson()]),
          'unread': 1,
        }),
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

  Future<void> tapText(WidgetTester tester, String label) async {
    final target = find.text(label);
    if (target.evaluate().isEmpty) {
      await tester.scrollUntilVisible(
        target,
        200,
        scrollable: find.byType(Scrollable).last,
      );
    }
    FocusManager.instance.primaryFocus?.unfocus();
    await tester.pumpAndSettle();
    await tester.ensureVisible(target.first);
    await tester.tap(target.first);
    await tester.pumpAndSettle();
  }

  testWidgets('home shows balances, what is held, open requests and unread', (
    tester,
  ) async {
    await launch(tester);

    expect(find.text('Hello, Jane'), findsOneWidget);
    expect(find.text('UGX 350,000'), findsOneWidget);
    expect(find.textContaining('UGX 250,000 can be withdrawn'), findsOneWidget);
    expect(find.text('Your withdrawal requests'), findsOneWidget);
    expect(find.textContaining('Waiting for approval · asked'), findsOneWidget);
    expect(find.text('1'), findsOneWidget); // the unread badge

    await finish(tester);
  });

  testWidgets('a saver with no account is told to ask at the office', (
    tester,
  ) async {
    await launch(tester, accounts: []);
    expect(find.textContaining('no savings account yet'), findsOneWidget);
    await finish(tester);
  });

  testWidgets('history loads older entries, and a frozen account says so', (
    tester,
  ) async {
    await launch(tester, accounts: [myAccountJson(status: 'FROZEN')]);
    expect(find.textContaining('This account is frozen'), findsOneWidget);
    expect(find.text('Withdraw'), findsNWidgets(1)); // the tab only
    server
      ..on(
        'GET /accounts/me/acc-1/transactions',
        Reply.ok({
          ...page([txnJson(status: 'PENDING')], 'le-1'),
          'currency': 'UGX',
        }),
      )
      ..on(
        'GET /accounts/me/acc-1/transactions',
        Reply.ok({
          ...page([
            txnJson(
              id: 'le-2',
              type: 'WITHDRAWAL',
              direction: 'DEBIT',
              amountFormatted: '20,000',
            ),
          ]),
          'currency': 'UGX',
        }),
      );

    await tapText(tester, 'History');
    expect(find.text('UGX savings'), findsOneWidget);
    expect(find.text('Saved'), findsOneWidget);
    expect(find.text('+UGX 50,000'), findsOneWidget);
    expect(find.textContaining("isn't in your balance yet"), findsOneWidget);

    await tapText(tester, 'Show older');
    expect(find.text('Withdrawn'), findsOneWidget);
    expect(find.text('−UGX 20,000'), findsOneWidget);
    expect(find.text('Show older'), findsNothing);
    expect(
      server
          .callsTo('GET /accounts/me/acc-1/transactions')
          .last
          .query['cursor'],
      'le-1',
    );

    await finish(tester);
  });

  testWidgets('a statement goes month by month and shares as a PDF', (
    tester,
  ) async {
    await launch(tester);
    server
      ..on(
        'GET /accounts/me/acc-1/transactions',
        Reply.ok({...page([]), 'currency': 'UGX'}),
      )
      ..on('GET /reports/me/accounts/acc-1/statement', (Call c) {
        final month = c.query['month'] ?? '2026-12';
        return Reply.ok(
          statementJson(
            month: month,
            partial: month == '2026-12',
            lines: month == '2026-12' ? null : const [],
          ),
        );
      })
      ..on(
        'GET /reports/me/accounts/acc-1/statement/pdf',
        const Reply.ok('%PDF'),
      );

    await tapText(tester, 'History');
    await tapText(tester, 'Monthly statement');
    expect(find.text('December 2026'), findsOneWidget);
    expect(find.text('UGX 350,000'), findsOneWidget);
    expect(find.text('Balance so far'), findsOneWidget);
    expect(find.text('Collection by Peter Okello'), findsOneWidget);

    await tester.tap(find.byTooltip('Month before'));
    await tester.pumpAndSettle();
    expect(find.text('November 2026'), findsOneWidget);
    expect(find.text('Closing balance'), findsOneWidget);
    expect(find.textContaining('Nothing went in or out'), findsOneWidget);

    await tapText(tester, 'Save or send as PDF');
    expect(
      fakes.sharer.shared.single.$1,
      'statement-UGX-000000001-2026-11.pdf',
    );
    expect(
      server
          .callsTo('GET /reports/me/accounts/acc-1/statement/pdf')
          .single
          .query['month'],
      '2026-11',
    );

    await finish(tester);
  });

  testWidgets('asks to withdraw, refusing more than is available', (
    tester,
  ) async {
    await launch(tester);
    server.on(
      'POST /withdrawals/me',
      Reply.ok(myWithdrawalJson(id: 'wd-2', amountFormatted: '50,000')),
    );

    await tester.tap(find.widgetWithText(FilledButton, 'Withdraw'));
    await tester.pumpAndSettle();
    expect(
      find.text('You can withdraw up to UGX 250,000 from UGX-000000001.'),
      findsOneWidget,
    );

    await tester.enterText(find.byType(TextFormField).first, '300000');
    await tapText(tester, 'Send request');
    expect(find.text('You can withdraw at most UGX 250,000'), findsOneWidget);
    expect(server.callsTo('POST /withdrawals/me'), isEmpty);

    await tester.enterText(find.byType(TextFormField).first, '50000');
    await tester.enterText(find.byType(TextFormField).last, 'School fees');
    await tapText(tester, 'Send request');
    expect(find.text('Ask to withdraw UGX 50,000?'), findsOneWidget);
    await tester.tap(find.widgetWithText(TextButton, 'Send request'));
    await tester.pumpAndSettle();

    final body = server.callsTo('POST /withdrawals/me').single.body!;
    expect(body, {
      'accountId': 'acc-1',
      'amount': '50000',
      'note': 'School fees',
    });
    expect(find.textContaining('Request sent'), findsOneWidget);
    expect(
      find.text(
        'Ask here, then collect the cash at the office once '
        'it is approved.',
      ),
      findsOneWidget,
    );

    await finish(tester);
  });

  testWidgets('calls off an open request', (tester) async {
    await launch(tester);
    server.on(
      'POST /withdrawals/me/wd-1/cancel',
      Reply.ok(myWithdrawalJson(status: 'CANCELLED')),
    );

    await tester.tap(find.text('Withdraw').last);
    await tester.pumpAndSettle();
    expect(find.text('Waiting for the office to approve it.'), findsOneWidget);

    server.set(
      'GET /withdrawals/me',
      Reply.ok(page([myWithdrawalJson(status: 'CANCELLED')])),
    );
    await tapText(tester, 'Call it off');
    expect(find.text('Call off your request for UGX 100,000?'), findsOneWidget);
    await tester.tap(find.widgetWithText(TextButton, 'Call it off').last);
    await tester.pumpAndSettle();

    expect(server.callsTo('POST /withdrawals/me/wd-1/cancel'), hasLength(1));
    expect(find.text('You called it off.'), findsOneWidget);
    expect(find.text('Call it off'), findsNothing);

    await finish(tester);
  });

  testWidgets('messages are marked read and open what they are about', (
    tester,
  ) async {
    await launch(tester);
    server
      ..set(
        'GET /notifications/me',
        Reply.ok({
          ...page([
            messageJson(
              id: 'n-2',
              type: 'monthly_statement',
              title: 'Your November statement',
              data: {'accountId': 'acc-1', 'month': '2026-11'},
            ),
            messageJson(read: true),
          ]),
          'unread': 1,
        }),
      )
      ..on('POST /notifications/me/n-2/read', const Reply(204))
      ..on(
        'GET /reports/me/accounts/acc-1/statement',
        Reply.ok(statementJson(month: '2026-11', partial: false)),
      );

    await tester.tap(find.text('Messages'));
    await tester.pumpAndSettle();
    expect(find.text('1 unread'), findsOneWidget);
    expect(find.text('Mark as read'), findsOneWidget);

    await tapText(tester, 'Open the statement');
    expect(server.callsTo('POST /notifications/me/n-2/read'), hasLength(1));
    expect(find.text('November 2026'), findsOneWidget);
    expect(
      server
          .callsTo('GET /reports/me/accounts/acc-1/statement')
          .single
          .query['month'],
      '2026-11',
    );

    await finish(tester);
  });

  testWidgets('confirms the phone with a code and changes the password', (
    tester,
  ) async {
    await launch(tester);
    server
      ..on(
        'POST /users/me/phone-verification',
        const Reply.ok({
          'sentTo': '+256******222',
          'expiresAt': '2026-12-25T07:40:00.000Z',
        }),
      )
      ..on(
        'POST /users/me/phone-verification/confirm',
        const Reply(400, {'message': 'Wrong code. 4 tries left.'}),
      )
      ..on('POST /users/me/phone-verification/confirm', const Reply(204));

    await tester.tap(find.text('You'));
    await tester.pumpAndSettle();
    expect(find.text('+256700111222'), findsOneWidget);
    expect(find.textContaining('not confirmed yet'), findsOneWidget);

    await tapText(tester, 'Text me a code');
    expect(find.textContaining('Code sent to +256******222'), findsOneWidget);
    await tester.enterText(find.byType(TextField).first, '111111');
    await tapText(tester, 'Confirm');
    expect(find.text('Wrong code. 4 tries left.'), findsOneWidget);

    server.set(
      'GET /auth/me',
      Reply.ok({...meJson(), 'phoneVerifiedAt': '2026-12-25T07:31:00.000Z'}),
    );
    await tester.enterText(find.byType(TextField).first, '222222');
    await tapText(tester, 'Confirm');
    expect(find.text('Your phone number is confirmed.'), findsOneWidget);
    expect(
      server.callsTo('POST /users/me/phone-verification/confirm').last.body,
      {'code': '222222'},
    );

    server.on('POST /users/me/password', Reply.ok(tokens('a2')));
    await tapText(tester, 'Change password');
    expect(find.text('Change your password'), findsOneWidget);
    await tester.enterText(
      find.bySemanticsLabel('Current password'),
      'old-pass1',
    );
    await tester.enterText(find.bySemanticsLabel('New password'), 'new-pass12');
    await tester.enterText(
      find.bySemanticsLabel('New password again'),
      'new-pass12',
    );
    await tapText(tester, 'Save password');

    expect(server.callsTo('POST /users/me/password').single.body, {
      'currentPassword': 'old-pass1',
      'newPassword': 'new-pass12',
    });
    expect(find.textContaining('Password changed'), findsOneWidget);
    expect(find.text('Sign out'), findsOneWidget);

    await finish(tester);
  });
}
