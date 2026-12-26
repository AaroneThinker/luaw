import 'dart:async';

import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

/// A push notification the app received or the person tapped.
class PushNote {
  const PushNote({this.title, this.body, this.data = const {}});

  final String? title;
  final String? body;

  /// From the API: `type`, `notificationId`, and the ids of what it is
  /// about (`accountId`, `withdrawalId`, `month`...). Values are strings.
  final Map<String, String> data;

  String? get type => data['type'];
}

/// Push notifications on this phone. Firebase Cloud Messaging when the
/// app was built with a Firebase project (see [FirebaseSettings]); off
/// otherwise, and in tests.
abstract class PushClient {
  /// Starts push and asks the person to allow notifications (Android 13+,
  /// iOS). Returns false when push is off or they said no.
  Future<bool> start();

  /// This app's token, for `POST /notifications/me/devices`.
  Future<String?> token();

  /// Firebase replaced the token: send the new one.
  Stream<String> get tokenChanges;

  /// Arrived while the app was open. The phone shows nothing by itself
  /// then, so the app does.
  Stream<PushNote> get received;

  /// Tapped in the notification shade while the app was in the background.
  Stream<PushNote> get opened;

  /// Tapped while the app was closed, which started it. Read once.
  Future<PushNote?> launchedFrom();

  /// Ends this token, so nothing more arrives here even if the server
  /// still holds it. A new one comes with the next [token].
  Future<void> deleteToken();

  /// Web, Android or iOS, as the API names them.
  String get platform;
}

/// The Firebase project the app talks to, from `--dart-define`s. They are
/// not secrets (every installed app carries them), but they belong to
/// whoever runs LUAW, so they aren't in the code. Leave them out and the
/// app runs without push.
class FirebaseSettings {
  static const apiKey = String.fromEnvironment('FIREBASE_API_KEY');
  static const projectId = String.fromEnvironment('FIREBASE_PROJECT_ID');
  static const senderId = String.fromEnvironment(
    'FIREBASE_MESSAGING_SENDER_ID',
  );
  static const androidAppId = String.fromEnvironment('FIREBASE_ANDROID_APP_ID');
  static const iosAppId = String.fromEnvironment('FIREBASE_IOS_APP_ID');
  static const iosBundleId = String.fromEnvironment('FIREBASE_IOS_BUNDLE_ID');

  /// The options for this phone, or null when the build has none.
  static FirebaseOptions? forThisPhone() {
    final appId = switch (defaultTargetPlatform) {
      TargetPlatform.android => androidAppId,
      TargetPlatform.iOS => iosAppId,
      _ => '',
    };
    if (kIsWeb ||
        apiKey.isEmpty ||
        projectId.isEmpty ||
        senderId.isEmpty ||
        appId.isEmpty) {
      return null;
    }
    return FirebaseOptions(
      apiKey: apiKey,
      appId: appId,
      messagingSenderId: senderId,
      projectId: projectId,
      iosBundleId: iosBundleId.isEmpty ? null : iosBundleId,
    );
  }
}

PushNote _note(RemoteMessage m) => PushNote(
  title: m.notification?.title,
  body: m.notification?.body,
  data: {for (final e in m.data.entries) e.key: '${e.value}'},
);

/// Uses FCM registration tokens, which the API's firebase-admin sends to.
/// FlutterFire 17 marks that API deprecated in favour of sending by
/// installation id (off by default, and a server change); it still works.
class FirebasePushClient implements PushClient {
  FirebasePushClient(this._options);

  final FirebaseOptions _options;
  FirebaseMessaging? _messaging;

  @override
  Future<bool> start() async {
    try {
      if (Firebase.apps.isEmpty) {
        await Firebase.initializeApp(options: _options);
      }
      final messaging = _messaging ??= FirebaseMessaging.instance;
      final settings = await messaging.requestPermission();
      return settings.authorizationStatus == AuthorizationStatus.authorized ||
          settings.authorizationStatus == AuthorizationStatus.provisional;
    } catch (e) {
      // No Google Play services, no network for the first token, a
      // misconfigured project: the app works on without push.
      debugPrint('Push could not start: $e');
      return false;
    }
  }

  @override
  Future<String?> token() async {
    try {
      // ignore: deprecated_member_use
      return await _messaging?.getToken();
    } catch (e) {
      debugPrint('No push token: $e');
      return null;
    }
  }

  @override
  Stream<String> get tokenChanges =>
      // ignore: deprecated_member_use
      _messaging?.onTokenRefresh ?? const Stream.empty();

  @override
  Stream<PushNote> get received => FirebaseMessaging.onMessage.map(_note);

  @override
  Stream<PushNote> get opened =>
      FirebaseMessaging.onMessageOpenedApp.map(_note);

  @override
  Future<PushNote?> launchedFrom() async {
    final m = await _messaging?.getInitialMessage();
    return m == null ? null : _note(m);
  }

  @override
  Future<void> deleteToken() async {
    try {
      // ignore: deprecated_member_use
      await _messaging?.deleteToken();
    } catch (e) {
      debugPrint('Push token not deleted: $e');
    }
  }

  @override
  String get platform =>
      defaultTargetPlatform == TargetPlatform.iOS ? 'IOS' : 'ANDROID';
}

/// No Firebase project in this build: push is off.
class NoPushClient implements PushClient {
  const NoPushClient();

  @override
  Future<bool> start() async => false;
  @override
  Future<String?> token() async => null;
  @override
  Stream<String> get tokenChanges => const Stream.empty();
  @override
  Stream<PushNote> get received => const Stream.empty();
  @override
  Stream<PushNote> get opened => const Stream.empty();
  @override
  Future<PushNote?> launchedFrom() async => null;
  @override
  Future<void> deleteToken() async {}
  @override
  String get platform => 'ANDROID';
}

final pushClientProvider = Provider<PushClient>((ref) {
  final options = FirebaseSettings.forThisPhone();
  return options == null ? const NoPushClient() : FirebasePushClient(options);
});
