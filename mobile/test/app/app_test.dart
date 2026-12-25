import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:luaw/main.dart';
import 'package:material_ui/material_ui.dart';

import '../support/fake_server.dart';
import '../support/harness.dart';

void main() {
  late FakeServer server;
  late Fakes fakes;

  Future<void> launch(
    WidgetTester tester, {
    Map<String, String>? stored,
  }) async {
    fakes = Fakes(stored: stored);
    server = fakes.server;
    await tester.pumpWidget(
      ProviderScope(overrides: fakes.overrides, child: const LuawApp()),
    );
    await tester.pumpAndSettle();
  }

  /// Takes the app down and closes the database. Drift tidies up finished
  /// queries a moment later, so a frame is pumped first.
  Future<void> finish(WidgetTester tester) async {
    await tester.pumpWidget(const SizedBox());
    await tester.pump(const Duration(seconds: 1));
    await fakes.db.close();
  }

  testWidgets('a saver signs in and lands on their home', (tester) async {
    await launch(tester);
    expect(find.text('Sign in'), findsWidgets);

    server
      ..on('POST /auth/login', Reply.ok(tokens('a1')))
      ..on('GET /auth/me', Reply.ok(meJson()));
    await tester.enterText(find.bySemanticsLabel('Username or email'), 'jane');
    await tester.enterText(find.bySemanticsLabel('Password'), 'secret123');
    await tester.tap(find.widgetWithText(FilledButton, 'Sign in'));
    await tester.pumpAndSettle();

    expect(find.text('Hello, Jane'), findsOneWidget);

    await finish(tester);
  });

  testWidgets('empty fields are refused before anything is sent', (
    tester,
  ) async {
    await launch(tester);

    await tester.tap(find.widgetWithText(FilledButton, 'Sign in'));
    await tester.pumpAndSettle();

    expect(find.text('Enter your username or email'), findsOneWidget);
    expect(find.text('Enter your password'), findsOneWidget);
    expect(server.calls, isEmpty);

    await finish(tester);
  });

  testWidgets('staff on a new device are asked for the setup code', (
    tester,
  ) async {
    await launch(tester);
    server
      ..on('POST /auth/login', Reply.ok(tokens('a1')))
      ..on('GET /auth/me', Reply.ok(staffJson()))
      ..on('POST /auth/logout', const Reply(204));

    await tester.enterText(find.bySemanticsLabel('Username or email'), 'peter');
    await tester.enterText(find.bySemanticsLabel('Password'), 'secret123');
    await tester.tap(find.widgetWithText(FilledButton, 'Sign in'));
    await tester.pumpAndSettle();

    expect(find.bySemanticsLabel('Setup code'), findsOneWidget);
    expect(find.textContaining('Enter the setup code'), findsOneWidget);

    await finish(tester);
  });

  testWidgets('a linked device opens on the PIN screen and unlocks', (
    tester,
  ) async {
    await launch(tester, stored: {...linkedDevice});
    expect(find.text('Unlock'), findsWidgets);

    server
      ..on('POST /auth/pin-login', Reply.ok(tokens('a1')))
      ..on('GET /auth/me', Reply.ok(staffJson()));
    await tester.enterText(find.bySemanticsLabel('PIN'), '482915');
    await tester.pumpAndSettle();

    expect(find.text('Hello, Peter'), findsOneWidget);
    expect(server.callsTo('POST /auth/pin-login'), hasLength(1));

    await finish(tester);
  });

  testWidgets('a weak PIN is refused on the set-PIN screen', (tester) async {
    await launch(tester);
    server
      ..on(
        'POST /auth/login',
        Reply.ok(
          tokens(
            'a1',
            device: {'id': 'dev-9', 'secret': 's-9'},
            mustSetPin: true,
          ),
        ),
      )
      ..on('GET /auth/me', Reply.ok(staffJson(hasPin: false)));
    await tester.tap(find.text('Staff: first time on this phone or terminal?'));
    await tester.pumpAndSettle();
    await tester.enterText(find.bySemanticsLabel('Username or email'), 'peter');
    await tester.enterText(find.bySemanticsLabel('Password'), 'secret123');
    await tester.enterText(find.bySemanticsLabel('Setup code'), 'ABCDEF12');
    await tester.tap(find.widgetWithText(FilledButton, 'Sign in'));
    await tester.pumpAndSettle();
    expect(find.text('Choose a PIN'), findsOneWidget);

    await tester.enterText(find.bySemanticsLabel('Your password'), 'secret123');
    await tester.enterText(find.bySemanticsLabel('New PIN'), '123456');
    await tester.enterText(find.bySemanticsLabel('PIN again'), '123456');
    await tester.tap(find.widgetWithText(FilledButton, 'Save PIN'));
    await tester.pumpAndSettle();

    expect(
      find.text(
        'Too easy to guess: it is a straight run of digits. Choose another.',
      ),
      findsOneWidget,
    );
    expect(server.callsTo('PUT /auth/pin'), isEmpty);

    await finish(tester);
  });
}
