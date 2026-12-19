import 'package:brunchy/state/app_update.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:package_info_plus/package_info_plus.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  test('compares versions part by part', () {
    expect(compareVersions('1.0.3', '1.1.0'), -1);
    expect(compareVersions('1.10.0', '1.9.9'), 1);
    expect(compareVersions('1.2.0', '1.2.0'), 0);
    expect(compareVersions('1.2.0+7', '1.2.0'), 0);
  });

  group('AppUpdate', () {
    late AppUpdate update;

    setUp(() async {
      TestWidgetsFlutterBinding.ensureInitialized();
      PackageInfo.setMockInitialValues(appName: 'Brunchy', packageName: 'com.ancilient.brunchy', version: '1.0.3', buildNumber: '4', buildSignature: '');
      SharedPreferences.setMockInitialValues({});
      update = AppUpdate(await SharedPreferences.getInstance());
    });

    test('shows the banner only when a newer version is out', () async {
      await update.applyConfig({'latestAppVersion': '1.0.3', 'minAppVersion': '1.0.0', 'forceUpdate': false});
      expect(update.showBanner, isFalse);
      await update.applyConfig({'latestAppVersion': '1.1.0', 'minAppVersion': '1.0.0', 'forceUpdate': false});
      expect(update.showBanner, isTrue);
      update.snooze();
      expect(update.showBanner, isFalse);
    });

    test('blocks the app only when Force update is on and the app is below the minimum', () async {
      await update.applyConfig({'latestAppVersion': '1.1.0', 'minAppVersion': '1.1.0', 'forceUpdate': false});
      expect(update.mustUpdate, isFalse);
      await update.applyConfig({'latestAppVersion': '1.1.0', 'minAppVersion': '1.1.0', 'forceUpdate': true});
      expect(update.mustUpdate, isTrue);
      expect(update.showBanner, isFalse);
      await update.applyConfig({'latestAppVersion': '1.1.0', 'minAppVersion': '1.0.3', 'forceUpdate': true});
      expect(update.mustUpdate, isFalse);
    });
  });
}
