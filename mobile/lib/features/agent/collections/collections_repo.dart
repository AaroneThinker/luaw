import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:drift/drift.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:uuid/uuid.dart';

import '../../../core/api/api_client.dart';
import '../../../core/auth/session.dart';
import '../../../core/location/location.dart';
import '../../../core/storage/local_db.dart';
import '../registrations/registrations_repo.dart';
import '../savers/saver_directory.dart';

/// The receipt the API returns for a collection.
class Receipt {
  const Receipt({
    required this.receiptNumber,
    required this.status,
    required this.note,
    required this.currency,
    required this.amountFormatted,
    required this.balanceAfterFormatted,
    required this.saverName,
    required this.customerNumber,
    required this.accountNumber,
    required this.agentName,
    required this.collectedAt,
  });

  factory Receipt.fromJson(Map<String, dynamic> j) {
    final saver = j['saver'] as Map<String, dynamic>;
    return Receipt(
      receiptNumber: j['receiptNumber'] as String?,
      status: j['status'] as String?,
      note: j['note'] as String?,
      currency: j['currency'] as String,
      amountFormatted: j['amountFormatted'] as String,
      balanceAfterFormatted: j['balanceAfterFormatted'] as String,
      saverName: saver['fullName'] as String,
      customerNumber: saver['customerNumber'] as String?,
      accountNumber: j['accountNumber'] as String,
      agentName: (j['agent'] as Map<String, dynamic>)['fullName'] as String,
      collectedAt: DateTime.parse(j['collectedAt'] as String).toLocal(),
    );
  }

  final String? receiptNumber;

  /// APPROVED, PENDING (above a limit: not in the balance until the Super
  /// Admin approves it), REJECTED or REVERSED.
  final String? status;
  final String? note;
  final String currency;
  final String amountFormatted;
  final String balanceAfterFormatted;
  final String saverName;
  final String? customerNumber;
  final String accountNumber;
  final String agentName;
  final DateTime collectedAt;

  bool get awaitingApproval => status == 'PENDING';
}

extension LocalCollectionReceipt on LocalCollection {
  Receipt? get parsedReceipt => receipt == null
      ? null
      : Receipt.fromJson(jsonDecode(receipt!) as Map<String, dynamic>);
}

/// The server refused a collection while the Admin is still with the
/// saver. Nothing was kept: fix it and record it again.
class CollectionRefused implements Exception {
  const CollectionRefused(this.message);
  final String message;

  @override
  String toString() => message;
}

/// What one round of sending the queue did.
class SyncOutcome {
  const SyncOutcome({
    this.sent = 0,
    this.refused = 0,
    this.left = 0,
    this.offline = false,
  });

  final int sent;
  final int refused;

  /// Still waiting: the server asked for them again later, or the network
  /// dropped.
  final int left;
  final bool offline;
}

/// The API's time format: UTC with milliseconds.
String apiTime(DateTime t) => DateTime.fromMillisecondsSinceEpoch(
  t.millisecondsSinceEpoch,
  isUtc: true,
).toIso8601String();

/// Records collections and sends the device's queue.
///
/// Every collection is saved on the device first, then sent straight away
/// with POST /collections. Without a connection it waits on the device and
/// goes later with POST /sync, under the same idempotency key, so it is
/// never saved twice. The sync also carries saver registrations made
/// offline, ahead of the collections, which may be for those savers.
class CollectionsRepo {
  CollectionsRepo(
    this._db,
    this._api,
    this._location,
    this._clock,
    this._registrations,
  );

  final LocalDb _db;
  final Dio _api;
  final LocationService _location;
  final DateTime Function() _clock;
  final RegistrationsRepo _registrations;
  static const _uuid = Uuid();
  static const batchSize = 100;

  Future<void>? _sending;

