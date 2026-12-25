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
