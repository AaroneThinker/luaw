import 'dart:async';

import 'package:dio/dio.dart';

/// Where the session's tokens come from and go to. The session controller
/// implements this, so the client never stores anything itself.
abstract class TokenSource {
  /// The access token for the next request, or null when signed out.
  String? get accessToken;

  /// Gets a new access token with the refresh token. Returns null when that
  /// isn't possible any more (signed out, expired, device locked or
  /// deactivated); the session has then already moved on.
  Future<String?> refreshAccessToken();
}

/// Routes that never carry a bearer token or trigger a refresh.
const _public = {
  '/auth/login',
  '/auth/refresh',
  '/auth/logout',
  '/auth/pin-login',
};

/// A Dio client for the API: adds the bearer token, and on a 401 gets a new
/// access token once and repeats the request. Several requests failing at
/// once share one refresh.
Dio createApiClient({
  required String baseUrl,
  required TokenSource tokens,
  HttpClientAdapter? adapter,
}) {
  final dio = Dio(
    BaseOptions(
      baseUrl: baseUrl,
      connectTimeout: const Duration(seconds: 15),
      receiveTimeout: const Duration(seconds: 30),
      contentType: Headers.jsonContentType,
    ),
  );
  if (adapter != null) dio.httpClientAdapter = adapter;

  Future<String?>? refreshing;

  dio.interceptors.add(
    InterceptorsWrapper(
      onRequest: (options, handler) {
        final token = tokens.accessToken;
        if (token != null && !_public.contains(options.path)) {
          options.headers['Authorization'] = 'Bearer $token';
        }
        handler.next(options);
      },
      onError: (error, handler) async {
        final options = error.requestOptions;
        final retried = options.extra['retried'] == true;
        if (error.response?.statusCode != 401 ||
            retried ||
            _public.contains(options.path)) {
          return handler.next(error);
        }
        refreshing ??= tokens.refreshAccessToken().whenComplete(
          () => refreshing = null,
        );
        final token = await refreshing;
        if (token == null) return handler.next(error);
        options.extra['retried'] = true;
        options.headers['Authorization'] = 'Bearer $token';
        try {
          handler.resolve(await dio.fetch<dynamic>(options));
        } on DioException catch (e) {
          handler.next(e);
        }
      },
    ),
  );
  return dio;
}

/// What went wrong, in words a person can act on: the API's own message
/// when it sent one (the first, when it sent several), otherwise a plain
/// explanation.
String apiErrorMessage(
  Object error, {
  String fallback = 'Something went wrong. Try again.',
}) {
  if (error is! DioException) return fallback;
  switch (error.type) {
    case DioExceptionType.connectionError:
    case DioExceptionType.connectionTimeout:
      return "Can't reach the server. Check your internet connection.";
    case DioExceptionType.receiveTimeout:
    case DioExceptionType.sendTimeout:
      return 'The server took too long to answer. Try again.';
    default:
      break;
  }
  final data = error.response?.data;
  if (data is Map) {
    final message = data['message'];
    if (message is String && message.isNotEmpty) return message;
    if (message is List && message.isNotEmpty) return '${message.first}';
  }
  if (error.response?.statusCode == 429) {
    return 'Too many tries. Wait a minute and try again.';
  }
  return fallback;
}
