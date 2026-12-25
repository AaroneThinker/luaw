import 'package:dio/dio.dart';
import 'package:drift/drift.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/auth/session.dart';
import '../../../core/location/location.dart';
import '../../../core/storage/local_db.dart';

/// A saver with the accounts money can be collected into.
class SaverWithAccounts {
  const SaverWithAccounts(this.saver, this.accounts);

  final LocalSaver saver;
  final List<LocalAccount> accounts;

  /// Accounts that take collections (not frozen or closed).
  List<LocalAccount> get openAccounts =>
      accounts.where((a) => a.status == 'ACTIVE').toList();
}

abstract final class _Keys {
  static const since = 'savers_since';
  static const updatedAt = 'savers_updated_at';
}

/// The savers this device can find offline: downloaded from
/// GET /sync/savers (only what changed since last time) and searched in the
/// local database.
class SaverDirectory {
  SaverDirectory(this._db, this._api, this._clock);

  final LocalDb _db;
  final Dio _api;
  final DateTime Function() _clock;

  /// Downloads savers changed since the last download, and the currencies.
  /// Throws a DioException when the server can't be reached.
  Future<void> refresh() async {
    final currencies = await _api.get<List<dynamic>>('/currencies');
    await _db.transaction(() async {
      await _db.delete(_db.currencies).go();
      for (final c in currencies.data!.cast<Map<String, dynamic>>()) {
        await _db
            .into(_db.currencies)
            .insert(
              CurrenciesCompanion.insert(
                code: c['code'] as String,
                name: c['name'] as String? ?? c['code'] as String,
                decimalPlaces: c['decimalPlaces'] as int,
              ),
            );
      }
    });

    final since = await _db.readValue(_Keys.since);
    String? cursor;
    String? firstServerTime;
    do {
      final res = await _api.get<Map<String, dynamic>>(
        '/sync/savers',
        queryParameters: {'limit': 500, 'since': ?since, 'cursor': ?cursor},
      );
      final page = res.data!;
      firstServerTime ??= page['serverTime'] as String;
      await _save((page['items'] as List).cast<Map<String, dynamic>>());
      cursor = page['nextCursor'] as String?;
    } while (cursor != null);

    await _db.writeValue(_Keys.since, firstServerTime);
    await _db.writeValue(_Keys.updatedAt, _clock().toUtc().toIso8601String());
  }

  /// When the saver list was last downloaded, or null if never.
  Future<DateTime?> lastUpdated() async {
    final value = await _db.readValue(_Keys.updatedAt);
    return value == null ? null : DateTime.parse(value).toLocal();
  }

  /// Puts a saver registered on this device in the list straight away, so
  /// cash can be collected before the server has numbered them. Each
  /// currency gets a stand-in account.
  Future<void> addStandIn({
    required String key,
    required String fullName,
    required String phone,
    String? area,
    required List<String> currencies,
  }) => _db.transaction(() async {
    final id = localSaverId(key);
    await _db
        .into(_db.savers)
        .insertOnConflictUpdate(
          SaversCompanion.insert(
            id: id,
            status: 'ACTIVE',
            fullName: fullName,
            phone: Value(phone),
            area: Value(area),
            registrationKey: Value(key),
            searchText: searchTextFor({
              'fullName': fullName,
              'phone': phone,
              'accounts': const [],
            }),
          ),
        );
    for (final c in currencies) {
      await _db
          .into(_db.saverAccounts)
          .insertOnConflictUpdate(
            SaverAccountsCompanion.insert(
              id: localAccountId(key, c),
              saverId: id,
              accountNumber: newAccountLabel(c),
              currency: c,
              status: 'ACTIVE',
            ),
          );
    }
  });

  /// Takes a stand-in off the list (its registration was refused).
  Future<void> removeStandIn(String key) => _db.transaction(() async {
    final id = localSaverId(key);
    await (_db.delete(
      _db.saverAccounts,
    )..where((a) => a.saverId.equals(id))).go();
    await (_db.delete(_db.savers)..where((s) => s.id.equals(id))).go();
  });

