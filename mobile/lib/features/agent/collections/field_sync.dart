import 'dart:async';

import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/api/api_client.dart';
import '../registrations/registrations_repo.dart';
import '../savers/saver_directory.dart';
import 'collections_repo.dart';

class FieldSyncState {
  const FieldSyncState({
    this.busy = false,
    this.saverCount = 0,
    this.lastUpdated,
    this.problem,
  });

  final bool busy;
  final int saverCount;

  /// When the saver list was last downloaded.
  final DateTime? lastUpdated;

  /// Why the last refresh didn't work, if it didn't.
  final String? problem;

  FieldSyncState copyWith({
    bool? busy,
    int? saverCount,
    DateTime? lastUpdated,
    String? problem,
  }) => FieldSyncState(
    busy: busy ?? this.busy,
    saverCount: saverCount ?? this.saverCount,
    lastUpdated: lastUpdated ?? this.lastUpdated,
    problem: problem,
  );
}

/// Keeps the field Admin's phone up to date: sends waiting registrations,
/// collections and saver photos, and downloads changes to the saver list.
/// Runs when the home screen opens, on pull to refresh, and every minute
/// while anything is waiting.
class FieldSync extends Notifier<FieldSyncState> {
  static const retryEvery = Duration(minutes: 1);
  Timer? _timer;

  @override
  FieldSyncState build() {
    ref.onDispose(() => _timer?.cancel());
    Future.microtask(_loadLocal);
    return const FieldSyncState();
  }

  Future<void> _loadLocal() async {
    final dir = ref.read(saverDirectoryProvider);
    state = state.copyWith(
      saverCount: await dir.count(),
      lastUpdated: await dir.lastUpdated(),
      problem: state.problem,
    );
  }

  /// Starts the minute-by-minute retry. Safe to call again.
  void startTimer() {
    _timer ??= Timer.periodic(retryEvery, (_) async {
      final repo = ref.read(collectionsRepoProvider);
      final registrations = ref.read(registrationsRepoProvider);
      if (await repo.waitingCount() > 0 || await registrations.hasWork()) {
        await repo.sendWaiting();
        await registrations.uploadPhotos();
      }
    });
  }

  /// Sends what is waiting first (it matters most), then refreshes the
  /// saver list.
  Future<void> refresh() async {
    if (state.busy) return;
    state = state.copyWith(busy: true, problem: state.problem);
    String? problem;
    try {
      await ref.read(collectionsRepoProvider).sendWaiting();
      await ref.read(registrationsRepoProvider).uploadPhotos();
      await ref.read(saverDirectoryProvider).refresh();
    } on DioException catch (e) {
      problem = apiErrorMessage(e, fallback: "Couldn't update the saver list.");
    }
    if (!ref.mounted) return;
    state = state.copyWith(busy: false, problem: problem);
    await _loadLocal();
  }
}

final fieldSyncProvider = NotifierProvider<FieldSync, FieldSyncState>(
  FieldSync.new,
);
