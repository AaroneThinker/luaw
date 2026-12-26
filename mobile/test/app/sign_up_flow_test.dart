import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:luaw/main.dart';
import 'package:material_ui/material_ui.dart';

import '../support/fake_server.dart';
import '../support/harness.dart';

/// Nobody signed in: resetting a password and signing up.
void main() {
  late Fakes fakes;
  late FakeServer server;

  Future<void> launch(WidgetTester tester) async {
    fakes = Fakes();
    server = fakes.server;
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
        scrollable: find.byType(Scrollable).first,
      );
    }
    FocusManager.instance.primaryFocus?.unfocus();
    await tester.pumpAndSettle();
    await tester.ensureVisible(target.first);
    await tester.tap(target.first);
    await tester.pumpAndSettle();
  }

  Future<void> tapFilled(WidgetTester tester, String label) async {
    FocusManager.instance.primaryFocus?.unfocus();
    await tester.pumpAndSettle();
    final button = find.widgetWithText(FilledButton, label);
    await tester.ensureVisible(button);
    await tester.tap(button);
    await tester.pumpAndSettle();
  }

  Future<void> type(WidgetTester tester, String label, String text) async {
    final field = find.widgetWithText(TextFormField, label);
    await tester.ensureVisible(field);
    await tester.enterText(field, text);
  }

  testWidgets('a saver chooses a password with a code by SMS', (tester) async {
    await launch(tester);
    server
      ..on(
        'POST /auth/password-reset/request',
        const Reply.ok({
          'message':
              'If the details match an account, a code was sent by SMS to '
              'its phone number. It works for 10 minutes.',
        }),
      )
      ..on(
        'POST /auth/password-reset/confirm',
        const Reply.ok({
          'message': 'Password set. You can log in with it now.',
        }),
      );

    await tapText(tester, 'Forgot password or first time?');
    expect(find.text('Forgot password'), findsOneWidget);
    await type(
      tester,
      'Phone number, customer number or username',
      '0700 111 222',
    );
    await tapText(tester, 'Text me a code');

    expect(server.callsTo('POST /auth/password-reset/request').single.body, {
      'identifier': '+256700111222',
    });
    expect(find.textContaining('a code was sent by SMS'), findsOneWidget);

    await type(tester, 'Code from the SMS', '123456');
    await type(tester, 'New password', 'my-new-pass');
    await type(tester, 'New password again', 'my-new-pass');
    await tapText(tester, 'Set password');

    expect(server.callsTo('POST /auth/password-reset/confirm').single.body, {
      'identifier': '+256700111222',
      'code': '123456',
      'newPassword': 'my-new-pass',
    });
    expect(find.text('Password set. Sign in with it now.'), findsOneWidget);
    expect(find.text('Sign in'), findsWidgets);

    await finish(tester);
  });

  testWidgets('a wrong code is shown and the form stays', (tester) async {
    await launch(tester);
    server
      ..on('POST /auth/password-reset/request', const Reply.ok({}))
      ..on(
        'POST /auth/password-reset/confirm',
        const Reply(400, {
          'message': 'This code has expired or was used up. Ask for a new one.',
        }),
      );

    await tapText(tester, 'Forgot password or first time?');
    await type(
      tester,
      'Phone number, customer number or username',
      'C000000001',
    );
    await tapText(tester, 'Text me a code');
    await type(tester, 'Code from the SMS', '123456');
    await type(tester, 'New password', 'short');
    await tapText(tester, 'Set password');
    expect(find.text('Use at least 8 characters'), findsOneWidget);
    expect(server.callsTo('POST /auth/password-reset/confirm'), isEmpty);

    await type(tester, 'New password', 'long-enough');
    await type(tester, 'New password again', 'long-enough');
    await tapText(tester, 'Set password');
    expect(
      server
          .callsTo('POST /auth/password-reset/confirm')
          .single
          .body!['identifier'],
      'C000000001',
    );
    expect(find.textContaining('has expired or was used up'), findsOneWidget);
    expect(find.text('Set password'), findsOneWidget);

    await finish(tester);
  });

  testWidgets('a saver signs up with a photo and confirms their phone', (
    tester,
  ) async {
    await launch(tester);
    fakes.photos.next.add('missing-photo.jpg');
    server
      ..on(
        'POST /savers/register',
        const Reply(201, {
          'id': 'new-1',
          'status': 'PENDING',
          'message': 'Registration received.',
          'phoneVerification': {
            'sentTo': '+256******456',
            'expiresAt': '2026-12-25T07:40:00.000Z',
          },
        }),
      )
      ..on(
        'POST /savers/register/new-1/phone-verification/confirm',
        const Reply(204),
      );

    await tapText(tester, 'New saver? Sign up');
    await tapFilled(tester, 'Sign up');
    expect(find.text('Enter your full name'), findsOneWidget);
    expect(server.callsTo('POST /savers/register'), isEmpty);

    await type(tester, 'Full name', 'Grace Nakato');
    await type(tester, 'Phone number', '0700 123 456');
    await type(tester, 'Username', 'Grace.N');
    await type(tester, 'Password', 'grace-pass1');
    await type(tester, 'Password again', 'grace-pass1');
    await tapText(tester, 'Take photo');
    expect(find.text('Taken'), findsOneWidget);
    await tapFilled(tester, 'Sign up');
    // Sending the photo reads the file: give real time for that.
    await tester.runAsync(
      () => Future<void>.delayed(const Duration(milliseconds: 300)),
    );
    await tester.pumpAndSettle();

    expect(server.callsTo('POST /savers/register').single.body, {
      'fullName': 'Grace Nakato',
      'phone': '+256700123456',
      'username': 'grace.n',
      'password': 'grace-pass1',
      'currencies': ['UGX'],
    });
    // The photo file is gone, so it couldn't be sent.
    expect(find.textContaining("couldn't send your photo"), findsOneWidget);
    expect(fakes.photos.discarded, contains('missing-photo.jpg'));
    expect(
      find.textContaining('We sent a code to +256******456'),
      findsOneWidget,
    );

    await tester.enterText(find.byType(TextField).first, '654321');
    await tapText(tester, 'Confirm');
    expect(
      server
          .callsTo('POST /savers/register/new-1/phone-verification/confirm')
          .single
          .body,
      {'code': '654321'},
    );
    expect(find.text('Thank you'), findsOneWidget);
    expect(find.textContaining('sign in with grace.n'), findsOneWidget);

    await finish(tester);
  });

  testWidgets('a saver chooses the currencies to save in', (tester) async {
    await launch(tester);
    server
      ..on(
        'GET /currencies/public',
        const Reply(200, [
          {'code': 'UGX', 'name': 'Uganda Shilling', 'decimalPlaces': 0},
          {'code': 'USD', 'name': 'US Dollar', 'decimalPlaces': 2},
        ]),
      )
      ..on('POST /savers/register', const Reply(409, {'message': 'Taken'}));

    await tapText(tester, 'New saver? Sign up');
    expect(find.text('Save in'), findsOneWidget);
    final ugx = find.widgetWithText(FilterChip, 'UGX');
    expect(tester.widget<FilterChip>(ugx).selected, isTrue);

    // The last currency ticked stays ticked.
    await tapText(tester, 'UGX');
    expect(tester.widget<FilterChip>(ugx).selected, isTrue);
    await tapText(tester, 'USD');
    expect(find.text('An account in each. Preferred: UGX'), findsOneWidget);

    await type(tester, 'Full name', 'Grace Nakato');
    await type(tester, 'Phone number', '0700123456');
    await type(tester, 'Username', 'grace');
    await type(tester, 'Password', 'grace-pass1');
    await type(tester, 'Password again', 'grace-pass1');
    await tapFilled(tester, 'Sign up');

    expect(server.callsTo('POST /savers/register').single.body!['currencies'], [
      'UGX',
      'USD',
    ]);

    await finish(tester);
  });

  testWidgets('a username or phone already taken is shown on the form', (
    tester,
  ) async {
    await launch(tester);
    server.on(
      'POST /savers/register',
      const Reply(409, {'message': 'This phone number is already registered'}),
    );

    await tapText(tester, 'New saver? Sign up');
    await type(tester, 'Full name', 'Grace Nakato');
    await type(tester, 'Phone number', '0700123456');
    await type(tester, 'Username', 'grace');
    await type(tester, 'Password', 'grace-pass1');
    await type(tester, 'Password again', 'grace-pass1');
    await tapFilled(tester, 'Sign up');

    expect(
      find.text('This phone number is already registered'),
      findsOneWidget,
    );
    expect(find.text('Full name'), findsOneWidget);

    await finish(tester);
  });
}
