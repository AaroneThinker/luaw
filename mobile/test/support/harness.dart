import 'dart:async';
import 'dart:typed_data';

import 'package:drift/drift.dart' show driftRuntimeOptions;
import 'package:drift/native.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_riverpod/misc.dart' show Override;
import 'package:luaw/core/auth/models.dart';
import 'package:luaw/core/auth/session.dart';
import 'package:luaw/core/display/brightness.dart';
import 'package:luaw/core/files/file_sharer.dart';
import 'package:luaw/core/location/location.dart';
import 'package:luaw/core/photos/photo_taker.dart';
import 'package:luaw/core/push/push_client.dart';
import 'package:luaw/core/scanning/qr_scanner.dart';
import 'package:luaw/core/storage/local_db.dart';
import 'package:luaw/core/storage/secure_store.dart';

import 'fake_server.dart';

/// A fixed place, or none.
class FakeLocation implements LocationService {
  GeoPoint? point = const GeoPoint(0.3476, 32.5825);

  @override
  Future<GeoPoint?> current() async => point;
}

/// A camera that "takes" the paths queued in [next], and remembers what
/// was discarded. Paths need not exist unless they are uploaded.
class FakePhotos implements PhotoTaker {
  final next = <String>[];
  final taken = <String>[];
  final discarded = <String>[];

  @override
  Future<String?> take(String name) async {
    if (next.isEmpty) return null;
    final path = next.removeAt(0);
    taken.add(name);
    return path;
  }

  @override
  Future<void> discard(String? path) async {
    if (path != null) discarded.add(path);
  }
}

/// A share sheet that remembers what it was given.
class FakeSharer implements FileSharer {
  final shared = <(String, int)>[];

  @override
  Future<void> share(
    Uint8List bytes,
    String fileName, {
    String? subject,
  }) async => shared.add((fileName, bytes.length));
}

/// Push on a phone, driven by the test: [allowed] is the answer to the
/// permission prompt, [tokenNow] the current token; [deliver], [tap] and
/// [refresh] act like Firebase.
class FakePush implements PushClient {
  bool allowed = true;
  String? tokenNow = 'push-1';
  PushNote? launch;
  int starts = 0;
  int deleted = 0;
  final _tokens = StreamController<String>.broadcast();
  final _received = StreamController<PushNote>.broadcast();
  final _opened = StreamController<PushNote>.broadcast();

  void refresh(String token) {
    tokenNow = token;
    _tokens.add(token);
  }

  void deliver(PushNote note) => _received.add(note);
  void tap(PushNote note) => _opened.add(note);

  @override
  Future<bool> start() async {
    starts++;
    return allowed;
  }

  @override
  Future<String?> token() async => tokenNow;
  @override
  Stream<String> get tokenChanges => _tokens.stream;
  @override
  Stream<PushNote> get received => _received.stream;
  @override
  Stream<PushNote> get opened => _opened.stream;

  @override
  Future<PushNote?> launchedFrom() async {
    final first = launch;
    launch = null;
    return first;
  }

  @override
  Future<void> deleteToken() async {
    deleted++;
    tokenNow = 'push-${deleted + 1}';
  }

  @override
  String get platform => 'ANDROID';
}

/// Screen brightness, remembered: true while raised.
class FakeScreenLight implements ScreenLight {
  bool raised = false;
  int raises = 0;

  @override
  Future<void> raise() async {
    raised = true;
    raises++;
  }

  @override
  Future<void> restore() async => raised = false;
}

/// The camera: each scan reads the next code queued in [codes], or comes
/// back with nothing (the person went back) when none is left.
class FakeScanner {
  final codes = <String>[];
  int scans = 0;

  Future<String?> scan(Object _) async {
    scans++;
    return codes.isEmpty ? null : codes.removeAt(0);
  }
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
  final photos = FakePhotos();
  final sharer = FakeSharer();
  final push = FakePush();
  final light = FakeScreenLight();
  final scanner = FakeScanner();
  DateTime now = testNow;

  List<Override> get overrides => [
    secureStoreProvider.overrideWithValue(store),
    httpAdapterProvider.overrideWithValue(server),
    localDbProvider.overrideWithValue(db),
    locationProvider.overrideWithValue(location),
    clockProvider.overrideWithValue(() => now),
    photoTakerProvider.overrideWithValue(photos),
    fileSharerProvider.overrideWithValue(sharer),
    pushClientProvider.overrideWithValue(push),
    screenLightProvider.overrideWithValue(light),
    qrScanProvider.overrideWithValue(scanner.scan),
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
