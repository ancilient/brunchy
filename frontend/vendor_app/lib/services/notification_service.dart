import 'package:brunchy_push/brunchy_push.dart';
import 'package:flutter/foundation.dart';

import '../core/router/app_router.dart';
import '../data/remote/vendor_api.dart';

class InboxItem {
  InboxItem({
    required this.id,
    required this.eventKey,
    required this.title,
    required this.body,
    required this.payload,
    this.readAt,
  });
  final String id;
  final String eventKey;
  final String title;
  final String body;
  final Map<String, dynamic> payload;
  final DateTime? readAt;

  factory InboxItem.fromJson(Map<String, dynamic> j) => InboxItem(
        id: j['id'] as String,
        eventKey: j['eventKey'] as String,
        title: j['title'] as String,
        body: j['body'] as String,
        payload: (j['payload'] as Map<String, dynamic>?) ?? const {},
        readAt: j['readAt'] == null ? null : DateTime.parse(j['readAt'] as String),
      );
}

class NotificationService extends ChangeNotifier {
  NotificationService(this._api);

  final VendorApi _api;
  late final BrunchyPush _push = BrunchyPush(
    appKind: 'vendor',
    registerToken: (token, platform) async {
      await _api.post('/notifications/device-token', {
        'fcmToken': token,
        'app': 'vendor',
        'platform': platform,
      });
    },
    removeToken: (token) async {
      await _api.delete('/notifications/device-token', {'fcmToken': token});
    },
    onNotificationTap: _onPushTap,
  );

  void _onPushTap(Map<String, String> data) {
    openFromPayload(data);
    refreshInbox();
  }

  /// Opens the screen a notification points to (push tap or inbox tap).
  /// New or waiting orders open the Orders list, where they are accepted (the order details screen has no
  /// Accept button). Other order alerts open the details on top of the Orders list, so Back returns there
  /// instead of closing the app.
  static void openFromPayload(Map<String, String> data) {
    final event = data['eventKey'] ?? '';
    final billId = data['billId'];
    final screen = data['screen'] ?? '';
    if (event == 'vendor.new_order' || event == 'vendor.order_waiting') {
      appRouter.go('/home/orders');
    } else if (billId != null && billId.isNotEmpty) {
      appRouter.go('/home/orders');
      appRouter.push('/order/$billId');
    } else if (screen == 'stock') {
      appRouter.go('/home/inventory');
    } else if (screen == 'menu') {
      appRouter.go('/home/menu');
    } else {
      appRouter.go('/home/orders');
    }
  }

  List<InboxItem> items = [];
  int unread = 0;

  Future<void> initPush() async {
    if (kIsWeb) return;
    try {
      await _push.initialize();
      await _push.requestPermission();
      await _push.syncTokenWithBackend();
    } catch (e) {
      debugPrint('Vendor push init: $e');
    }
  }

  Future<void> unregister() async {
    try {
      await _push.unregister();
    } catch (_) {}
  }

  Future<void> refreshInbox() async {
    try {
      final r = await _api.get('/notifications/inbox');
      items = (r['items'] as List).map((e) => InboxItem.fromJson(e as Map<String, dynamic>)).toList();
      unread = (r['unread'] as num?)?.toInt() ?? 0;
      notifyListeners();
    } catch (e, st) {
      debugPrint('Vendor refreshInbox failed: $e\n$st');
    }
  }

  Future<void> markAllRead() async {
    await _api.post('/notifications/inbox/read', {});
    await refreshInbox();
  }

  Future<void> markRead(String id) async {
    await _api.post('/notifications/inbox/read', {'id': int.tryParse(id)});
    await refreshInbox();
  }
}