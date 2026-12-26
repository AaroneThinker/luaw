import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/auth/models.dart';
import '../../core/auth/session.dart';
import '../../core/storage/secure_store.dart';
import '../../core/utils/paged.dart';

/// One of the saver's accounts, from GET /accounts/me.
class MyAccount {
  const MyAccount({
    required this.id,
    required this.accountNumber,
    required this.currency,
    required this.status,
    required this.balance,
    required this.balanceFormatted,
    required this.available,
    required this.availableFormatted,
  });

  factory MyAccount.fromJson(Map<String, dynamic> j) => MyAccount(
    id: j['id'] as String,
    accountNumber: j['accountNumber'] as String,
    currency: j['currency'] as String,
    status: j['status'] as String,
    balance: j['balance'] as String,
    balanceFormatted: j['balanceFormatted'] as String,
    available: j['available'] as String,
    availableFormatted: j['availableFormatted'] as String,
  );

  final String id;
  final String accountNumber;
  final String currency;

  /// ACTIVE, FROZEN or CLOSED.
  final String status;
  final String balance;
  final String balanceFormatted;

  /// What can still be asked for: the balance less requests not yet paid.
  final String available;
  final String availableFormatted;

  bool get active => status == 'ACTIVE';

  /// Active with something left to ask for.
  bool get canWithdraw =>
      active &&
      RegExp('[1-9]').hasMatch(available) &&
      !available.startsWith('-');
}

/// One line of an account's history.
class Txn {
  const Txn({
    required this.id,
    required this.type,
    required this.credit,
    required this.amountFormatted,
    required this.pending,
    required this.receiptNumber,
    required this.description,
    required this.occurredAt,
  });

  factory Txn.fromJson(Map<String, dynamic> j) => Txn(
    id: j['id'] as String,
    type: j['type'] as String,
    credit: j['direction'] == 'CREDIT',
    amountFormatted: j['amountFormatted'] as String,
    pending: j['status'] == 'PENDING',
    receiptNumber: j['receiptNumber'] as String?,
    description: j['description'] as String?,
    occurredAt: DateTime.parse(j['occurredAt'] as String),
  );

  final String id;

  /// COLLECTION, WITHDRAWAL or REVERSAL.
  final String type;

  /// Money in; otherwise money out.
  final bool credit;
  final String amountFormatted;

  /// A collection waiting for approval: not in the balance yet.
  final bool pending;
  final String? receiptNumber;
  final String? description;
  final DateTime occurredAt;

  String get label => switch (type) {
    'COLLECTION' => 'Saved',
    'WITHDRAWAL' => 'Withdrawn',
    'REVERSAL' => 'Correction',
    _ => type,
  };
}

/// A withdrawal request, from GET /withdrawals/me.
class MyWithdrawal {
  const MyWithdrawal({
    required this.id,
    required this.status,
    required this.accountNumber,
    required this.currency,
    required this.amountFormatted,
    required this.note,
    required this.requestedBy,
    required this.createdAt,
    required this.rejectionReason,
    required this.receiptNumber,
    required this.paidOutAt,
  });

  factory MyWithdrawal.fromJson(Map<String, dynamic> j) {
    final payout = j['payout'] as Map<String, dynamic>?;
    final by = j['requestedBy'] as Map<String, dynamic>?;
    final paidAt = payout?['paidOutAt'] as String?;
    return MyWithdrawal(
      id: j['id'] as String,
      status: j['status'] as String,
      accountNumber: j['accountNumber'] as String,
      currency: j['currency'] as String,
      amountFormatted: j['amountFormatted'] as String,
      note: j['note'] as String?,
      requestedBy: by?['fullName'] as String?,
      createdAt: DateTime.parse(j['createdAt'] as String),
      rejectionReason: j['rejectionReason'] as String?,
      receiptNumber: payout?['receiptNumber'] as String?,
      paidOutAt: paidAt == null ? null : DateTime.parse(paidAt),
    );
  }

  final String id;

  /// PENDING, APPROVED, PAID, REJECTED or CANCELLED.
  final String status;
  final String accountNumber;
  final String currency;
  final String amountFormatted;
  final String? note;

