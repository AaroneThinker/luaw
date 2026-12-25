import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:luaw/core/storage/secure_store.dart';
import 'package:luaw/main.dart';
import 'package:material_ui/material_ui.dart';

import '../support/fake_server.dart';
import '../support/harness.dart';

/// An Admin signed in on a linked device, with Jane on the saver list.
void main() {
  late Fakes fakes;
  late FakeServer server;

  Future<void> launch(WidgetTester tester) async {
    fakes = Fakes(stored: {...linkedDevice, StoreKeys.refreshToken: 'r0'});
    server = fakes.server
      ..on('POST /auth/refresh', Reply.ok(tokens('a1')))
      ..on('GET /auth/me', Reply.ok(staffJson()))
      ..on('GET /currencies', const Reply.ok(currenciesJson))
      ..on('GET /sync/savers', Reply.ok(saversPage([saverItem()])));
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

  Finder field(String label) => find.widgetWithText(TextFormField, label);

  /// Scrolls [target] into view and taps it. The registration form keeps
  /// every field built, so it can just be brought into view; lists build
  /// lazily and are scrolled until it appears.
  Future<void> tapButton(WidgetTester tester, Finder target) async {
    if (target.evaluate().isEmpty) {
      await tester.scrollUntilVisible(
        target,
        200,
        scrollable: find.byType(Scrollable).first,
      );
    }
    // Put the keyboard away first: a focused field keeps scrolling its
    // cursor back into view.
    FocusManager.instance.primaryFocus?.unfocus();
    await tester.pumpAndSettle();
    await tester.ensureVisible(target);
    await tester.pumpAndSettle();
    await tester.tap(target);
    await tester.pumpAndSettle();
  }

  /// From the home screen, fills in Grace and taps Register saver.
  Future<void> registerGrace(
    WidgetTester tester, {
    String phone = '0701 999 888',
  }) async {
    await tester.tap(find.text('Register a saver'));
    await tester.pumpAndSettle();
    await tester.enterText(field('Full name'), 'Grace Namata');
    await tester.enterText(field('Phone number').first, phone);
    await tapButton(
      tester,
      find.widgetWithText(FilledButton, 'Register saver'),
    );
  }

  testWidgets('online: registered at once, then the phone is confirmed', (
    tester,
  ) async {
    await launch(tester);
    server
      ..on('POST /savers', Reply.ok(newSaverJson()))
      ..on(
        'POST /savers/saver-9/phone-verification',
        const Reply.ok({
          'sentTo': '+256******888',
          'expiresAt': '2026-12-25T07:40:00.000Z',
        }),
      )
      ..on('POST /savers/saver-9/phone-verification/confirm', const Reply.ok());

    await registerGrace(tester);

    final body = server.callsTo('POST /savers').single.body!;
    expect(body['fullName'], 'Grace Namata');
    expect(body['phone'], '+256701999888');
    expect(body['currencies'], ['UGX']);
    expect(body['idempotencyKey'], isA<String>());
    expect(find.text('Registered'), findsOneWidget);
    expect(find.textContaining('Customer number C000000009'), findsOneWidget);
    expect(find.textContaining('Accounts: UGX-000000009'), findsOneWidget);

    await tester.tap(find.text('Text a code'));
    await tester.pumpAndSettle();
    expect(find.textContaining('Code sent to +256******888'), findsOneWidget);

    await tester.enterText(find.widgetWithText(TextField, 'Code'), '123456');
    await tester.tap(find.widgetWithText(FilledButton, 'Confirm'));
    await tester.pumpAndSettle();
    expect(find.text('Phone confirmed'), findsOneWidget);

    await finish(tester);
  });

  testWidgets('offline: kept on the phone, and the first deposit can be '
      'taken at once', (tester) async {
    await launch(tester);
    server.offline = true;

    await registerGrace(tester);

    expect(find.text('Saved on this phone'), findsOneWidget);
    await tapButton(tester, find.text('Collect cash from Grace'));
    expect(find.text('Account New UGX account'), findsOneWidget);

    await tester.enterText(find.byType(TextField), '20000');
    await tester.pump();
    await tester.tap(find.widgetWithText(FilledButton, 'Record collection'));
    await tester.pumpAndSettle();
    await tester.tap(find.widgetWithText(FilledButton, 'Confirm'));
    await tester.pumpAndSettle();
    expect(server.callsTo('POST /collections'), isEmpty);

    await tapButton(tester, find.text('Done'));
    expect(
      find.text('1 collection and 1 registration are waiting to be sent'),
      findsOneWidget,
    );
    expect(find.text('Grace Namata'), findsWidgets);

    await finish(tester);
  });

  testWidgets('a phone already on the saver list is caught on the phone', (
    tester,
  ) async {
    await launch(tester);

    await registerGrace(tester, phone: '0700 111 222');

    expect(
      find.text('Already registered: Jane Saver, C-000123'),
      findsOneWidget,
    );
    expect(server.callsTo('POST /savers'), isEmpty);

    await finish(tester);
  });

  testWidgets('a name and a real phone number are needed', (tester) async {
    await launch(tester);
    await tester.tap(find.text('Register a saver'));
    await tester.pumpAndSettle();
    await tester.enterText(field('Phone number').first, '12');

    await tapButton(
      tester,
      find.widgetWithText(FilledButton, 'Register saver'),
    );
    await tester.ensureVisible(find.text("Enter the saver's full name"));
    await tester.pumpAndSettle();

    expect(find.text("Enter the saver's full name"), findsOneWidget);
    expect(
      find.text('Enter a phone number, like 0700 123 456'),
      findsOneWidget,
    );
    expect(server.callsTo('POST /savers'), isEmpty);

    await finish(tester);
  });

  testWidgets('refused by the server: the reason shows and the form stays', (
    tester,
  ) async {
    await launch(tester);
    server.on(
      'POST /savers',
      const Reply(409, {'message': 'This national ID is already in use'}),
    );

    await registerGrace(tester);

    expect(find.text('This national ID is already in use'), findsOneWidget);
    expect(find.widgetWithText(FilledButton, 'Register saver'), findsOneWidget);

    await finish(tester);
  });

  testWidgets('photos are taken with the form and their fate is shown', (
    tester,
  ) async {
    await launch(tester);
    server.on('POST /savers', Reply.ok(newSaverJson()));
    fakes.photos.next.add('/not/on/this/phone.jpg');

    await tester.tap(find.text('Register a saver'));
    await tester.pumpAndSettle();
    await tester.enterText(field('Full name'), 'Grace Namata');
    await tester.enterText(field('Phone number').first, '0701999888');
    await tapButton(tester, find.text('Take photo').first);
    expect(find.text('Taken'), findsOneWidget);
    expect(fakes.photos.taken.single, endsWith('_photo'));

    await tapButton(
      tester,
      find.widgetWithText(FilledButton, 'Register saver'),
    );

    expect(find.text('Registered'), findsOneWidget);
    expect(
      find.text('A photo was not kept: The photo is no longer on this phone.'),
      findsOneWidget,
    );

    await finish(tester);
  });

  testWidgets('refused in a sync: shown on the home screen, then corrected', (
    tester,
  ) async {
    await launch(tester);
    server.offline = true;
    await registerGrace(tester);
    await tapButton(tester, find.text('Done'));

    server
      ..offline = false
      ..on(
        'POST /sync',
        (Call c) => Reply.ok({
          'serverTime': '2026-12-25T07:31:00.000Z',
          'results': [
            {
              'idempotencyKey':
                  ((c.body!['items'] as List).first as Map)['idempotencyKey'],
              'type': 'saver_registration',
              'status': 'REJECTED',
              'error': 'This phone number is already in use',
            },
          ],
        }),
      );
    await tester.tap(find.text('Send now'));
    await tester.pumpAndSettle();

    expect(find.textContaining('Refused: tap to see why'), findsOneWidget);
    await tester.tap(find.text('Grace Namata'));
    await tester.pumpAndSettle();
    expect(
      find.textContaining('This phone number is already in use'),
      findsOneWidget,
    );

    await tapButton(tester, find.text('Correct and send again'));
    expect(find.text('Register a saver'), findsOneWidget);
    expect(
      find.textContaining('This registration was refused'),
      findsOneWidget,
    );
    expect(find.text('Grace Namata'), findsOneWidget);

    await finish(tester);
  });
}
