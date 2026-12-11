import 'package:brunchy_push/brunchy_push.dart';
import 'package:flutter/foundation.dart';

import '../api/api_client.dart';
import 'notification_tap.dart';

class PushService {
  PushService(this._api);

  final ApiClient _api;
  late final BrunchyPush _push = BrunchyPush(
    appKind: 'student',
    registerToken: (token, platform) async {
      await _api.post('/notifications/device-token', {
        'fcmToken': token,
        'app': 'student',
        'platform': platform,
      });
    },
    removeToken: (token) async {
      await _api.delete('/notifications/device-token', {'fcmToken': token});
    },
    onNotificationTap: (data) {
      _pendingTap = data;
      NotificationTapBridge.handle?.call(data);
    },
  );

  static Map<String, String>? _pendingTap;
  static Map<String, String>? takePendingTap() {
    final p = _pendingTap;
    _pendingTap = null;
    return p;
  }

  Future<void> initAfterLogin() async {
    if (kIsWeb) return;
    try {
      await _push.initialize();
      await _push.syncTokenWithBackend();
    } catch (e) {
      debugPrint('Push init skipped: $e');
    }
  }

  Future<void> requestPermissionAfterFirstOrder() async {
    if (kIsWeb) return;
    try {
      await _push.requestPermission();
      await _push.syncTokenWithBackend();
    } catch (_) {}
  }

  Future<void> unregisterOnLogout() async {
    try {
      await _push.unregister();
    } catch (_) {}
  }
}