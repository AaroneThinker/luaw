import 'dart:async';

import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../core/auth/models.dart';
import '../core/auth/session.dart';
import '../core/push/push_client.dart';
import '../features/saver/saver_api.dart';
import 'router.dart';

/// Shows a push that arrives while the app is open.
final messengerKeyProvider = Provider<GlobalKey<ScaffoldMessengerState>>(
  (ref) => GlobalKey<ScaffoldMessengerState>(),
);

/// The screen a push is about, for [role].
String pushRoute(PushNote note, Role role) {
  if (role.isStaff) {
    return switch (note.type) {
      'cash_handover_flagged' || 'day_end_flagged' => '/agent/cash',
      _ => '/agent',
    };
  }
  return saverLink(note.data)?.to ?? '/saver/messages';
}

/// Push notifications for whoever is signed in:
///
/// - after sign-in, sends this phone's token to the API (and again when
///   Firebase changes it), so pushes reach the person signed in here;
/// - before sign-out, removes it from the API and ends it on the phone, so
///   nothing more arrives here, even with no signal at that moment;
/// - a push that arrives while the app is open is shown at the bottom,
///   and the saver's balances and unread count reload;
/// - a tapped push opens its screen, once the person is signed in, and is
///   marked read.
class PushController {
  PushController(this._ref) : _hooks = _ref.read(signOutHooksProvider) {
    _hooks.add(_forget);
    _ref.listen<SessionState>(
      sessionProvider,
      (_, next) => _onSession(next),
      fireImmediately: true,
    );
  }

  final Ref _ref;
  final List<Future<void> Function()> _hooks;
  final _subs = <StreamSubscription<Object?>>[];
  PushClient get _push => _ref.read(pushClientProvider);
  Dio get _api => _ref.read(apiProvider);

  /// Who the token was sent for; null while nobody is.
  String? _registeredFor;

  /// The token the API holds for this phone.
  String? _sent;
  bool _started = false;

  /// A tapped push waiting for someone to sign in or unlock.
  PushNote? _pending;

  void _onSession(SessionState session) {
    if (session is! SignedIn) {
      if (session is SignedOut) _registeredFor = null;
      return;
    }
    if (_registeredFor != session.me.id) {
      _registeredFor = session.me.id;
      unawaited(_register());
    }
    final pending = _pending;
    if (pending != null) {
      _pending = null;
      _open(pending, session.me.role);
    }
  }

  Future<void> _register() async {
    final push = _push;
    if (!_started) {
      _started = true;
      final allowed = await push.start();
      if (!_ref.mounted) return;
      if (!allowed) {
        _started = false;
        return;
      }
      _subs
        ..add(push.tokenChanges.listen(_send))
        ..add(push.received.listen(_show))
        ..add(push.opened.listen(_tapped));
      final first = await push.launchedFrom();
      if (first != null) _tapped(first);
    }
    final token = await push.token();
    if (token != null && _ref.mounted) await _send(token);
  }

  Future<void> _send(String token) async {
    if (!_ref.mounted || _ref.read(sessionProvider) is! SignedIn) return;
    final old = _sent;
    try {
      await _api.post<dynamic>(
        '/notifications/me/devices',
        data: {'token': token, 'platform': _push.platform},
      );
      _sent = token;
      // Firebase replaced the token: the old one is no use any more.
      if (old != null && old != token) await _remove(old);
    } on DioException catch (e) {
      debugPrint(
        'Push token not sent (${e.response?.statusCode ?? 'no connection'})',
      );
    }
  }

  Future<void> _remove(String token) async {
    try {
      await _api.delete<dynamic>(
        '/notifications/me/devices/${Uri.encodeComponent(token)}',
      );
    } on DioException {
      // Ending the token on the phone stops pushes anyway.
    }
  }

  Future<void> _forget() async {
    final push = _push;
    final token = _sent ?? (_started ? await push.token() : null);
    if (token != null) await _remove(token);
    await push.deleteToken();
    _sent = null;
    _registeredFor = null;
  }

  void _show(PushNote note) {
    if (!_ref.mounted) return;
    final session = _ref.read(sessionProvider);
    if (session is! SignedIn) return;
    if (!session.me.role.isStaff) {
      _ref
        ..invalidate(unreadCountProvider)
        ..invalidate(myAccountsProvider)
        ..invalidate(myRecentWithdrawalsProvider);
    }
    final text = [?note.title, ?note.body].join('\n');
    if (text.isEmpty) return;
    _ref
        .read(messengerKeyProvider)
        .currentState
        ?.showSnackBar(
          SnackBar(
            content: Text(text),
            duration: const Duration(seconds: 6),
            action: SnackBarAction(
              label: 'Open',
              onPressed: () => _open(note, session.me.role),
            ),
          ),
        );
  }

  void _tapped(PushNote note) {
    if (!_ref.mounted) return;
    final session = _ref.read(sessionProvider);
    if (session is SignedIn) {
      _open(note, session.me.role);
    } else {
      _pending = note;
    }
  }

  void _open(PushNote note, Role role) {
    final id = note.data['notificationId'];
    if (id != null) {
      _api.post<dynamic>('/notifications/me/$id/read').then((_) {
        if (_ref.mounted) _ref.invalidate(unreadCountProvider);
      }, onError: (Object _) {});
    }
    _ref.read(routerProvider).go(pushRoute(note, role));
  }

  void dispose() {
    for (final s in _subs) {
      unawaited(s.cancel());
    }
    _hooks.remove(_forget);
  }
}

final pushControllerProvider = Provider<PushController>((ref) {
  final controller = PushController(ref);
  ref.onDispose(controller.dispose);
  return controller;
});