  /// Staff who asked on the saver's behalf; null when the saver asked.
  final String? requestedBy;
  final DateTime createdAt;
  final String? rejectionReason;
  final String? receiptNumber;
  final DateTime? paidOutAt;

  /// Not paid out yet: the saver can still call it off.
  bool get open => status == 'PENDING' || status == 'APPROVED';
}

const withdrawalStatusLabels = {
  'PENDING': 'Waiting for approval',
  'APPROVED': 'Approved',
  'PAID': 'Paid out',
  'REJECTED': 'Not approved',
  'CANCELLED': 'Called off',
};

/// A message in the signed-in person's inbox.
class Message {
  const Message({
    required this.id,
    required this.type,
    required this.title,
    required this.body,
    required this.data,
    required this.read,
    required this.createdAt,
  });

  factory Message.fromJson(Map<String, dynamic> j) => Message(
    id: j['id'] as String,
    type: j['type'] as String,
    title: j['title'] as String,
    body: j['body'] as String,
    data: (j['data'] as Map?)?.cast<String, dynamic>() ?? const {},
    read: j['readAt'] != null,
    createdAt: DateTime.parse(j['createdAt'] as String),
  );

  final String id;
  final String type;
  final String title;
  final String body;

  /// The ids the app needs to open the right screen.
  final Map<String, dynamic> data;
  final bool read;
  final DateTime createdAt;

  Message markedRead() => Message(
    id: id,
    type: type,
    title: title,
    body: body,
    data: data,
    read: true,
    createdAt: createdAt,
  );
}

/// The screen a message or push notification is about, from the ids it
/// carries: the withdrawal requests, a month's statement, or an account.
({String to, String label})? saverLink(Map<String, dynamic> data) {
  final accountId = data['accountId'];
  final month = data['month'];
  if (data['withdrawalId'] is String) {
    return (to: '/saver/withdrawals', label: 'See your requests');
  }
  if (accountId is String && month is String) {
    return (
      to: '/saver/accounts/$accountId/statement?month=$month',
      label: 'Open the statement',
    );
  }
  if (accountId is String) {
    return (to: '/saver/accounts/$accountId', label: 'See the account');
  }
  return null;
}

/// The screen a staff member's message or push is about: a flagged
/// handover or end of day opens their cash in hand. Reversals and news
/// have no screen in the app.
({String to, String label})? staffLink(Map<String, dynamic> data) {
  if (data['handoverId'] is String || data['summaryId'] is String) {
    return (to: '/agent/cash', label: 'See cash in hand');
  }
  return null;
}

/// The saver's card: the app shows [qrCode] as a QR code for a collector
/// to scan. It only finds the saver; it can't move money.
class MyCard {
  const MyCard({
    required this.fullName,
    required this.customerNumber,
    required this.qrCode,
    this.saved = false,
  });

  factory MyCard.fromJson(Map<String, dynamic> j, {bool saved = false}) =>
      MyCard(
        fullName: j['fullName'] as String,
        customerNumber: j['customerNumber'] as String?,
        qrCode: j['qrCode'] as String,
        saved: saved,
      );

  final String fullName;
  final String? customerNumber;
  final String qrCode;

  /// Shown from the copy on this phone: the server couldn't be reached.
  final bool saved;

  Map<String, dynamic> toJson() => {
    'fullName': fullName,
    'customerNumber': customerNumber,
    'qrCode': qrCode,
  };
}

/// One account's statement for one month.
class Statement {
  const Statement({
    required this.organisation,
    required this.month,
    required this.partial,
    required this.saverName,
    required this.customerNumber,
    required this.accountNumber,
    required this.currency,
    required this.openingFormatted,
    required this.moneyInFormatted,
    required this.moneyOutFormatted,
    required this.closingFormatted,
    required this.lines,
  });