  /// The server has the saver registered under [key]: [saver] replaces the
  /// stand-in, and collections taken meanwhile move to the real accounts.
  Future<void> adopt(String key, Map<String, dynamic> saver) => _save([
    {...saver, 'registrationKey': key},
  ]);

  /// A saver already on the phone with this phone number (+256...).
  Future<LocalSaver?> byPhone(String phone) =>
      (_db.select(_db.savers)
            ..where((s) => s.phone.equals(phone))
            ..limit(1))
          .getSingleOrNull();

  /// Moves everything from the stand-in for [key] to the real saver [id].
  Future<void> _replaceStandIn(
    String key,
    String id,
    String? customerNumber,
    List<Map<String, dynamic>> accounts,
  ) async {
    final standIn = localSaverId(key);
    for (final a in accounts) {
      await (_db.update(_db.collections)..where(
            (c) => c.accountId.equals(
              localAccountId(key, a['currency'] as String),
            ),
          ))
          .write(
            CollectionsCompanion(
              accountId: Value(a['id'] as String),
              accountNumber: Value(a['accountNumber'] as String),
            ),
          );
    }
    await (_db.update(
      _db.collections,
    )..where((c) => c.saverId.equals(standIn))).write(
      CollectionsCompanion(
        saverId: Value(id),
        customerNumber: Value(customerNumber),
      ),
    );
    await (_db.update(_db.registrations)..where(
          (r) => r.key.equals(key) & r.state.equals(RegistrationState.waiting),
        ))
        .write(
          RegistrationsCompanion(
            state: const Value(RegistrationState.sent),
            error: const Value(null),
          ),
        );
    await (_db.update(
      _db.registrations,
    )..where((r) => r.key.equals(key))).write(
      RegistrationsCompanion(
        saverId: Value(id),
        customerNumber: Value(customerNumber),
      ),
    );
    await (_db.delete(
      _db.saverAccounts,
    )..where((a) => a.saverId.equals(standIn))).go();
    await (_db.delete(_db.savers)..where((s) => s.id.equals(standIn))).go();
  }

  Future<void> _save(List<Map<String, dynamic>> items) =>
      _db.transaction(() async {
        for (final s in items) {
          final id = s['id'] as String;
          final accounts = (s['accounts'] as List).cast<Map<String, dynamic>>();
          await _db
              .into(_db.savers)
              .insertOnConflictUpdate(
                SaversCompanion.insert(
                  id: id,
                  status: s['status'] as String,
                  fullName: s['fullName'] as String,
                  phone: Value(s['phone'] as String?),
                  customerNumber: Value(s['customerNumber'] as String?),
                  qrCode: Value(s['qrCode'] as String?),
                  nfcCardUid: Value(s['nfcCardUid'] as String?),
                  area: Value(s['area'] as String?),
                  photoUrl: Value(s['photoUrl'] as String?),
                  registrationKey: Value(s['registrationKey'] as String?),
                  searchText: searchTextFor(s),
                ),
              );
          await (_db.delete(
            _db.saverAccounts,
          )..where((a) => a.saverId.equals(id))).go();
          for (final a in accounts) {
            await _db
                .into(_db.saverAccounts)
                .insert(
                  SaverAccountsCompanion.insert(
                    id: a['id'] as String,
                    saverId: id,
                    accountNumber: a['accountNumber'] as String,
                    currency: a['currency'] as String,
                    status: a['status'] as String,
                  ),
                );
          }
          final key = s['registrationKey'] as String?;
          if (key != null) {
            await _replaceStandIn(
              key,
              id,
              s['customerNumber'] as String?,
              accounts,
            );
          }
        }
      });

