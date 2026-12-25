import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:luaw/core/auth/models.dart';
import 'package:luaw/core/auth/session.dart';
import 'package:luaw/core/storage/secure_store.dart';

import 'fake_server.dart';

/// A session against a [FakeServer] with an in-memory secure store.
class Harness {
  Harness({Map<String, String>? stored})
    : server = FakeServer(),
      store = MemorySecureStore(stored);

  final FakeServer server;
  final MemorySecureStore store;
  late final ProviderContainer container = ProviderContainer(
    overrides: [
      secureStoreProvider.overrideWithValue(store),
      httpAdapterProvider.overrideWithValue(server),
    ],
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

  void dispose() => container.dispose();
}

const linkedDevice = {
  StoreKeys.deviceId: 'dev-1',
  StoreKeys.deviceSecret: 'secret-1',
};
