import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';

/// One request the app sent.
class Call {
  Call(this.method, this.path, this.body, this.auth, [this.query = const {}]);

  final String method;
  final String path;
  final Map<String, dynamic>? body;
  final String? auth;
  final Map<String, String> query;

  String get key => '$method $path';
}

/// A reply: a status and a JSON body.
class Reply {
  const Reply(this.status, [this.body]);
  const Reply.ok([Object? body]) : this(200, body);

  final int status;
  final Object? body;
}

/// Stands in for the API. Register replies with [on] ('POST /auth/login');
/// several replies to one route are used in turn and the last one repeats.
/// A route with no reply answers 404. [offline] makes every request fail
/// as if there were no connection.
class FakeServer implements HttpClientAdapter {
  final _replies = <String, List<Object>>{};
  final calls = <Call>[];
  bool offline = false;

  /// [reply] is a [Reply], or a function of the [Call] that returns one.
  void on(String route, Object reply) =>
      _replies.putIfAbsent(route, () => []).add(reply);

  /// Replaces every reply to [route].
  void set(String route, Object reply) => _replies[route] = [reply];

  List<Call> callsTo(String route) =>
      calls.where((c) => c.key == route).toList();

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    // Read the upload to the end, as a server would; this also lets go of
    // any file it streams from.
    await requestStream?.drain<void>();
    Map<String, dynamic>? body;
    if (options.data is FormData) {
      final form = options.data as FormData;
      body = {
        for (final f in form.fields) f.key: f.value,
        for (final f in form.files) f.key: f.value.filename,
      };
    } else if (options.data is Map) {
      body = Map<String, dynamic>.from(options.data as Map);
    } else if (options.data is String && (options.data as String).isNotEmpty) {
      body = jsonDecode(options.data as String) as Map<String, dynamic>;
    }
    final path = options.uri.path.replaceFirst(RegExp(r'^/api/v1'), '');
    final call = Call(
      options.method,
      path,
      body,
      options.headers['Authorization'] as String?,
      options.uri.queryParameters,
    );
    calls.add(call);

    if (offline) {
      throw DioException.connectionError(
        requestOptions: options,
        reason: 'offline',
      );
    }

    final queue = _replies[call.key];
    Object? next;
    if (queue != null && queue.isNotEmpty) {
      next = queue.length > 1 ? queue.removeAt(0) : queue.first;
    }
    final reply = switch (next) {
      Reply r => r,
      Reply Function(Call) f => f(call),
      _ => const Reply(404, {'message': 'Not found'}),
    };
    return ResponseBody.fromString(
      jsonEncode(reply.body),
      reply.status,
      headers: {
        Headers.contentTypeHeader: [Headers.jsonContentType],
      },
    );
  }

  @override
  void close({bool force = false}) {}
}

/// GET /auth/me for a saver or a staff member.
Map<String, dynamic> meJson({
  String id = 'saver-1',
  String role = 'SAVER',
  String fullName = 'Jane Saver',
  bool mustChangePassword = false,
  bool hasPin = false,
  String? phone = '+256700111222',
}) => {
  'id': id,
  'role': role,
  'status': 'ACTIVE',
  'fullName': fullName,
  'username': null,
  'email': null,
  'phone': phone,
  'phoneVerifiedAt': null,
  'lastLoginAt': null,
  'mustChangePassword': mustChangePassword,
  'pinSetAt': hasPin ? '2026-12-01T08:00:00.000Z' : null,
};

Map<String, dynamic> staffJson({bool hasPin = true}) => meJson(
  id: 'admin-1',
  role: 'ADMIN',
  fullName: 'Peter Okello',
  hasPin: hasPin,
);

/// A login or refresh result.
Map<String, dynamic> tokens(
  String access, {
  Map<String, String>? device,
  bool mustSetPin = false,
}) => {
  'accessToken': access,
  'refreshToken': 'refresh-$access',
  'tokenType': 'Bearer',
  'device': ?device,
  'mustChangePassword': false,
  'mustSetPin': mustSetPin,
};

