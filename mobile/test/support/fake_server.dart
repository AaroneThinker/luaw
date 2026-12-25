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
    Map<String, dynamic>? body;
    if (options.data is Map) {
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
