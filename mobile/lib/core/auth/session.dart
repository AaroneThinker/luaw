import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../api/api_client.dart';
import '../config/env.dart';
import '../storage/secure_store.dart';
import 'models.dart';

/// Replaced in tests with a [MemorySecureStore].
final secureStoreProvider = Provider<SecureStore>((ref) => DeviceSecureStore());

/// Replaced in tests with a fake server.
final httpAdapterProvider = Provider<HttpClientAdapter?>((ref) => null);

final sessionProvider = NotifierProvider<SessionController, SessionState>(
  SessionController.new,
);

/// The API client, signed in as the current user.
/// Work to do while still signed in, just before signing out: push
/// notifications add stopping pushes to this phone. Each gets a few seconds
/// and a failure doesn't stop the sign-out.
final signOutHooksProvider = Provider<List<Future<void> Function()>>(
  (ref) => [],
);

final apiProvider = Provider<Dio>(
  (ref) => ref.watch(sessionProvider.notifier).api,
);

const _notYourDevice =
    'This device is not registered to you or has been deactivated';
const _staffOnlyDevice = 'Only staff log in with a registered device';

/// Signs people in and out and keeps the tokens.
///
/// - Savers sign in with their password; the refresh token keeps them
///   signed in between launches.
/// - Staff sign in on a linked phone or POS terminal. The first time they
///   enter the setup code from the Super Admin; the device then gets a
///   secret, kept in secure storage, that goes with every later sign-in.
/// - An Admin on a device chooses a PIN before anything else, and unlocks
///   with it after the server locks the session (15 minutes without use).
class SessionController extends Notifier<SessionState> implements TokenSource {
  late SecureStore _store;
  late Dio api;
  String? _accessToken;
  String? _deviceId;
  String? _deviceSecret;
  String? _lastName;

  @override
  SessionState build() {
    _store = ref.watch(secureStoreProvider);
    api = createApiClient(
      baseUrl: apiBaseUrl,
      tokens: this,
      adapter: ref.watch(httpAdapterProvider),
    );
    Future.microtask(_start);
    return const SessionLoading();
  }

  /// The device is linked to its Admin (has a secret).
  bool get hasLinkedDevice => _deviceId != null && _deviceSecret != null;

  @override
  String? get accessToken => _accessToken;

  Future<void> _start() async {
    _deviceId = await _store.read(StoreKeys.deviceId);
    _deviceSecret = await _store.read(StoreKeys.deviceSecret);
    final refresh = await _store.read(StoreKeys.refreshToken);
    if (!ref.mounted) return;
    if (refresh == null) {
      state = hasLinkedDevice ? const Locked() : const SignedOut();
      return;
    }
    if (await refreshAccessToken() == null || !ref.mounted) return;
    try {
      final me = await _fetchMe();
      if (ref.mounted) state = SignedIn(me);
    } on DioException {
      if (!ref.mounted) return;
      // Offline at launch, say: start again from the sign-in screen.
      _accessToken = null;
      state = hasLinkedDevice ? const Locked() : const SignedOut();
    }
  }

  @override
  Future<String?> refreshAccessToken() async {
    final refresh = await _store.read(StoreKeys.refreshToken);
    if (refresh == null) return null;
    try {
      final res = await api.post<Map<String, dynamic>>(
        '/auth/refresh',
        data: {'refreshToken': refresh},
      );
      await _saveTokens(res.data!);
      return _accessToken;
    } on DioException catch (e) {
      if (e.response == null) return null; // offline: keep the session
      await _endLocally();
      state = hasLinkedDevice
          ? Locked(name: _lastName, message: apiErrorMessage(e))
          : const SignedOut(message: 'Your session ended. Sign in again.');
      return null;
    }
  }

