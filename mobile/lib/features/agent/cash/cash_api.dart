import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:uuid/uuid.dart';

import '../../../core/auth/session.dart';
import '../../../core/location/location.dart';
import '../../../core/storage/local_db.dart';
import '../../../core/utils/money.dart';
import '../collections/collections_repo.dart';

/// GET /cash-in-hand: what the Admin holds in one currency.
class CashRow {
  const CashRow({
    required this.currency,
    required this.cashInHand,
    required this.cashInHandFormatted,
    required this.collectedFormatted,
    required this.handedOverFormatted,
    required this.awaitingConfirmation,
    required this.awaitingConfirmationFormatted,
    required this.collectionsReversed,
    required this.collectionsReversedFormatted,
  });

  factory CashRow.fromJson(Map<String, dynamic> j) => CashRow(
    currency: j['currency'] as String,
    cashInHand: j['cashInHand'] as String,
    cashInHandFormatted: j['cashInHandFormatted'] as String,
    collectedFormatted: j['collectedFormatted'] as String,
    handedOverFormatted: j['handedOverFormatted'] as String,
    awaitingConfirmation: j['awaitingConfirmation'] as String,
    awaitingConfirmationFormatted: j['awaitingConfirmationFormatted'] as String,
    collectionsReversed: j['collectionsReversed'] as String,
    collectionsReversedFormatted: j['collectionsReversedFormatted'] as String,
  );

  final String currency;
  final String cashInHand;
  final String cashInHandFormatted;
  final String collectedFormatted;
  final String handedOverFormatted;

  /// Handed over, not yet confirmed by the Super Admin.
  final String awaitingConfirmation;
  final String awaitingConfirmationFormatted;
  final String collectionsReversed;
  final String collectionsReversedFormatted;
}

class Handover {
  const Handover({
    required this.id,
    required this.status,
    required this.currency,
    required this.amountFormatted,
    required this.method,
    required this.bankName,
    required this.reference,
    required this.handedOverAt,
    required this.note,
  });

  factory Handover.fromJson(Map<String, dynamic> j) {
    final bank = j['bankAccount'] as Map<String, dynamic>?;
    return Handover(
      id: j['id'] as String,
      status: j['status'] as String,
      currency: j['currency'] as String,
      amountFormatted: j['amountFormatted'] as String,
      method: j['method'] as String,
      bankName: bank?['bankName'] as String?,
      reference: j['reference'] as String?,
      handedOverAt: DateTime.parse(j['handedOverAt'] as String).toLocal(),
      note: j['note'] as String?,
    );
  }

  final String id;

  /// SUBMITTED (waiting for the Super Admin), CONFIRMED or FLAGGED.
  final String status;
  final String currency;
  final String amountFormatted;

  /// CASH at the office, or BANK.
  final String method;
  final String? bankName;

  /// The deposit slip number, for BANK.
  final String? reference;
  final DateTime handedOverAt;

  /// The Super Admin's note when confirming or flagging.
  final String? note;
}

class BankAccount {
  const BankAccount({
    required this.id,
    required this.bankName,
    required this.branch,
    required this.accountName,
    required this.accountNumber,
  });

  factory BankAccount.fromJson(Map<String, dynamic> j) => BankAccount(
    id: j['id'] as String,
    bankName: j['bankName'] as String,
    branch: j['branch'] as String?,
    accountName: j['accountName'] as String,
    accountNumber: j['accountNumber'] as String,
  );

  final String id;
  final String bankName;
  final String? branch;
  final String accountName;
  final String accountNumber;

  String get label =>
      [bankName, if (branch != null) branch, accountNumber].join(' · ');
}

/// GET /day-end: the Admin's day in one currency.
class DayEndRow {
  const DayEndRow({
    required this.currency,
    required this.status,
    required this.expected,
    required this.expectedFormatted,
    required this.declared,
    required this.declaredFormatted,
    required this.difference,
    required this.differenceFormatted,
    required this.changedSinceSubmitted,
    required this.agentNote,
    required this.reviewNote,
  });

  factory DayEndRow.fromJson(Map<String, dynamic> j) => DayEndRow(
    currency: j['currency'] as String,
    status: j['status'] as String,
    expected: j['expected'] as String,
    expectedFormatted: j['expectedFormatted'] as String,
    declared: j['declared'] as String?,
    declaredFormatted: j['declaredFormatted'] as String?,
    difference: j['difference'] as String?,
    differenceFormatted: j['differenceFormatted'] as String?,
    changedSinceSubmitted: j['changedSinceSubmitted'] as bool? ?? false,
    agentNote: j['agentNote'] as String?,
    reviewNote: j['reviewNote'] as String?,
  );

  final String currency;

  /// NOT_SUBMITTED, OPEN, SUBMITTED, RECONCILED or FLAGGED.
  final String status;

  /// What the records say they should hold at the end of the day.
  final String expected;
  final String expectedFormatted;
  final String? declared;
  final String? declaredFormatted;

  /// declared - expected; negative is a shortage.
  final String? difference;
  final String? differenceFormatted;

  /// `expected` moved after they declared, e.g. a collection synced late.
  final bool changedSinceSubmitted;
  final String? agentNote;
  final String? reviewNote;

  bool get declaredYet => declared != null;
  bool get reconciled => status == 'RECONCILED';
  bool get flagged => status == 'FLAGGED';
}

class DayEnd {
  const DayEnd({required this.date, required this.rows});

