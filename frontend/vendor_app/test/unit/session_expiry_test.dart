import 'dart:convert';
import 'dart:typed_data';

import 'package:brunchy_vendor/data/remote/vendor_api.dart';
import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// Answers every request with 401, the way the server answers a sign-in it no longer accepts.
class _Always401 implements HttpClientAdapter {
  final paths = <String>[];

  @override
  Future<ResponseBody> fetch(RequestOptions options, Stream<Uint8List>? requestStream, Future<void>? cancelFuture) async {
    paths.add(options.path);
    return ResponseBody.fromString(
      jsonEncode({'error': {'code': 'UNAUTHORIZED', 'message': 'Please log in again'}}),
      401,
      headers: {Headers.contentTypeHeader: [Headers.jsonContentType]},
    );
  }

  @override
  void close({bool force = false}) {}
}

void main() {
  test('refresh rejected: session cleared and the app is told to open login', () async {
    SharedPreferences.setMockInitialValues({'auth_token': 'old-access', 'refresh_token': 'old-refresh'});
    final api = VendorApi(await SharedPreferences.getInstance());
    final http = _Always401();
    api.httpAdapter = http;
    var expired = 0;
    api.onSessionExpired = () => expired++;

    await expectLater(api.get('/vendor/orders'), throwsA(anything));

    expect(http.paths, ['/vendor/orders', '/auth/refresh']);
    expect(expired, 1);
    expect(api.accessToken, isNull);
    expect(api.refreshToken, isNull);
  });

  test('401 with no refresh token left: session cleared and the app is told to open login', () async {
    SharedPreferences.setMockInitialValues({'auth_token': 'old-access'});
    final api = VendorApi(await SharedPreferences.getInstance());
    api.httpAdapter = _Always401();
    var expired = 0;
    api.onSessionExpired = () => expired++;

    await expectLater(api.get('/vendor/orders'), throwsA(anything));

    expect(expired, 1);
    expect(api.accessToken, isNull);
  });

  test('wrong password on the login call does not count as an expired session', () async {
    SharedPreferences.setMockInitialValues({});
    final api = VendorApi(await SharedPreferences.getInstance());
    api.httpAdapter = _Always401();
    var expired = 0;
    api.onSessionExpired = () => expired++;

    await expectLater(api.post('/auth/vendor/login', {'phone': 'x', 'password': 'y'}), throwsA(anything));

    expect(expired, 0);
  });
}
