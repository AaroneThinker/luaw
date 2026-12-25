import 'package:flutter_test/flutter_test.dart';
import 'package:luaw/core/auth/models.dart';
import 'package:luaw/core/storage/secure_store.dart';

import '../../support/fake_server.dart';
import '../../support/harness.dart';

void main() {
  late Harness h;

  tearDown(() => h.dispose());

  group('at launch', () {
    test('signed out with nothing stored', () async {
      h = Harness();
      expect(await h.start(), isA<SignedOut>());
      expect(h.server.calls, isEmpty);
    });

    test('locked on a linked device with no session', () async {
      h = Harness(stored: {...linkedDevice});
      expect(await h.start(), isA<Locked>());
    });

    test('signed in again with a stored refresh token', () async {
      h = Harness(stored: {StoreKeys.refreshToken: 'r0'});
      h.server
        ..on('POST /auth/refresh', Reply.ok(tokens('a1')))
        ..on('GET /auth/me', Reply.ok(meJson()));

      final state = await h.start();

      expect(state, isA<SignedIn>());
      expect((state as SignedIn).me.firstName, 'Jane');
      expect(h.server.callsTo('POST /auth/refresh').single.body, {
        'refreshToken': 'r0',
      });
      expect(h.server.callsTo('GET /auth/me').single.auth, 'Bearer a1');
      expect(h.store.values[StoreKeys.refreshToken], 'refresh-a1');
    });

    test('a refused refresh signs a saver out', () async {
      h = Harness(stored: {StoreKeys.refreshToken: 'r0'});
      h.server.on(
        'POST /auth/refresh',
        const Reply(401, {'message': 'Invalid refresh token'}),
      );

      final state = await h.start();

      expect(state, isA<SignedOut>());
      expect(
        (state as SignedOut).message,
        'Your session ended. Sign in again.',
      );
      expect(h.store.values.containsKey(StoreKeys.refreshToken), isFalse);
    });

    test('a refused refresh locks a linked device', () async {
      h = Harness(stored: {...linkedDevice, StoreKeys.refreshToken: 'r0'});
      h.server.on(
        'POST /auth/refresh',
        const Reply(401, {'message': 'This device locked. Unlock it.'}),
      );

      final state = await h.start();

      expect(state, isA<Locked>());
      expect((state as Locked).message, 'This device locked. Unlock it.');
      expect(h.store.values[StoreKeys.deviceId], 'dev-1');
    });
  });

  group('signIn', () {
    test('a saver signs in with a password', () async {
      h = Harness();
      await h.start();
      h.server
        ..on('POST /auth/login', Reply.ok(tokens('a1')))
        ..on('GET /auth/me', Reply.ok(meJson()));

      await h.session.signIn(' jane@example.com ', 'secret123');

      expect(h.state, isA<SignedIn>());
      expect(h.server.callsTo('POST /auth/login').single.body, {
        'identifier': 'jane@example.com',
        'password': 'secret123',
      });
      expect(h.store.values[StoreKeys.refreshToken], 'refresh-a1');
    });

    test('shows the API message when the password is wrong', () async {
      h = Harness();
      await h.start();
      h.server.on(
        'POST /auth/login',
        const Reply(401, {'message': 'Invalid credentials'}),
      );

      await expectLater(
        h.session.signIn('jane', 'nope'),
        throwsA(
          isA<SignInProblem>()
              .having((p) => p.message, 'message', 'Invalid credentials')
              .having((p) => p.needsSetupCode, 'needsSetupCode', isFalse),
        ),
      );
      expect(h.state, isA<SignedOut>());
    });

    test('staff link the device with the setup code', () async {
      h = Harness();
      await h.start();
      h.server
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

      await h.session.signIn('peter', 'secret123', setupCode: 'abcd-ef 12');

      expect(h.server.callsTo('POST /auth/login').single.body, {
        'identifier': 'peter',
        'password': 'secret123',
        'enrollmentCode': 'ABCDEF12',
      });
      expect(h.store.values[StoreKeys.deviceId], 'dev-9');
      expect(h.store.values[StoreKeys.deviceSecret], 's-9');
      expect(h.session.hasLinkedDevice, isTrue);
      final state = h.state as SignedIn;
      expect(state.mustSetPin, isTrue);
      expect(state.me.role, Role.admin);
    });

    test('a linked device sends its id and secret by itself', () async {
      h = Harness(stored: {...linkedDevice});
      await h.start();
      h.server
        ..on('POST /auth/login', Reply.ok(tokens('a1')))
        ..on('GET /auth/me', Reply.ok(staffJson()));

      await h.session.signIn('peter', 'secret123');

      expect(h.server.callsTo('POST /auth/login').single.body, {
        'identifier': 'peter',
        'password': 'secret123',
        'deviceId': 'dev-1',
        'deviceSecret': 'secret-1',
      });
      expect(h.state, isA<SignedIn>());
    });

    test('a saver on a linked staff device signs in as a saver', () async {
      h = Harness(stored: {...linkedDevice});
      await h.start();
      h.server
        ..on(
          'POST /auth/login',
          const Reply(400, {
            'message': 'Only staff log in with a registered device',
          }),
        )
        ..on('POST /auth/login', Reply.ok(tokens('a1')))
        ..on('GET /auth/me', Reply.ok(meJson()));

      await h.session.signIn('jane', 'secret123');

      final logins = h.server.callsTo('POST /auth/login');
      expect(logins, hasLength(2));
      expect(logins.last.body!.containsKey('deviceId'), isFalse);
      expect(h.state, isA<SignedIn>());
      expect(h.store.values[StoreKeys.deviceId], 'dev-1');
    });

    test('a device linked to someone else asks for a setup code', () async {
      h = Harness(stored: {...linkedDevice});
      await h.start();
      h.server.on(
        'POST /auth/login',
        const Reply(401, {
          'message':
              'This device is not registered to you or has been deactivated',
        }),
      );

      await expectLater(
        h.session.signIn('mary', 'secret123'),
        throwsA(
          isA<SignInProblem>()
              .having((p) => p.needsSetupCode, 'needsSetupCode', isTrue)
              .having((p) => p.message, 'message', contains('setup code')),
        ),
      );
    });

    test('staff without a linked device are signed out again', () async {
      h = Harness();
      await h.start();
      h.server
        ..on('POST /auth/login', Reply.ok(tokens('a1')))
        ..on('GET /auth/me', Reply.ok(staffJson()))
        ..on('POST /auth/logout', const Reply(204));

      await expectLater(
        h.session.signIn('peter', 'secret123'),
        throwsA(
          isA<SignInProblem>().having(
            (p) => p.needsSetupCode,
            'needsSetupCode',
            isTrue,
          ),
        ),
      );
      expect(h.state, isA<SignedOut>());
      expect(h.server.callsTo('POST /auth/logout'), hasLength(1));
      expect(h.store.values.containsKey(StoreKeys.refreshToken), isFalse);
    });
  });

  group('PIN', () {
    test('unlocks a locked device', () async {
      h = Harness(stored: {...linkedDevice});
      await h.start();
      h.server
        ..on('POST /auth/pin-login', Reply.ok(tokens('a1')))
        ..on('GET /auth/me', Reply.ok(staffJson()));

      await h.session.unlockWithPin('482915');

      expect(h.server.callsTo('POST /auth/pin-login').single.body, {
        'deviceId': 'dev-1',
        'deviceSecret': 'secret-1',
        'pin': '482915',
      });
      expect(h.state, isA<SignedIn>());
    });

    test('a wrong PIN keeps the device locked', () async {
      h = Harness(stored: {...linkedDevice});
      await h.start();
      h.server.on(
        'POST /auth/pin-login',
        const Reply(401, {'message': 'Wrong PIN. 4 tries left.'}),
      );

      await expectLater(
        h.session.unlockWithPin('000001'),
        throwsA(
          isA<SignInProblem>().having(
            (p) => p.message,
            'message',
            'Wrong PIN. 4 tries left.',
          ),
        ),
      );
      expect(h.state, isA<Locked>());
    });

    test('choosing a PIN lets the Admin in', () async {
      h = Harness();
      await h.start();
      h.server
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
        ..on('GET /auth/me', Reply.ok(staffJson(hasPin: false)))
        ..on('PUT /auth/pin', const Reply(204));
      await h.session.signIn('peter', 'secret123', setupCode: 'ABCDEF12');
      h.server.set('GET /auth/me', Reply.ok(staffJson()));

      await h.session.setPin('secret123', '482915');

      expect(h.server.callsTo('PUT /auth/pin').single.body, {
        'password': 'secret123',
        'pin': '482915',
      });
      expect((h.state as SignedIn).mustSetPin, isFalse);
    });
  });

  test('changing the password keeps the session with new tokens', () async {
    h = Harness();
    await h.start();
    h.server
      ..on('POST /auth/login', Reply.ok(tokens('a1')))
      ..on('GET /auth/me', Reply.ok(meJson(mustChangePassword: true)))
      ..on('POST /users/me/password', Reply.ok(tokens('a2')));
    await h.session.signIn('jane', 'Temp1234');
    h.server.set('GET /auth/me', Reply.ok(meJson()));

    await h.session.changePassword('Temp1234', 'my-own-pass');

    expect(h.server.callsTo('POST /users/me/password').single.body, {
      'currentPassword': 'Temp1234',
      'newPassword': 'my-own-pass',
    });
    expect((h.state as SignedIn).me.mustChangePassword, isFalse);
    expect(h.store.values[StoreKeys.refreshToken], 'refresh-a2');
  });

  test('signing out ends the session but keeps the device linked', () async {
    h = Harness(stored: {...linkedDevice});
    await h.start();
    h.server
      ..on('POST /auth/login', Reply.ok(tokens('a1')))
      ..on('GET /auth/me', Reply.ok(staffJson()))
      ..on('POST /auth/logout', const Reply(204));
    await h.session.signIn('peter', 'secret123');

    await h.session.signOut();

    expect(h.server.callsTo('POST /auth/logout').single.body, {
      'refreshToken': 'refresh-a1',
    });
    expect(h.state, isA<SignedOut>());
    expect(h.store.values, linkedDevice);
  });

  test('signing out offline still ends the session here', () async {
    h = Harness(stored: {StoreKeys.refreshToken: 'r0'});
    h.server
      ..on('POST /auth/refresh', Reply.ok(tokens('a1')))
      ..on('GET /auth/me', Reply.ok(meJson()));
    await h.start();
    h.server.offline = true;

    await h.session.signOut();

    expect(h.state, isA<SignedOut>());
    expect(h.store.values, isEmpty);
  });

  test('an expired access token is refreshed during use', () async {
    h = Harness(stored: {StoreKeys.refreshToken: 'r0'});
    h.server
      ..on('POST /auth/refresh', Reply.ok(tokens('a1')))
      ..on('POST /auth/refresh', Reply.ok(tokens('a2')))
      ..on('GET /auth/me', Reply.ok(meJson()))
      ..on(
        'GET /my/accounts',
        (Call c) => c.auth == 'Bearer a2'
            ? const Reply.ok([])
            : const Reply(401, {'message': 'Invalid or expired token'}),
      );
    await h.start();

    final res = await h.session.api.get<List<dynamic>>('/my/accounts');

    expect(res.data, isEmpty);
    expect(h.server.callsTo('POST /auth/refresh'), hasLength(2));
    expect(h.state, isA<SignedIn>());
  });
}