  factory Statement.fromJson(Map<String, dynamic> j) {
    final saver = j['saver'] as Map<String, dynamic>;
    final account = j['account'] as Map<String, dynamic>;
    return Statement(
      organisation: j['organisation'] as String,
      month: j['month'] as String,
      partial: j['partial'] as bool? ?? false,
      saverName: saver['fullName'] as String,
      customerNumber: saver['customerNumber'] as String?,
      accountNumber: account['accountNumber'] as String,
      currency: account['currency'] as String,
      openingFormatted: j['openingBalanceFormatted'] as String,
      moneyInFormatted: j['moneyInFormatted'] as String,
      moneyOutFormatted: j['moneyOutFormatted'] as String,
      closingFormatted: j['closingBalanceFormatted'] as String,
      lines: (j['lines'] as List)
          .cast<Map<String, dynamic>>()
          .map(StatementLine.fromJson)
          .toList(),
    );
  }

  final String organisation;

  /// YYYY-MM.
  final String month;

  /// The month is still running: the closing balance is "so far".
  final bool partial;
  final String saverName;
  final String? customerNumber;
  final String accountNumber;
  final String currency;
  final String openingFormatted;
  final String moneyInFormatted;
  final String moneyOutFormatted;
  final String closingFormatted;
  final List<StatementLine> lines;
}

class StatementLine {
  const StatementLine({
    required this.date,
    required this.time,
    required this.receiptNumber,
    required this.description,
    required this.moneyInFormatted,
    required this.moneyOutFormatted,
    required this.balanceFormatted,
  });

  factory StatementLine.fromJson(Map<String, dynamic> j) => StatementLine(
    date: j['date'] as String,
    time: j['time'] as String,
    receiptNumber: j['receiptNumber'] as String,
    description: j['description'] as String,
    moneyInFormatted: j['moneyInFormatted'] as String?,
    moneyOutFormatted: j['moneyOutFormatted'] as String?,
    balanceFormatted: j['balanceFormatted'] as String,
  );

  /// YYYY-MM-DD and HH:mm, in the office's time zone.
  final String date;
  final String time;
  final String receiptNumber;
  final String description;
  final String? moneyInFormatted;
  final String? moneyOutFormatted;
  final String balanceFormatted;
}

/// The month before or after [month] (YYYY-MM).
String shiftMonth(String month, int by) {
  final parts = month.split('-').map(int.parse).toList();
  final index = parts[0] * 12 + parts[1] - 1 + by;
  return '${index ~/ 12}-${(index % 12 + 1).toString().padLeft(2, '0')}';
}

const _monthNames = [
  'January', 'February', 'March', 'April', 'May', 'June', //
  'July', 'August', 'September', 'October', 'November', 'December',
];

/// "2026-12" -> "December 2026".
String monthName(String month) {
  final parts = month.split('-').map(int.parse).toList();
  return '${_monthNames[parts[1] - 1]} ${parts[0]}';
}

/// Where the code was sent, from a sign-up or another code.
class CodeSent {
  const CodeSent(this.sentTo);

  factory CodeSent.fromJson(Map<String, dynamic>? j) =>
      CodeSent(j?['sentTo'] as String?);

  /// The phone number with most digits hidden.
  final String? sentTo;
}

/// A sign-up received: the saver confirms their phone, then waits for the
/// office to approve it.
class SignUp {
  const SignUp({required this.id, required this.message, required this.code});

  factory SignUp.fromJson(Map<String, dynamic> j) => SignUp(
    id: j['id'] as String,
    message: j['message'] as String?,
    code: CodeSent.fromJson(j['phoneVerification'] as Map<String, dynamic>?),
  );

  final String id;
  final String? message;
  final CodeSent code;
}

/// The saver's own money, requests and messages. The API takes the owner
/// from the token, so nobody can read someone else's.
class SaverApi {
  SaverApi(this._api);

  final Dio _api;

  Future<MyCard> card() async {
    final res = await _api.get<Map<String, dynamic>>('/savers/me');
    return MyCard.fromJson(res.data!);
  }

  Future<List<MyAccount>> accounts() async {
    final res = await _api.get<List<dynamic>>('/accounts/me');
    return res.data!
        .cast<Map<String, dynamic>>()
        .map(MyAccount.fromJson)
        .toList();
  }

  Future<Page<Txn>> history(String accountId, String? cursor) async {
    final res = await _api.get<Map<String, dynamic>>(
      '/accounts/me/$accountId/transactions',
      queryParameters: {'limit': 25, 'cursor': ?cursor},
    );
    return Page.fromJson(res.data!, Txn.fromJson);
  }

