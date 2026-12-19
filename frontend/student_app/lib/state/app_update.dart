// New app versions. The admin panel sets the latest and minimum versions (GET /app-config); Google Play's in-app
// update does the download on Play installs, anything else (debug builds, sideloaded APKs) opens the store page.
import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:in_app_update/in_app_update.dart';
import 'package:package_info_plus/package_info_plus.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:url_launcher/url_launcher.dart';

enum UpdateStage { none, available, downloading, downloaded }

/// -1 when [a] is older than [b], 0 when equal, 1 when newer. Versions look like 1.4.0.
int compareVersions(String a, String b) {
  List<int> parts(String v) => v.split('+').first.split('.').map((p) => int.tryParse(p) ?? 0).toList();
  final x = parts(a), y = parts(b);
  for (var i = 0; i < 3; i++) {
    final d = (i < x.length ? x[i] : 0) - (i < y.length ? y[i] : 0);
    if (d != 0) return d.sign;
  }
  return 0;
}

class AppUpdate extends ChangeNotifier {
  AppUpdate(this._prefs);

  final SharedPreferences _prefs;
  static const _snoozeKey = 'brunchy_update_snoozed_until';
  static const _snooze = Duration(days: 3);
  static final _storePage = Uri.parse('https://play.google.com/store/apps/details?id=com.ancilient.brunchy');

  String? installed;
  String latest = '0.0.0';
  String minimum = '0.0.0';
  bool _forceSwitch = false;
  /// Admin's note shown on the banner and the force update screen. Null = use the app's own wording.
  String? message;
  UpdateStage stage = UpdateStage.none;
  StreamSubscription<InstallStatus>? _installs;

  bool get _android => !kIsWeb && defaultTargetPlatform == TargetPlatform.android;

  /// Force update is on and this app is below the minimum: nothing else works until it updates.
  bool get mustUpdate => _forceSwitch && installed != null && compareVersions(installed!, minimum) < 0;

  bool get showBanner {
    if (mustUpdate) return false;
    if (stage == UpdateStage.available) {
      final until = _prefs.getInt(_snoozeKey) ?? 0;
      return DateTime.now().millisecondsSinceEpoch > until;
    }
    return stage != UpdateStage.none;
  }

  Future<void> applyConfig(Map<String, dynamic> config) async {
    installed ??= (await PackageInfo.fromPlatform()).version;
    latest = config['latestAppVersion'] as String? ?? latest;
    minimum = config['minAppVersion'] as String? ?? minimum;
    _forceSwitch = config['forceUpdate'] == true;
    message = config['updateMessage'] as String?;
    if (stage == UpdateStage.none && compareVersions(installed!, latest) < 0) stage = UpdateStage.available;
    notifyListeners();
  }

  /// Hides the banner for a few days. A download that already started keeps showing.
  void snooze() {
    _prefs.setInt(_snoozeKey, DateTime.now().add(_snooze).millisecondsSinceEpoch);
    notifyListeners();
  }

  /// Banner "Update": downloads in the background while the student keeps ordering.
  Future<void> start() async {
    if (await _playUpdate(immediate: false)) return;
    await launchUrl(_storePage, mode: LaunchMode.externalApplication);
  }

  /// Force update screen: Play's full-screen update, which the student can't skip.
  Future<void> updateNow() async {
    if (await _playUpdate(immediate: true)) return;
    await launchUrl(_storePage, mode: LaunchMode.externalApplication);
  }

  /// Installs the downloaded update; Android restarts the app.
  Future<void> restart() => InAppUpdate.completeFlexibleUpdate();

  /// False when Play can't do it (not installed from Play, or Play doesn't see the release yet).
  Future<bool> _playUpdate({required bool immediate}) async {
    if (!_android) return false;
    try {
      final info = await InAppUpdate.checkForUpdate();
      if (info.updateAvailability != UpdateAvailability.updateAvailable) return false;
      if (immediate) {
        if (!info.immediateUpdateAllowed) return false;
        await InAppUpdate.performImmediateUpdate();
        return true;
      }
      if (!info.flexibleUpdateAllowed) return false;
      _installs ??= InAppUpdate.installUpdateListener.listen(_onInstallStatus);
      _setStage(UpdateStage.downloading);
      if (await InAppUpdate.startFlexibleUpdate() != AppUpdateResult.success) _setStage(UpdateStage.available);
      return true;
    } on PlatformException catch (_) {
      return false;
    }
  }

  void _onInstallStatus(InstallStatus status) {
    switch (status) {
      case InstallStatus.downloaded:
        _setStage(UpdateStage.downloaded);
      case InstallStatus.failed || InstallStatus.canceled:
        _setStage(UpdateStage.available);
      default:
        break;
    }
  }

  void _setStage(UpdateStage next) {
    if (stage == next) return;
    stage = next;
    notifyListeners();
  }

  @override
  void dispose() {
    _installs?.cancel();
    super.dispose();
  }
}
