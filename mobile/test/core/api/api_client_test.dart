import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:luaw/core/api/api_client.dart';

import '../../support/fake_server.dart';

class FakeTokens implements TokenSource {
  FakeTokens(this.accessToken, {this.next});

  @override
  String? accessToken;

  /// What the next refresh gives; null means the session ended.
  String? next;
  int refreshes = 0;

  @override
  Future<String?> refreshAccessToken() async {
    refreshes++;
    await Future<void>.delayed(const Duration(milliseconds: 5));
    accessToken = next;
    return next;
  }
}

void main() {
  late FakeServer server;

  setUp(() => server = FakeServer());

  Dio client(FakeTokens tokens) => createApiClient(
    baseUrl: 'http://api.test/api/v1',
    tokens: tokens,
    adapter: server,
  );

  test('sends the bearer token, except to the sign-in routes', () async {
    server
      ..on('GET /auth/me', const Reply.ok({}))
      ..on('POST /auth/login', const Reply.ok({}));
    final api = client(FakeTokens('a1'));

    await api.get<dynamic>('/auth/me');
    await api.post<dynamic>('/auth/login', data: {});

    expect(server.callsTo('GET /auth/me').single.auth, 'Bearer a1');
    expect(server.callsTo('POST /auth/login').single.auth, isNull);
  });

  test('on a 401 gets a new token once and repeats the request', () async {
    server.on(
      'GET /my/accounts',
      (Call c) => c.auth == 'Bearer a2'
          ? const Reply.ok(['account'])
          : const Reply(401, {'message': 'Invalid or expired token'}),
    );
    final tokens = FakeTokens('a1', next: 'a2');

    final res = await client(tokens).get<List<dynamic>>('/my/accounts');

    expect(res.data, ['account']);
    expect(tokens.refreshes, 1);
    expect(server.callsTo('GET /my/accounts').map((c) => c.auth), [
      'Bearer a1',
      'Bearer a2',
    ]);
  });

  test('requests failing together share one refresh', () async {
    server.on(
      'GET /my/accounts',
      (Call c) => c.auth == 'Bearer a2'
          ? const Reply.ok([])
          : const Reply(401, {'message': 'Invalid or expired token'}),
    );
    final tokens = FakeTokens('a1', next: 'a2');
    final api = client(tokens);

    await Future.wait([
      api.get<dynamic>('/my/accounts'),
      api.get<dynamic>('/my/accounts'),
      api.get<dynamic>('/my/accounts'),
    ]);

    expect(tokens.refreshes, 1);
  });

  test('passes the 401 on when the session cannot be refreshed', () async {
    server.on('GET /auth/me', const Reply(401, {'message': 'Device locked'}));
    final tokens = FakeTokens('a1');

    await expectLater(
      client(tokens).get<dynamic>('/auth/me'),
      throwsA(
        isA<DioException>().having(
          (e) => e.response?.statusCode,
          'status',
          401,
        ),
      ),
    );
    expect(tokens.refreshes, 1);
  });

  test('does not refresh after a failed sign-in', () async {
    server.on('POST /auth/login', const Reply(401, {'message': 'Wrong'}));
    final tokens = FakeTokens(null, next: 'a2');

    await expectLater(
      client(tokens).post<dynamic>('/auth/login', data: {}),
      throwsA(isA<DioException>()),
    );
    expect(tokens.refreshes, 0);
  });

  group('apiErrorMessage', () {
    DioException withBody(int status, Object? body) => DioException(
      requestOptions: RequestOptions(),
      type: DioExceptionType.badResponse,
      response: Response(
        requestOptions: RequestOptions(),
        statusCode: status,
        data: body,
      ),
    );

    test("uses the API's message, or the first of several", () {
      expect(
        apiErrorMessage(withBody(400, {'message': 'The password is wrong'})),
        'The password is wrong',
      );
      expect(
        apiErrorMessage(
          withBody(400, {
            'message': ['pin must be 6 digits', 'other'],
          }),
        ),
        'pin must be 6 digits',
      );
    });

    test('explains no connection, slow answers and too many tries', () {
      expect(
        apiErrorMessage(
          DioException.connectionError(
            requestOptions: RequestOptions(),
            reason: 'x',
          ),
        ),
        "Can't reach the server. Check your internet connection.",
      );
      expect(
        apiErrorMessage(
          DioException.receiveTimeout(
            timeout: const Duration(seconds: 1),
            requestOptions: RequestOptions(),
          ),
        ),
        'The server took too long to answer. Try again.',
      );
      expect(
        apiErrorMessage(withBody(429, null)),
        'Too many tries. Wait a minute and try again.',
      );
    });

    test('falls back for anything else', () {
      expect(
        apiErrorMessage(StateError('x')),
        'Something went wrong. Try again.',
      );
      expect(
        apiErrorMessage(withBody(500, 'oops'), fallback: 'Could not save'),
        'Could not save',
      );
    });
  });
}