  /// Records cash just taken from a saver and returns the collection's key.
  ///
  /// Sent at once when online. Kept on the device when the server can't be
  /// reached or has trouble. Throws [CollectionRefused], keeping nothing,
  /// when the server says no (a frozen account, too many decimals...).
  Future<String> record({
    required SaverWithAccounts saver,
    required LocalAccount account,
    required String amount,
  }) async {
    final key = _uuid.v4();
    final place = await _location.current();
    final collectedAt = _clock();
    await _db
        .into(_db.collections)
        .insert(
          CollectionsCompanion.insert(
            key: key,
            state: CollectionState.waiting,
            saverId: saver.saver.id,
            saverName: saver.saver.fullName,
            customerNumber: Value(saver.saver.customerNumber),
            accountId: account.id,
            accountNumber: account.accountNumber,
            currency: account.currency,
            amount: amount,
            collectedAt: collectedAt,
            latitude: Value(place?.latitude),
            longitude: Value(place?.longitude),
          ),
        );

    // A saver the server hasn't numbered yet has no account id to send:
    // the sync sends their registration first, then this collection.
    if (isLocalId(account.id)) {
      await sendWaiting();
      return key;
    }

    try {
      final res = await _api.post<Map<String, dynamic>>(
        '/collections',
        data: {
          'idempotencyKey': key,
          'accountId': account.id,
          ..._body(amount, collectedAt, place?.latitude, place?.longitude),
        },
      );
      await _markSent(key, res.data!);
    } on DioException catch (e) {
      if (_refusedNow(e)) {
        await _remove(key);
        throw CollectionRefused(
          apiErrorMessage(e, fallback: 'The collection was refused.'),
        );
      }
      // Offline, or the server had trouble: it waits on the device.
    }
    return key;
  }

  /// Sends what is waiting, oldest first, in batches. Only one round runs
  /// at a time; a second call joins it.
  Future<SyncOutcome> sendWaiting() async {
    if (_sending != null) {
      await _sending;
      return SyncOutcome(left: await waitingCount());
    }
    late SyncOutcome outcome;
    final run = _send().then((o) => outcome = o);
    _sending = run.whenComplete(() => _sending = null);
    await _sending;
    return outcome;
  }

  Future<SyncOutcome> _send() async {
    var sent = 0, refused = 0;
    final tried = <String>{};
    while (true) {
      // Registrations first: collections may be for those savers.
      final registrations = await _registrations.waitingItems(batchSize);
      final batch = registrations.length == batchSize
          ? const <LocalCollection>[]
          : await (_db.select(_db.collections)
                  ..where(
                    (c) =>
                        c.state.equals(CollectionState.waiting) &
                        c.key.isNotIn(tried),
                  )
                  ..orderBy([(c) => OrderingTerm.asc(c.collectedAt)])
                  ..limit(batchSize - registrations.length))
                .get();
      if (batch.isEmpty && registrations.isEmpty) break;
      tried.addAll(batch.map((c) => c.key));

      final Map<String, dynamic> res;
      try {
        res = (await _api.post<Map<String, dynamic>>(
          '/sync',
          data: {
            'items': [
              ...registrations,
              for (final c in batch)
                {
                  'type': 'collection',
                  'idempotencyKey': c.key,
                  'data': {
                    ..._accountOf(c),
                    ..._body(c.amount, c.collectedAt, c.latitude, c.longitude),
                  },
                },
            ],
          },
        )).data!;
      } on DioException catch (e) {
        return SyncOutcome(
          sent: sent,
          refused: refused,
          left: await waitingCount(),
          offline: e.response == null,
        );
      }

      var registrationsLeft = false;
      for (final r in (res['results'] as List).cast<Map<String, dynamic>>()) {
        final key = r['idempotencyKey'] as String;
        if (r['type'] == 'saver_registration') {
          switch (r['status']) {
            case 'ACCEPTED' || 'DUPLICATE':
              await _registrations.markSent(
                key,
                r['result'] as Map<String, dynamic>,
              );
            case 'REJECTED':
              await _registrations.markRefused(key, r['error'] as String?);
            default: // RETRY
              registrationsLeft = true;
              await _registrations.noteRetry(key, r['error'] as String?);
          }
          continue;
        }
        switch (r['status']) {
          case 'ACCEPTED' || 'DUPLICATE':
            await _markSent(key, r['result'] as Map<String, dynamic>);
            sent++;
          case 'REJECTED':
            await (_db.update(
              _db.collections,
            )..where((c) => c.key.equals(key))).write(
              CollectionsCompanion(
                state: const Value(CollectionState.refused),
                error: Value(r['error'] as String?),
              ),
            );
            refused++;
          default: // RETRY: try again next round
            await (_db.update(
              _db.collections,
            )..where((c) => c.key.equals(key))).write(
              CollectionsCompanion(error: Value(r['error'] as String?)),
            );
        }
      }
      // The server wants those registrations again later; sending them
      // again now would only loop.
      if (registrationsLeft) break;
    }
    return SyncOutcome(
      sent: sent,
      refused: refused,
      left: await waitingCount(),
    );
  }