/// GET /currencies.
const currenciesJson = [
  {'code': 'UGX', 'name': 'Uganda Shilling', 'decimalPlaces': 0},
  {'code': 'USD', 'name': 'US Dollar', 'decimalPlaces': 2},
];

/// One saver from GET /sync/savers.
Map<String, dynamic> saverItem({
  String id = 'saver-1',
  String fullName = 'Jane Saver',
  String status = 'ACTIVE',
  String phone = '+256700111222',
  String customerNumber = 'C-000123',
  List<Map<String, dynamic>>? accounts,
}) => {
  'id': id,
  'status': status,
  'fullName': fullName,
  'phone': phone,
  'customerNumber': customerNumber,
  'qrCode': 'QR-$id',
  'nfcCardUid': 'NFC-$id',
  'area': 'Kawempe',
  'photoUrl': null,
  'registrationKey': null,
  'accounts':
      accounts ??
      [
        {
          'id': 'acc-$id-ugx',
          'accountNumber': 'UGX-$customerNumber',
          'currency': 'UGX',
          'status': 'ACTIVE',
        },
      ],
};

/// A page of GET /sync/savers.
Map<String, dynamic> saversPage(
  List<Map<String, dynamic>> items, {
  String serverTime = '2026-12-25T07:30:00.000Z',
  String? nextCursor,
}) => {'serverTime': serverTime, 'nextCursor': nextCursor, 'items': items};

/// The receipt POST /collections returns.
Map<String, dynamic> receiptJson({
  String receiptNumber = 'RC-20261225-0001',
  String status = 'APPROVED',
  String amount = '50000',
  String amountFormatted = '50,000',
  String balanceAfterFormatted = '350,000',
  String? note,
}) => {
  'id': 'col-1',
  'receiptNumber': receiptNumber,
  'status': status,
  'note': note,
  'rejectionReason': null,
  'reversal': null,
  'currency': 'UGX',
  'amount': amount,
  'amountFormatted': amountFormatted,
  'balanceAfter': '350000',
  'balanceAfterFormatted': balanceAfterFormatted,
  'saver': {
    'id': 'saver-1',
    'fullName': 'Jane Saver',
    'customerNumber': 'C-000123',
  },
  'accountNumber': 'UGX-C-000123',
  'agent': {'id': 'admin-1', 'fullName': 'Peter Okello'},
  'collectedAt': '2026-12-25T07:30:00.000Z',
  'syncedAt': '2026-12-25T07:30:01.000Z',
  'deviceId': 'dev-1',
  'latitude': '0.3476',
  'longitude': '32.5825',
};

/// One row of GET /cash-in-hand.
Map<String, dynamic> cashRow({
  String currency = 'UGX',
  String cashInHand = '150000',
  String cashInHandFormatted = '150,000',
  String awaitingConfirmation = '0',
  String awaitingConfirmationFormatted = '0',
}) => {
  'agent': {'id': 'admin-1', 'fullName': 'Peter Okello'},
  'currency': currency,
  'collected': '250000',
  'collectedFormatted': '250,000',
  'handedOver': '100000',
  'handedOverFormatted': '100,000',
  'awaitingConfirmation': awaitingConfirmation,
  'awaitingConfirmationFormatted': awaitingConfirmationFormatted,
  'collectionsReversed': '0',
  'collectionsReversedFormatted': '0',
  'cashInHand': cashInHand,
  'cashInHandFormatted': cashInHandFormatted,
};

/// A handover from POST or GET /cash-handovers.
Map<String, dynamic> handoverJson({
  String id = 'ho-1',
  String status = 'SUBMITTED',
  String amountFormatted = '100,000',
  String method = 'CASH',
  String? reference,
  String? note,
}) => {
  'id': id,
  'status': status,
  'agent': {'id': 'admin-1', 'fullName': 'Peter Okello'},
  'currency': 'UGX',
  'amount': amountFormatted.replaceAll(',', ''),
  'amountFormatted': amountFormatted,
  'method': method,
  'bankAccount': method == 'BANK'
      ? {
          'id': 'bank-1',
          'bankName': 'Stanbic',
          'branch': 'Kampala Road',
          'accountNumber': '9030001234567',
        }
      : null,
  'reference': reference,
  'handedOverAt': '2026-12-24T14:00:00.000Z',
  'reviewedAt': null,
  'note': note,
  'createdAt': '2026-12-24T14:00:00.000Z',
};