  /// Active savers matching what was typed: every word must appear in the
  /// name, phone, customer or account number. A phone number can be typed
  /// the local way (0700 111 222).
  Future<List<LocalSaver>> search(String query, {int limit = 50}) {
    final words = searchWords(query);
    if (words.isEmpty) return Future.value(const []);
    final q = _db.select(_db.savers)
      ..where((s) => s.status.equals('ACTIVE'))
      ..orderBy([(s) => OrderingTerm.asc(s.fullName)])
      ..limit(limit);
    for (final w in words) {
      q.where((s) => s.searchText.like('%$w%'));
    }
    return q.get();
  }

  /// A saver from a card or a typed number: QR code, NFC card, customer or
  /// account number, matched exactly.
  Future<LocalSaver?> lookup(String code) async {
    final c = code.trim();
    if (c.isEmpty) return null;
    final byAccount = _db.selectOnly(_db.saverAccounts)
      ..addColumns([_db.saverAccounts.saverId])
      ..where(_db.saverAccounts.accountNumber.equals(c.toUpperCase()));
    final q = _db.select(_db.savers)
      ..where(
        (s) =>
            s.qrCode.equals(c) |
            s.nfcCardUid.equals(c) |
            s.customerNumber.equals(c.toUpperCase()) |
            s.id.isInQuery(byAccount),
      )
      ..limit(1);
    return q.getSingleOrNull();
  }

  Future<SaverWithAccounts?> withAccounts(String saverId) async {
    final saver = await (_db.select(
      _db.savers,
    )..where((s) => s.id.equals(saverId))).getSingleOrNull();
    if (saver == null) return null;
    final accounts =
        await (_db.select(_db.saverAccounts)
              ..where((a) => a.saverId.equals(saverId))
              ..orderBy([(a) => OrderingTerm.asc(a.currency)]))
            .get();
    return SaverWithAccounts(saver, accounts);
  }

  /// How many active savers are on the device.
  Future<int> count() async {
    final n = _db.savers.id.count();
    final row =
        await (_db.selectOnly(_db.savers)
              ..addColumns([n])
              ..where(_db.savers.status.equals('ACTIVE')))
            .getSingle();
    return row.read(n) ?? 0;
  }
}

const _localPrefix = 'local_';

/// The stand-in for a saver registered on this device and not numbered by
/// the server yet.
String localSaverId(String key) => '$_localPrefix$key';
String localAccountId(String key, String currency) =>
    '$_localPrefix${key}_$currency';
bool isLocalId(String id) => id.startsWith(_localPrefix);

/// The registration key behind a stand-in saver or account id.
String registrationKeyOf(String localId) =>
    localId.substring(_localPrefix.length, _localPrefix.length + 36);

/// What a stand-in account shows instead of a number.
String newAccountLabel(String currency) => 'New $currency account';

/// What the search box matches for one saver.
String searchTextFor(Map<String, dynamic> s) {
  final phone = (s['phone'] as String? ?? '').replaceAll(RegExp(r'\D'), '');
  final accounts = (s['accounts'] as List)
      .map((a) => (a as Map)['accountNumber'] as String)
      .join(' ');
  return [
    s['fullName'],
    phone,
    s['customerNumber'] ?? '',
    accounts,
  ].join(' ').toLowerCase();
}

/// The words of a search: lower case, without LIKE wildcards. A phone
/// number becomes its digits without the leading 0, so "0700 111 222"
/// finds "+256700111222".
List<String> searchWords(String query) {
  final q = query.trim().toLowerCase().replaceAll(RegExp(r'[%_\\]'), '');
  if (RegExp(r'^[\d\s+()-]{4,}$').hasMatch(q)) {
    final digits = q.replaceAll(RegExp(r'\D'), '');
    return [digits.startsWith('0') ? digits.substring(1) : digits];
  }
  return q.split(RegExp(r'\s+')).where((w) => w.isNotEmpty).toList();
}

final saverDirectoryProvider = Provider<SaverDirectory>(
  (ref) => SaverDirectory(
    ref.watch(localDbProvider),
    ref.watch(apiProvider),
    ref.watch(clockProvider),
  ),
);