  /// [month] is YYYY-MM; null for this month.
  Future<Statement> statement(String accountId, String? month) async {
    final res = await _api.get<Map<String, dynamic>>(
      '/reports/me/accounts/$accountId/statement',
      queryParameters: {'month': ?month},
    );
    return Statement.fromJson(res.data!);
  }

  Future<Uint8List> statementPdf(String accountId, String month) async {
    final res = await _api.get<List<int>>(
      '/reports/me/accounts/$accountId/statement/pdf',
      queryParameters: {'month': month},
      options: Options(responseType: ResponseType.bytes),
    );
    return Uint8List.fromList(res.data!);
  }

  Future<Page<MyWithdrawal>> withdrawals(String? cursor) async {
    final res = await _api.get<Map<String, dynamic>>(
      '/withdrawals/me',
      queryParameters: {'limit': 20, 'cursor': ?cursor},
    );
    return Page.fromJson(res.data!, MyWithdrawal.fromJson);
  }

  Future<MyWithdrawal> requestWithdrawal({
    required String accountId,
    required String amount,
    String? note,
  }) async {
    final res = await _api.post<Map<String, dynamic>>(
      '/withdrawals/me',
      data: {
        'accountId': accountId,
        'amount': amount,
        if (note != null && note.trim().isNotEmpty) 'note': note.trim(),
      },
    );
    return MyWithdrawal.fromJson(res.data!);
  }

  Future<MyWithdrawal> cancelWithdrawal(String id) async {
    final res = await _api.post<Map<String, dynamic>>(
      '/withdrawals/me/$id/cancel',
    );
    return MyWithdrawal.fromJson(res.data!);
  }

  /// The inbox, newest first, and how many are unread.
  Future<(Page<Message>, int)> messages(String? cursor) async {
    final res = await _api.get<Map<String, dynamic>>(
      '/notifications/me',
      queryParameters: {'limit': 20, 'cursor': ?cursor},
    );
    return (
      Page.fromJson(res.data!, Message.fromJson),
      res.data!['unread'] as int? ?? 0,
    );
  }

  Future<int> unreadCount() async {
    final res = await _api.get<Map<String, dynamic>>(
      '/notifications/me',
      queryParameters: {'limit': 1},
    );
    return res.data!['unread'] as int? ?? 0;
  }

  Future<void> markRead(String id) =>
      _api.post<dynamic>('/notifications/me/$id/read');

  Future<void> markAllRead() =>
      _api.post<dynamic>('/notifications/me/read-all');

  /// Decimal places per currency, for the amount box.
  Future<Map<String, int>> decimalPlaces() async {
    final res = await _api.get<List<dynamic>>('/currencies');
    return {
      for (final c in res.data!.cast<Map<String, dynamic>>())
        c['code'] as String: c['decimalPlaces'] as int,
    };
  }

  /// Texts a code to confirm the signed-in saver's phone.
  Future<CodeSent> sendPhoneCode() async {
    final res = await _api.post<Map<String, dynamic>>(
      '/users/me/phone-verification',
    );
    return CodeSent.fromJson(res.data);
  }

  Future<void> confirmPhone(String code) => _api.post<dynamic>(
    '/users/me/phone-verification/confirm',
    data: {'code': code},
  );
}

/// Signing up and resetting a password: no one is signed in yet.
class PublicApi {
  PublicApi(this._api);

  final Dio _api;

  /// The currencies a saver can open accounts in, by code.
  Future<List<String>> currencies() async {
    final res = await _api.get<List<dynamic>>('/currencies/public');
    return [
      for (final c in res.data ?? const [])
        (c as Map<String, dynamic>)['code'] as String,
    ];
  }

  Future<SignUp> signUp(Map<String, dynamic> body) async {
    final res = await _api.post<Map<String, dynamic>>(
      '/savers/register',
      data: body,
    );
    return SignUp.fromJson(res.data!);
  }

  Future<CodeSent> resendSignUpCode(String id) async {
    final res = await _api.post<Map<String, dynamic>>(
      '/savers/register/$id/phone-verification',
    );
    return CodeSent.fromJson(res.data);
  }