  /// Signs in with a username or email and password. Staff add the setup
  /// code the first time on a device; after that the device's secret is
  /// sent on its own.
  Future<void> signIn(
    String identifier,
    String password, {
    String? setupCode,
  }) async {
    final code = setupCode?.replaceAll(RegExp(r'[\s-]'), '').toUpperCase();
    final useCode = code != null && code.isNotEmpty;
    final body = <String, dynamic>{
      'identifier': identifier.trim(),
      'password': password,
      if (useCode) 'enrollmentCode': code,
      if (!useCode && hasLinkedDevice) ...{
        'deviceId': _deviceId,
        'deviceSecret': _deviceSecret,
      },
    };

    Map<String, dynamic> result;
    try {
      result = await _login(body);
    } on DioException catch (e) {
      final message = apiErrorMessage(e);
      // A saver on a phone that is linked for staff: sign in as a saver.
      if (message == _staffOnlyDevice && body.containsKey('deviceId')) {
        body
          ..remove('deviceId')
          ..remove('deviceSecret');
        try {
          result = await _login(body);
        } on DioException catch (e2) {
          throw SignInProblem(apiErrorMessage(e2));
        }
      } else {
        throw SignInProblem(
          message == _notYourDevice
              ? 'This phone or terminal is linked to someone else, or was '
                    'deactivated. Ask the Super Admin for a new setup code.'
              : message,
          needsSetupCode: message == _notYourDevice,
        );
      }
    }

    final device = result['device'];
    if (device is Map) {
      _deviceId = device['id'] as String;
      _deviceSecret = device['secret'] as String;
      await _store.write(StoreKeys.deviceId, _deviceId!);
      await _store.write(StoreKeys.deviceSecret, _deviceSecret!);
    }
    await _saveTokens(result);
    final me = await _fetchMe();

    final onDevice = useCode || body.containsKey('deviceId');
    if (me.role.isStaff && !onDevice) {
      await signOut();
      throw const SignInProblem(
        'Staff sign in on a registered phone or terminal. Enter the setup '
        'code the Super Admin gave you for this device.',
        needsSetupCode: true,
      );
    }
    state = SignedIn(me, mustSetPin: result['mustSetPin'] == true);
  }

  /// Unlocks a linked staff device with the PIN.
  Future<void> unlockWithPin(String pin) async {
    if (!hasLinkedDevice) {
      throw const SignInProblem('Sign in with your password.');
    }
    try {
      final res = await api.post<Map<String, dynamic>>(
        '/auth/pin-login',
        data: {
          'deviceId': _deviceId,
          'deviceSecret': _deviceSecret,
          'pin': pin,
        },
      );
      await _saveTokens(res.data!);
      state = SignedIn(await _fetchMe());
    } on DioException catch (e) {
      throw SignInProblem(apiErrorMessage(e));
    }
  }

  /// From the lock screen: sign in with the password instead. The device
  /// stays linked.
  void usePassword() => state = const SignedOut();

  /// Chooses the PIN (staff on a device). Needs the password.
  Future<void> setPin(String password, String pin) async {
    try {
      await api.put<dynamic>(
        '/auth/pin',
        data: {'password': password, 'pin': pin},
      );
      state = SignedIn(await _fetchMe());
    } on DioException catch (e) {
      throw SignInProblem(apiErrorMessage(e));
    }
  }

  /// Chooses a new password. Every other session ends; this one gets new
  /// tokens.
  Future<void> changePassword(String current, String next) async {
    try {
      final res = await api.post<Map<String, dynamic>>(
        '/users/me/password',
        data: {'currentPassword': current, 'newPassword': next},
      );
      await _saveTokens(res.data!);
      final me = await _fetchMe();
      final now = state;
      state = SignedIn(
        me,
        mustSetPin: now is SignedIn && now.mustSetPin && !me.hasPin,
      );
    } on DioException catch (e) {
      throw SignInProblem(apiErrorMessage(e));
    }
  }

  /// Reads who is signed in again, after their details changed (a phone
  /// confirmed, say).
  Future<void> reloadMe() async {
    final now = state;
    if (now is! SignedIn) return;
    final me = await _fetchMe();
    state = SignedIn(me, mustSetPin: now.mustSetPin && !me.hasPin);
  }

  /// Signs out on the server too. A linked device stays linked.
  Future<void> signOut() async {
    for (final hook in ref.read(signOutHooksProvider)) {
      try {
        await hook().timeout(const Duration(seconds: 5));
      } catch (_) {
        // Offline, say: sign out anyway.
      }
    }
    final refresh = await _store.read(StoreKeys.refreshToken);
    if (refresh != null) {
      try {
        await api.post<dynamic>(
          '/auth/logout',
          data: {'refreshToken': refresh},
        );
      } on DioException {
        // Offline: the token still ends here, and expires on the server.
      }
    }
    await _endLocally();
    state = const SignedOut();
  }

  Future<Map<String, dynamic>> _login(Map<String, dynamic> body) async =>
      (await api.post<Map<String, dynamic>>('/auth/login', data: body)).data!;

  Future<Me> _fetchMe() async {
    final res = await api.get<Map<String, dynamic>>('/auth/me');
    final me = Me.fromJson(res.data!);
    _lastName = me.firstName;
    return me;
  }

  Future<void> _saveTokens(Map<String, dynamic> pair) async {
    _accessToken = pair['accessToken'] as String;
    await _store.write(StoreKeys.refreshToken, pair['refreshToken'] as String);
  }

  Future<void> _endLocally() async {
    _accessToken = null;
    await _store.delete(StoreKeys.refreshToken);
    await _store.delete(StoreKeys.saverCard);
  }
}
