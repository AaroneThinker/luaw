import 'package:flutter_secure_storage/flutter_secure_storage.dart';

/// Small secrets kept between launches: the refresh token and, on a staff
/// phone or POS terminal, the device's id and secret. The Android Keystore
/// and iOS Keychain hold them; nothing secret goes in plain storage.
///
/// The access token is never stored: it lives in memory only.
abstract class SecureStore {
  Future<String?> read(String key);
  Future<void> write(String key, String value);
  Future<void> delete(String key);
}

/// The keys used in [SecureStore].
abstract final class StoreKeys {
  static const refreshToken = 'refresh_token';

  /// Set once, when the device is linked with a setup code. They stay after
  /// signing out: the device remains linked to its Admin.
  static const deviceId = 'device_id';
  static const deviceSecret = 'device_secret';

  /// The saver's card (GET /savers/me) with their user id, so it shows
  /// with no signal. Removed when the session ends.
  static const saverCard = 'saver_card';
}

class DeviceSecureStore implements SecureStore {
  DeviceSecureStore([FlutterSecureStorage? storage])
    : _storage = storage ?? const FlutterSecureStorage();

  final FlutterSecureStorage _storage;

  @override
  Future<String?> read(String key) => _storage.read(key: key);

  @override
  Future<void> write(String key, String value) =>
      _storage.write(key: key, value: value);

  @override
  Future<void> delete(String key) => _storage.delete(key: key);
}

/// For tests, and anywhere secure storage isn't available.
class MemorySecureStore implements SecureStore {
  MemorySecureStore([Map<String, String>? values]) : values = values ?? {};

  final Map<String, String> values;

  @override
  Future<String?> read(String key) async => values[key];

  @override
  Future<void> write(String key, String value) async => values[key] = value;

  @override
  Future<void> delete(String key) async => values.remove(key);
}