  factory DayEnd.fromJson(Map<String, dynamic> j) => DayEnd(
    date: j['date'] as String,
    rows: (j['rows'] as List)
        .cast<Map<String, dynamic>>()
        .map(DayEndRow.fromJson)
        .toList(),
  );

  /// YYYY-MM-DD, the business day as the server counts it (Kampala).
  final String date;
  final List<DayEndRow> rows;

  bool get reconciled => rows.isNotEmpty && rows.every((r) => r.reconciled);
}

/// "Short 2,000", "Over 500" or "Balanced", from the API's difference.
String differenceText(String? difference, String? formatted) {
  if (difference == null || formatted == null) return '—';
  final cleaned = formatted.replaceFirst('-', '');
  if (isZeroAmount(difference)) return 'Balanced';
  return difference.startsWith('-') ? 'Short $cleaned' : 'Over $cleaned';
}

/// Everything the cash screen shows.
class CashOverview {
  const CashOverview({
    required this.rows,
    required this.handovers,
    required this.dayEnd,
    required this.waitingOnPhone,
  });

  final List<CashRow> rows;
  final List<Handover> handovers;

  /// Null for the Super Admin, who doesn't declare a day end.
  final DayEnd? dayEnd;

  /// Collections still on the phone, per currency: cash the Admin holds that
  /// the server doesn't know about yet.
  final Map<String, String> waitingOnPhone;
}

/// Cash the Admin holds, handing it over, and the end-of-day count. These
/// need a connection: the server has no offline queue for them, and the
/// office, where cash is handed over, has signal.
class CashRepo {
  CashRepo(this._api, this._db, this._location, this._clock);

  final Dio _api;
  final LocalDb _db;
  final LocationService _location;
  final DateTime Function() _clock;
  static const _uuid = Uuid();

  /// A key for one handover. Make it when the form opens and keep it for
  /// every try, so a retry after a dropped connection isn't saved twice.
  String newKey() => _uuid.v4();

  Future<CashOverview> overview({required bool declaresDayEnd}) async {
    final results = await Future.wait([
      _api.get<List<dynamic>>('/cash-in-hand'),
      _api.get<Map<String, dynamic>>(
        '/cash-handovers',
        queryParameters: {'limit': 10},
      ),
      if (declaresDayEnd) _api.get<Map<String, dynamic>>('/day-end'),
    ]);
    final handovers = results[1].data as Map<String, dynamic>;
    return CashOverview(
      rows: (results[0].data as List)
          .cast<Map<String, dynamic>>()
          .map(CashRow.fromJson)
          .toList(),
      handovers: (handovers['items'] as List)
          .cast<Map<String, dynamic>>()
          .map(Handover.fromJson)
          .toList(),
      dayEnd: declaresDayEnd
          ? DayEnd.fromJson(results[2].data as Map<String, dynamic>)
          : null,
      waitingOnPhone: await waitingOnPhone(),
    );
  }

  /// Totals of the collections still waiting on the phone, per currency.
  Future<Map<String, String>> waitingOnPhone() async {
    final rows = await (_db.select(
      _db.collections,
    )..where((c) => c.state.equals(CollectionState.waiting))).get();
    if (rows.isEmpty) return const {};
    final places = {
      for (final c in await _db.select(_db.currencies).get())
        c.code: c.decimalPlaces,
    };
    final byCurrency = <String, List<String>>{};
    for (final r in rows) {
      byCurrency.putIfAbsent(r.currency, () => []).add(r.amount);
    }
    return {
      for (final e in byCurrency.entries)
        e.key: sumAmounts(e.value, places[e.key] ?? 0),
    };
  }

  Future<List<BankAccount>> bankAccounts(String currency) async {
    final res = await _api.get<List<dynamic>>(
      '/bank-accounts',
      queryParameters: {'currency': currency},
    );
    return res.data!
        .cast<Map<String, dynamic>>()
        .map(BankAccount.fromJson)
        .toList();
  }

  /// Records cash handed over at the office (CASH) or banked (BANK, with
  /// the account and the deposit slip number).
  Future<Handover> handOver({
    required String key,
    required String currency,
    required String amount,
    required String method,
    String? bankAccountId,
    String? reference,
  }) async {
    final place = await _location.current();
    final res = await _api.post<Map<String, dynamic>>(
      '/cash-handovers',
      data: {
        'idempotencyKey': key,
        'currencyCode': currency,
        'amount': amount,
        'method': method,
        'bankAccountId': ?bankAccountId,
        'reference': ?reference,
        'handedOverAt': apiTime(_clock()),
        'latitude': ?place?.latitude,
        'longitude': ?place?.longitude,
      },
    );
    return Handover.fromJson(res.data!);
  }

  /// Declares the cash counted at the end of [date] (the server's business
  /// day). Can be sent again until the Super Admin reconciles it.
  Future<DayEnd> declareDayEnd({
    required String date,
    required Map<String, String> declared,
    String? note,
  }) async {
    final res = await _api.post<Map<String, dynamic>>(
      '/day-end',
      data: {
        'date': date,
        'declared': [
          for (final e in declared.entries)
            {'currencyCode': e.key, 'amount': e.value},
        ],
        if (note != null && note.trim().isNotEmpty) 'note': note.trim(),
      },
    );
    return DayEnd.fromJson(res.data!);
  }
}

final cashRepoProvider = Provider<CashRepo>(
  (ref) => CashRepo(
    ref.watch(apiProvider),
    ref.watch(localDbProvider),
    ref.watch(locationProvider),
    ref.watch(clockProvider),
  ),
);
