import 'dart:convert';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:luaw/core/storage/secure_store.dart';
import 'package:luaw/features/saver/card/card_screen.dart';
import 'package:luaw/main.dart';
import 'package:material_ui/material_ui.dart';

import '../support/fake_server.dart';
import '../support/harness.dart';

/// A saver signed in from last time, opening their card.
void main() {
  late Fakes fakes;
  late FakeServer server;

  const card = {
    'fullName': 'Jane Saver',
    'customerNumber': 'C000000123',
    'qrCode': 'q-jane-123',
  };

  Future<void> launch(
    WidgetTester tester, {
    Map<String, String> stored = const {},
  }) async {
    fakes = Fakes(stored: {StoreKeys.refreshToken: 'r0', ...stored});
    server = fakes.server
      ..on('POST /auth/refresh', Reply.ok(tokens('a1')))
      ..on('GET /auth/me', Reply.ok(meJson()))
      ..on('GET /accounts/me', Reply.ok([myAccountJson()]))
      ..on('GET /withdrawals/me', Reply.ok(page([])))
      ..on('GET /notifications/me', Reply.ok({...page([]), 'unread': 0}))
      ..on('GET /savers/me', const Reply.ok(card));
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

  Future<void> openCard(WidgetTester tester) async {
    await tester.scrollUntilVisible(
      find.text('My card'),
      200,
      scrollable: find.byType(Scrollable).first,
    );
    await tester.tap(find.text('My card'));
    await tester.pumpAndSettle();
  }

  String qrData(WidgetTester tester) =>
      tester.widget<CardQr>(find.byType(CardQr)).code;

  testWidgets('shows the QR code bright, and keeps a copy on the phone', (
    tester,
  ) async {
    await launch(tester);
    await openCard(tester);

    expect(qrData(tester), 'q-jane-123');
    expect(find.text('C000000123'), findsOneWidget);
    expect(fakes.light.raised, isTrue);
    final saved = jsonDecode(
      fakes.store.values[StoreKeys.saverCard]!,
    ) as Map<String, dynamic>;
    expect(saved['userId'], 'saver-1');
    expect(saved['qrCode'], 'q-jane-123');

    await tester.tap(find.byTooltip('Back'));
    await tester.pumpAndSettle();
    expect(fakes.light.raised, isFalse);
    expect(find.text('LUAW Savings'), findsOneWidget);

    await finish(tester);
  });

  testWidgets('with no signal it shows the copy kept on the phone', (
    tester,
  ) async {
    await launch(
      tester,
      stored: {
        StoreKeys.saverCard: jsonEncode({'userId': 'saver-1', ...card}),
      },
    );
    server.offline = true;
    await openCard(tester);

    expect(qrData(tester), 'q-jane-123');
    expect(find.textContaining('No connection'), findsOneWidget);

    await finish(tester);
  });

  testWidgets("never shows another saver's copy", (tester) async {
    await launch(
      tester,
      stored: {
        StoreKeys.saverCard: jsonEncode({
          'userId': 'someone-else',
          ...card,
          'qrCode': 'q-other',
        }),
      },
    );
    server.offline = true;
    await openCard(tester);

    expect(find.byType(CardQr), findsNothing);
    expect(find.text('Try again'), findsOneWidget);

    await finish(tester);
  });

  testWidgets('opens from the You tab, and signing out removes the copy', (
    tester,
  ) async {
    await launch(tester);
    server.on('POST /auth/logout', const Reply(204));
    await tester.tap(find.text('You'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('My card'));
    await tester.pumpAndSettle();
    expect(qrData(tester), 'q-jane-123');
    expect(fakes.store.values, contains(StoreKeys.saverCard));

    await tester.tap(find.byTooltip('Back'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('You'));
    await tester.pumpAndSettle();
    await tester.scrollUntilVisible(
      find.text('Sign out'),
      200,
      scrollable: find.byType(Scrollable).first,
    );
    await tester.tap(find.text('Sign out'));
    await tester.pumpAndSettle();
    expect(fakes.store.values, isNot(contains(StoreKeys.saverCard)));

    await finish(tester);
  });
}
