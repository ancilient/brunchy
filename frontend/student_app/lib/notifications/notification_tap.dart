typedef NotificationTapHandler = void Function(Map<String, String> data);

/// Wired by [StudentAppShell] so FCM taps can change tabs.
class NotificationTapBridge {
  static NotificationTapHandler? handle;
}