  /// Takes a refused collection off the list once the Admin has seen it.
  Future<void> dismiss(String key) =>
      (_db.delete(_db.collections)..where(
            (c) => c.key.equals(key) & c.state.equals(CollectionState.refused),
          ))
          .go();

  Future<int> waitingCount() async {
    final n = _db.collections.key.count();
    final row =
        await (_db.selectOnly(_db.collections)
              ..addColumns([n])
              ..where(_db.collections.state.equals(CollectionState.waiting)))
            .getSingle();
    return row.read(n) ?? 0;
  }

  /// Collections recorded today on this device, newest first, plus any
  /// still waiting or refused from earlier days.
  Stream<List<LocalCollection>> watchToday() {
    final now = _clock();
    final midnight = DateTime(now.year, now.month, now.day);
    return (_db.select(_db.collections)
          ..where(
            (c) =>
                c.collectedAt.isBiggerOrEqualValue(midnight) |
                c.state.isNotValue(CollectionState.sent),
          )
          ..orderBy([(c) => OrderingTerm.desc(c.collectedAt)]))
        .watch();
  }

  Stream<LocalCollection?> watchOne(String key) => (_db.select(
    _db.collections,
  )..where((c) => c.key.equals(key))).watchSingleOrNull();

  /// The account a queued collection goes into: its id, or for a saver the
  /// server hasn't numbered yet, their registration and the currency.
  static Map<String, dynamic> _accountOf(LocalCollection c) =>
      isLocalId(c.accountId)
      ? {'saverKey': registrationKeyOf(c.accountId), 'currency': c.currency}
      : {'accountId': c.accountId};

  Map<String, dynamic> _body(
    String amount,
    DateTime collectedAt,
    double? latitude,
    double? longitude,
  ) => {
    'amount': amount,
    'collectedAt': apiTime(collectedAt),
    'latitude': ?latitude,
    'longitude': ?longitude,
  };

  Future<void> _markSent(String key, Map<String, dynamic> receipt) =>
      (_db.update(_db.collections)..where((c) => c.key.equals(key))).write(
        CollectionsCompanion(
          state: const Value(CollectionState.sent),
          receipt: Value(jsonEncode(receipt)),
          error: const Value(null),
        ),
      );

  Future<void> _remove(String key) =>
      (_db.delete(_db.collections)..where((c) => c.key.equals(key))).go();

  /// A clear no from the server, as opposed to trouble reaching it. A 401
  /// is not one: the session locked, and the collection waits for the
  /// unlock.
  static bool _refusedNow(DioException e) =>
      const {400, 403, 404, 409, 422}.contains(e.response?.statusCode);
}

final collectionsRepoProvider = Provider<CollectionsRepo>(
  (ref) => CollectionsRepo(
    ref.watch(localDbProvider),
    ref.watch(apiProvider),
    ref.watch(locationProvider),
    ref.watch(clockProvider),
    ref.watch(registrationsRepoProvider),
  ),
);

final todaysCollectionsProvider = StreamProvider<List<LocalCollection>>(
  (ref) => ref.watch(collectionsRepoProvider).watchToday(),
);

final collectionProvider = StreamProvider.family<LocalCollection?, String>(
  (ref, key) => ref.watch(collectionsRepoProvider).watchOne(key),
);

final currenciesProvider = StreamProvider<Map<String, LocalCurrency>>((ref) {
  final db = ref.watch(localDbProvider);
  return db
      .select(db.currencies)
      .watch()
      .map((rows) => {for (final c in rows) c.code: c});
});
