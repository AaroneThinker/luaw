import 'package:drift/drift.dart' show driftRuntimeOptions;
import 'package:drift/native.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_riverpod/misc.dart' show Override;
import 'package:luaw/core/auth/models.dart';
import 'package:luaw/core/auth/session.dart';
import 'package:luaw/core/location/location.dart';
import 'package:luaw/core/storage/local_db.dart';
import 'package:luaw/core/storage/secure_store.dart';

import 'fake_server.dart';

/// A fixed place, or none.
class FakeLocation implements LocationService {
  GeoPoint? point = const GeoPoint(0.3476, 32.5825);

  @override
  Future<GeoPoint?> current() async => point;
}

/// The time the tests run at: 25 Dec 2026, 10:30 on the phone.
final testNow = DateTime(2026, 12, 25, 10, 30);

/// An empty database in memory.
LocalDb memoryDb() {
  driftRuntimeOptions.dontWarnAboutMultipleDatabases = true;
  return LocalDb(NativeDatabase.memory());
}

/// Everything the app reads from the outside world, faked: the API, secure
/// storage, the database, GPS and the clock.
class Fakes {
  Fakes({Map<String, String>? stored})
    : server = FakeServer(),
      store = MemorySecureStore(stored),
      db = memoryDb();

  final FakeServer server;
  final MemorySecureStore store;
  final LocalDb db;
  final location = FakeLocation();
  DateTime now = testNow;

  List<Override> get overrides => [
    secureStoreProvider.overrideWithValue(store),
    httpAdapterProvider.overrideWithValue(server),
    localDbProvider.overrideWithValue(db),
    locationProvider.overrideWithValue(location),
    clockProvider.overrideWithValue(() => now),
  ];
}

/// A session against a [FakeServer] with an in-memory secure store.
class Harness {
  Harness({Map<String, String>? stored}) : fakes = Fakes(stored: stored);

  final Fakes fakes;
  FakeServer get server => fakes.server;
  MemorySecureStore get store => fakes.store;
  LocalDb get db => fakes.db;

  late final ProviderContainer container = ProviderContainer(
    overrides: fakes.overrides,
  );

  SessionController get session => container.read(sessionProvider.notifier);
  SessionState get state => container.read(sessionProvider);

  /// Starts the session and waits until it has read what was stored.
  Future<SessionState> start() async {
    container.read(sessionProvider);
    for (var i = 0; i < 100 && state is SessionLoading; i++) {
      await Future<void>.delayed(Duration.zero);
    }
    return state;
  }

  Future<void> dispose() async {
    container.dispose();
    await db.close();
  }
}

const linkedDevice = {
  StoreKeys.deviceId: 'dev-1',
  StoreKeys.deviceSecret: 'secret-1',
};
