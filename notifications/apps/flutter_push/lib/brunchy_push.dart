import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';

/// Build with flutterfire / `--dart-define=FIREBASE_*` (see notifications/DEPLOY.md).
class BrunchyFirebaseOptions {
  static bool get isConfigured =>
      const String.fromEnvironment('FIREBASE_API_KEY', defaultValue: '').isNotEmpty;

  static FirebaseOptions get currentPlatform {
    const apiKey = String.fromEnvironment('FIREBASE_API_KEY');
    const appId = String.fromEnvironment('FIREBASE_APP_ID');
    const projectId = String.fromEnvironment('FIREBASE_PROJECT_ID');
    const senderId = String.fromEnvironment('FIREBASE_MESSAGING_SENDER_ID');
    if (apiKey.isEmpty || appId.isEmpty || projectId.isEmpty) {
      throw StateError('Firebase not configured — see notifications/DEPLOY.md');
    }
    if (kIsWeb) {
      const vapid = String.fromEnvironment('FIREBASE_VAPID_KEY', defaultValue: '');
      return FirebaseOptions(
        apiKey: apiKey,
        appId: appId,
        projectId: projectId,
        messagingSenderId: senderId,
        authDomain: '$projectId.firebaseapp.com',
        storageBucket: '$projectId.appspot.com',
      );
    }
    return FirebaseOptions(
      apiKey: apiKey,
      appId: appId,
      projectId: projectId,
      messagingSenderId: senderId,
      iosBundleId: const String.fromEnvironment('FIREBASE_IOS_BUNDLE_ID', defaultValue: 'com.brunchy.app'),
    );
  }
}

typedef TokenRegistrar = Future<void> Function(String fcmToken, String platform);
typedef TokenRemover = Future<void> Function(String fcmToken);

/// FCM + Android notification channels (orders / offers / vendor_orders).
class BrunchyPush {
  BrunchyPush({
    required this.appKind,
    required this.registerToken,
    required this.removeToken,
    this.onNotificationTap,
  });

  final String appKind; // student | vendor
  final TokenRegistrar registerToken;
  final TokenRemover removeToken;
  final void Function(Map<String, String> data)? onNotificationTap;

  static final FlutterLocalNotificationsPlugin _local = FlutterLocalNotificationsPlugin();
  static bool _channelsReady = false;
  String? _token;
  bool _initialized = false;

  bool get isActive => _initialized && _token != null;

  Future<void> initialize() async {
    if (_initialized) return;
    if (kIsWeb) return;
    if (!BrunchyFirebaseOptions.isConfigured) return;

    await Firebase.initializeApp(options: BrunchyFirebaseOptions.currentPlatform);
    FirebaseMessaging.onBackgroundMessage(_firebaseBackgroundHandler);
    await _setupLocalNotifications();
    await _createAndroidChannels();

    final messaging = FirebaseMessaging.instance;
    await messaging.setForegroundNotificationPresentationOptions(alert: true, badge: true, sound: true);

    FirebaseMessaging.onMessage.listen(_onForegroundMessage);
    FirebaseMessaging.onMessageOpenedApp.listen(_onOpened);
    final initial = await messaging.getInitialMessage();
    if (initial != null) _onOpened(initial);

    _initialized = true;
  }

  Future<bool> requestPermission() async {
    if (!_initialized) await initialize();
    if (kIsWeb || !_initialized) return false;
    final settings = await FirebaseMessaging.instance.requestPermission(alert: true, badge: true, sound: true);
    return settings.authorizationStatus == AuthorizationStatus.authorized ||
        settings.authorizationStatus == AuthorizationStatus.provisional;
  }

  Future<void> syncTokenWithBackend() async {
    if (!_initialized) await initialize();
    if (kIsWeb || !_initialized) return;
    final token = await FirebaseMessaging.instance.getToken();
    if (token == null || token.isEmpty) return;
    _token = token;
    final platform = defaultTargetPlatform == TargetPlatform.iOS ? 'ios' : 'android';
    await registerToken(token, platform);
    FirebaseMessaging.instance.onTokenRefresh.listen((t) async {
      _token = t;
      await registerToken(t, platform);
    });
  }

  Future<void> unregister() async {
    final t = _token;
    if (t != null) await removeToken(t);
    _token = null;
    if (_initialized) await FirebaseMessaging.instance.deleteToken();
  }

  Future<void> _setupLocalNotifications() async {
    const android = AndroidInitializationSettings('@mipmap/ic_launcher');
    const ios = DarwinInitializationSettings();
    await _local.initialize(
      const InitializationSettings(android: android, iOS: ios),
      onDidReceiveNotificationResponse: (r) {
        final payload = r.payload;
        if (payload == null || onNotificationTap == null) return;
        final data = <String, String>{};
        for (final part in payload.split('&')) {
          final i = part.indexOf('=');
          if (i > 0) data[part.substring(0, i)] = Uri.decodeComponent(part.substring(i + 1));
        }
        onNotificationTap!(data);
      },
    );
  }

  Future<void> _createAndroidChannels() async {
    if (_channelsReady || kIsWeb) return;
    final plugin = _local.resolvePlatformSpecificImplementation<AndroidFlutterLocalNotificationsPlugin>();
    if (plugin == null) return;
  final channels = [
      const AndroidNotificationChannel(
        'orders',
        'Order updates',
        description: 'Ready, reminders, refunds',
        importance: Importance.high,
        playSound: true,
      ),
      const AndroidNotificationChannel(
        'offers',
        'Offers & nudges',
        description: 'Promotional notifications',
        importance: Importance.defaultImportance,
      ),
      const AndroidNotificationChannel(
        'vendor_orders',
        'Vendor orders',
        description: 'New orders and stall alerts',
        importance: Importance.max,
        playSound: true,
        sound: RawResourceAndroidNotificationSound('new_order'),
      ),
    ];
    for (final c in channels) {
      await plugin.createNotificationChannel(c);
    }
    _channelsReady = true;
  }

  void _onForegroundMessage(RemoteMessage message) {
    final n = message.notification;
    if (n == null) return;
    final channel = message.data['channel'] ?? (appKind == 'vendor' ? 'vendor_orders' : 'orders');
    final id = message.hashCode & 0x7fffffff;
    _local.show(
      id,
      n.title,
      n.body,
      NotificationDetails(
        android: AndroidNotificationDetails(
          channel,
          channel,
          importance: channel == 'vendor_orders' ? Importance.max : Importance.high,
          priority: Priority.high,
        ),
        iOS: const DarwinNotificationDetails(),
      ),
      payload: _encodePayload(message.data),
    );
  }

  void _onOpened(RemoteMessage message) {
    onNotificationTap?.call(message.data.map((k, v) => MapEntry(k, v ?? '')));
  }

  static String _encodePayload(Map<String, dynamic> data) =>
      data.entries.map((e) => '${e.key}=${Uri.encodeComponent(e.value?.toString() ?? '')}').join('&');
}

@pragma('vm:entry-point')
Future<void> _firebaseBackgroundHandler(RemoteMessage message) async {
  if (BrunchyFirebaseOptions.isConfigured) {
    await Firebase.initializeApp(options: BrunchyFirebaseOptions.currentPlatform);
  }
}