  Future<void> confirmSignUpPhone(String id, String code) => _api.post<dynamic>(
    '/savers/register/$id/phone-verification/confirm',
    data: {'code': code},
  );

  /// Sends the saver's photo or ID card picture (`photo` or `id-photo`)
  /// with a sign-up, within 24 hours of it.
  Future<void> uploadSignUpPhoto(String id, String kind, String path) async {
    await _api.put<dynamic>(
      '/savers/register/$id/$kind',
      data: FormData.fromMap({
        'file': await MultipartFile.fromFile(path, filename: '$kind.jpg'),
      }),
    );
  }

  /// Texts a reset code if the details match an account. The answer is the
  /// same either way.
  Future<String?> requestReset(String identifier) async {
    final res = await _api.post<Map<String, dynamic>>(
      '/auth/password-reset/request',
      data: {'identifier': identifier},
    );
    return res.data?['message'] as String?;
  }

  Future<void> confirmReset({
    required String identifier,
    required String code,
    required String newPassword,
  }) => _api.post<dynamic>(
    '/auth/password-reset/confirm',
    data: {'identifier': identifier, 'code': code, 'newPassword': newPassword},
  );
}

final saverApiProvider = Provider<SaverApi>(
  (ref) => SaverApi(ref.watch(apiProvider)),
);

final publicApiProvider = Provider<PublicApi>(
  (ref) => PublicApi(ref.watch(apiProvider)),
);

/// The screens offer "Try again" themselves.
Duration? _noRetry(int _, Object _) => null;

/// Currencies to choose from when signing up. Sign-up still works without
/// them: it opens the account in UGX.
final signUpCurrenciesProvider = FutureProvider.autoDispose<List<String>>(
  (ref) => ref.watch(publicApiProvider).currencies(),
  retry: _noRetry,
);

final myAccountsProvider = FutureProvider.autoDispose<List<MyAccount>>(
  (ref) => ref.watch(saverApiProvider).accounts(),
  retry: _noRetry,
);

/// The first page of requests, for the home screen's "open" list.
final myRecentWithdrawalsProvider =
    FutureProvider.autoDispose<List<MyWithdrawal>>(
      (ref) async =>
          (await ref.watch(saverApiProvider).withdrawals(null)).items,
      retry: _noRetry,
    );

/// The saver's card, from the server, or from the copy kept on this phone
/// when there is no connection. The copy belongs to whoever saved it, so
/// another saver signing in here never sees it.
final myCardProvider = FutureProvider.autoDispose<MyCard>((ref) async {
  final session = ref.watch(sessionProvider);
  final userId = session is SignedIn ? session.me.id : null;
  final store = ref.watch(secureStoreProvider);
  try {
    final card = await ref.watch(saverApiProvider).card();
    if (userId != null) {
      await store.write(
        StoreKeys.saverCard,
        jsonEncode({'userId': userId, ...card.toJson()}),
      );
    }
    return card;
  } on DioException catch (e) {
    if (e.response != null) rethrow;
    final raw = await store.read(StoreKeys.saverCard);
    if (raw == null) rethrow;
    final saved = jsonDecode(raw) as Map<String, dynamic>;
    if (saved['userId'] != userId) rethrow;
    return MyCard.fromJson(saved, saved: true);
  }
}, retry: _noRetry);

final decimalPlacesProvider = FutureProvider.autoDispose<Map<String, int>>(
  (ref) => ref.watch(saverApiProvider).decimalPlaces(),
  retry: _noRetry,
);

/// Unread messages, for the badge. Checked again every minute.
final unreadCountProvider = FutureProvider.autoDispose<int>((ref) {
  final timer = Timer(const Duration(minutes: 1), ref.invalidateSelf);
  ref.onDispose(timer.cancel);
  return ref.watch(saverApiProvider).unreadCount();
}, retry: _noRetry);

/// One month's statement; month null for this month.
final statementProvider = FutureProvider.autoDispose
    .family<Statement, (String, String?)>(
      (ref, key) => ref.watch(saverApiProvider).statement(key.$1, key.$2),
      retry: _noRetry,
    );