/// One row of GET /day-end.
Map<String, dynamic> dayEndRow({
  String status = 'NOT_SUBMITTED',
  String expected = '150000',
  String expectedFormatted = '150,000',
  String? declared,
  String? declaredFormatted,
  String? difference,
  String? differenceFormatted,
  bool changedSinceSubmitted = false,
  String? reviewNote,
}) => {
  'summaryId': declared == null ? null : 'day-1',
  'agent': {'id': 'admin-1', 'fullName': 'Peter Okello'},
  'currency': 'UGX',
  'status': status,
  'collected': '250000',
  'collectedFormatted': '250,000',
  'handedOver': '100000',
  'handedOverFormatted': '100,000',
  'collectionsReversed': '0',
  'collectionsReversedFormatted': '0',
  'expected': expected,
  'expectedFormatted': expectedFormatted,
  'declared': declared,
  'declaredFormatted': declaredFormatted,
  'difference': difference,
  'differenceFormatted': differenceFormatted,
  'changedSinceSubmitted': changedSinceSubmitted,
  'agentNote': null,
  'submittedAt': null,
  'reviewNote': reviewNote,
  'reviewedAt': null,
};

Map<String, dynamic> dayEndJson(List<Map<String, dynamic>> rows) => {
  'date': '2026-12-25',
  'timeZone': 'Africa/Kampala',
  'rows': rows,
};

/// GET /bank-accounts?currency=UGX.
const bankAccountsJson = [
  {
    'id': 'bank-1',
    'currencyCode': 'UGX',
    'bankName': 'Stanbic',
    'branch': 'Kampala Road',
    'accountName': 'LUAW Savings',
    'accountNumber': '9030001234567',
    'isActive': true,
  },
];

/// The saver POST /savers (or a sync's `result`) returns for a new
/// registration.
Map<String, dynamic> newSaverJson({
  String id = 'saver-9',
  String fullName = 'Grace Namata',
  String phone = '+256701999888',
  String customerNumber = 'C000000009',
  List<String> currencies = const ['UGX'],
  bool phoneVerified = false,
}) => {
  'id': id,
  'status': 'ACTIVE',
  'fullName': fullName,
  'username': customerNumber.toLowerCase(),
  'email': null,
  'phone': phone,
  'phoneVerified': phoneVerified,
  'createdAt': '2026-12-25T07:30:00.000Z',
  'customerNumber': customerNumber,
  'qrCode': 'QR-$id',
  'nfcCardUid': null,
  'nationalId': null,
  'area': 'Kawempe',
  'photoUrl': null,
  'nationalIdPhotoUrl': null,
  'nextOfKin': {'name': null, 'phone': null, 'relationship': null},
  'preferredCurrency': currencies.first,
  'registeredById': 'admin-1',
  'registeredAt': '2026-12-25T07:30:00.000Z',
  'approvedById': 'admin-1',
  'approvedAt': '2026-12-25T07:30:00.000Z',
  'accounts': [
    for (final c in currencies)
      {
        'id': 'acc-$id-${c.toLowerCase()}',
        'accountNumber': '$c-${customerNumber.substring(1)}',
        'currency': c,
        'status': 'ACTIVE',
        'balance': '0',
        'balanceFormatted': '0',
        'available': '0',
        'availableFormatted': '0',
      },
  ],
};

