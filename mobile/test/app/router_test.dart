import 'package:flutter_test/flutter_test.dart';
import 'package:luaw/app/router.dart';
import 'package:luaw/core/auth/models.dart';

import '../support/fake_server.dart';

void main() {
  final saver = Me.fromJson(meJson());
  final admin = Me.fromJson(staffJson());

  test('loading, signed out and locked each have their screen', () {
    expect(redirectFor(const SessionLoading(), '/saver'), Routes.splash);
    expect(redirectFor(const SessionLoading(), Routes.splash), isNull);
    expect(redirectFor(const SignedOut(), '/agent'), Routes.login);
    expect(redirectFor(const SignedOut(), Routes.login), isNull);
    expect(redirectFor(const SignedOut(), Routes.forgotPassword), isNull);
    expect(redirectFor(const SignedOut(), Routes.signUp), isNull);
    expect(redirectFor(const Locked(), Routes.signUp), Routes.unlock);
    expect(redirectFor(const Locked(), Routes.login), Routes.unlock);
  });

  test('a temporary password comes first, then the PIN', () {
    final temp = Me.fromJson(staffJson()..['mustChangePassword'] = true);
    expect(
      redirectFor(SignedIn(temp, mustSetPin: true), Routes.agent),
      Routes.changePassword,
    );
    expect(
      redirectFor(SignedIn(admin, mustSetPin: true), Routes.agent),
      Routes.setPin,
    );
  });

  test('each role goes to its own home and stays there', () {
    expect(redirectFor(SignedIn(saver), Routes.login), Routes.saver);
    expect(redirectFor(SignedIn(saver), Routes.agent), Routes.saver);
    expect(redirectFor(SignedIn(saver), '/saver/accounts/1'), isNull);
    expect(redirectFor(SignedIn(saver), Routes.signUp), Routes.saver);
    expect(redirectFor(SignedIn(admin), Routes.splash), Routes.agent);
    expect(redirectFor(SignedIn(admin), Routes.setPin), Routes.agent);
    expect(redirectFor(SignedIn(admin), Routes.agent), isNull);
  });
}
