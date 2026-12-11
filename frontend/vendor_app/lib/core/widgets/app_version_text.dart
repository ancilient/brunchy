// lib/core/widgets/app_version_text.dart
// Shows the installed app version (from pubspec "version:", e.g. "v1.0.1+2"), so the label never goes stale.
import 'package:flutter/material.dart';
import 'package:package_info_plus/package_info_plus.dart';

class AppVersionText extends StatelessWidget {
  const AppVersionText({super.key, required this.prefix, this.style});

  /// Text before the version, e.g. "Brunchy Vendor v".
  final String prefix;
  final TextStyle? style;

  static final Future<PackageInfo> _info = PackageInfo.fromPlatform();

  @override
  Widget build(BuildContext context) => FutureBuilder<PackageInfo>(
        future: _info,
        builder: (context, snap) {
          final info = snap.data;
          final version = info == null ? '' : '${info.version}+${info.buildNumber}';
          return Text('$prefix$version', style: style);
        },
      );
}