/// One of GET /accounts/me.
Map<String, dynamic> myAccountJson({
  String id = 'acc-1',
  String currency = 'UGX',
  String accountNumber = 'UGX-000000001',
  String status = 'ACTIVE',
  String balance = '350000',
  String balanceFormatted = '350,000',
  String? available,
  String? availableFormatted,
}) => {
  'id': id,
  'accountNumber': accountNumber,
  'currency': currency,
  'status': status,
  'balance': balance,
  'balanceFormatted': balanceFormatted,
  'available': available ?? balance,
  'availableFormatted': availableFormatted ?? balanceFormatted,
};

/// One line of GET /accounts/me/:id/transactions.
Map<String, dynamic> txnJson({
  String id = 'le-1',
  String type = 'COLLECTION',
  String direction = 'CREDIT',
  String amountFormatted = '50,000',
  String status = 'APPROVED',
  String? receiptNumber = 'RC-20261225-AAAAAA',
  String occurredAt = '2026-12-25T07:00:00.000Z',
}) => {
  'id': id,
  'type': type,
  'direction': direction,
  'amount': amountFormatted.replaceAll(',', ''),
  'amountFormatted': amountFormatted,
  'status': status,
  'receiptNumber': receiptNumber,
  'description': null,
  'occurredAt': occurredAt,
};

/// One of GET /withdrawals/me.
Map<String, dynamic> myWithdrawalJson({
  String id = 'wd-1',
  String status = 'PENDING',
  String amountFormatted = '100,000',
  String? rejectionReason,
  Map<String, dynamic>? requestedBy,
  Map<String, dynamic>? payout,
}) => {
  'id': id,
  'status': status,
  'accountId': 'acc-1',
  'accountNumber': 'UGX-000000001',
  'currency': 'UGX',
  'amount': amountFormatted.replaceAll(',', ''),
  'amountFormatted': amountFormatted,
  'note': null,
  'requestedBy': requestedBy,
  'createdAt': '2026-12-25T06:00:00.000Z',
  'reviewedAt': null,
  'rejectionReason': rejectionReason,
  'cancelledAt': null,
  'payout': payout,
};

/// One of GET /notifications/me.
Map<String, dynamic> messageJson({
  String id = 'n-1',
  String type = 'collection_recorded',
  String title = 'Savings received',
  String body = 'UGX 50,000 saved. New balance: UGX 350,000.',
  Map<String, dynamic>? data,
  bool read = false,
}) => {
  'id': id,
  'type': type,
  'title': title,
  'body': body,
  'data': data,
  'readAt': read ? '2026-12-25T07:30:00.000Z' : null,
  'createdAt': '2026-12-25T07:00:00.000Z',
};

/// GET /reports/me/accounts/:id/statement.
Map<String, dynamic> statementJson({
  String month = '2026-12',
  bool partial = true,
  List<Map<String, dynamic>>? lines,
}) => {
  'organisation': 'LUAW Savings',
  'month': month,
  'from': '$month-01',
  'to': '$month-31',
  'timeZone': 'Africa/Kampala',
  'partial': partial,
  'generatedAt': '2026-12-25T07:30:00.000Z',
  'saver': {
    'id': 'saver-1',
    'fullName': 'Jane Saver',
    'customerNumber': 'C000000001',
    'phone': '+256700111222',
  },
  'account': {
    'id': 'acc-1',
    'accountNumber': 'UGX-000000001',
    'currency': 'UGX',
    'currencyName': 'Uganda Shilling',
    'status': 'ACTIVE',
  },
  'openingBalanceFormatted': '300,000',
  'moneyInFormatted': '50,000',
  'moneyOutFormatted': '0',
  'closingBalanceFormatted': '350,000',
  'lines':
      lines ??
      [
        {
          'date': '$month-25',
          'time': '10:00',
          'receiptNumber': 'RC-20261225-AAAAAA',
          'type': 'COLLECTION',
          'description': 'Collection by Peter Okello',
          'moneyInFormatted': '50,000',
          'moneyOutFormatted': null,
          'balanceFormatted': '350,000',
        },
      ],
};

/// A page of a paged list.
Map<String, dynamic> page(List<Map<String, dynamic>> items, [String? next]) => {
  'items': items,
  'nextCursor': next,
};
