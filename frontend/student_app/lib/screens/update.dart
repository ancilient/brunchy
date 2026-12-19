// "New version" banner on Home and the force update screen (state in state/app_update.dart).
import 'package:flutter/material.dart';
import 'package:flutter/services.dart' show SystemUiOverlayStyle;

import '../state/app_update.dart';
import '../ui/icons.dart';
import '../ui/theme.dart';

/// Home banner: offers the update, shows the download, then asks for a restart.
class UpdateBanner extends StatelessWidget {
  const UpdateBanner({super.key, required this.update});
  final AppUpdate update;

  @override
  Widget build(BuildContext context) {
    final ready = update.stage == UpdateStage.downloaded;
    final downloading = update.stage == UpdateStage.downloading;
    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: ready ? C.espresso : Colors.white,
        borderRadius: BorderRadius.circular(18),
        border: ready ? null : Border.all(color: C.honeyLight, width: 1.5),
        boxShadow: [BoxShadow(color: C.a(Colors.black, ready ? 0.18 : 0.05), blurRadius: 14, offset: const Offset(0, 4))],
      ),
      child: Row(children: [
        Container(
          width: 40,
          height: 40,
          decoration: BoxDecoration(color: ready ? C.a(C.honey, 0.18) : C.amber100, borderRadius: BorderRadius.circular(12)),
          alignment: Alignment.center,
          child: LIcon(ready ? 'Check' : 'Download', size: 19, color: ready ? C.honey : C.caramel),
        ),
        const SizedBox(width: 10),
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            txt(ready ? 'Update ready' : downloading ? 'Downloading update…' : 'New version available', 12.5, w: w7, color: ready ? Colors.white : C.slate800),
            const SizedBox(height: 3),
            if (downloading)
              Padding(
                padding: const EdgeInsets.only(top: 4, bottom: 2),
                child: ClipRRect(
                  borderRadius: BorderRadius.circular(9),
                  child: const LinearProgressIndicator(minHeight: 5, color: C.honey, backgroundColor: C.amber100),
                ),
              )
            else
              txt(
                ready ? 'Restart Brunchy to finish. Your cart is saved.' : update.message ?? 'Faster, smoother Brunchy. Takes under a minute.',
                11,
                color: ready ? C.tan : C.slate500,
                height: 1.35,
              ),
          ]),
        ),
        if (!downloading) ...[
          const SizedBox(width: 8),
          Tap(
            onTap: ready ? update.restart : update.start,
            child: Container(
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 7),
              decoration: BoxDecoration(color: ready ? C.honey : C.espresso, borderRadius: BorderRadius.circular(99)),
              child: txt(ready ? 'Restart' : 'Update', 11, w: w7, color: ready ? C.espresso : Colors.white),
            ),
          ),
        ],
        if (update.stage == UpdateStage.available)
          Tap(
            onTap: update.snooze,
            child: const Padding(padding: EdgeInsets.only(left: 6), child: LIcon('X', size: 16, color: C.slate400)),
          ),
      ]),
    );
  }
}

/// Covers the whole app while Force update is on and this version is below the minimum.
class ForceUpdateScreen extends StatelessWidget {
  const ForceUpdateScreen({super.key, required this.update});
  final AppUpdate update;

  @override
  Widget build(BuildContext context) {
    final pad = MediaQuery.of(context).padding;
    // White page: dark status bar icons, so the clock and battery stay visible.
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: const SystemUiOverlayStyle(statusBarColor: Colors.transparent, statusBarIconBrightness: Brightness.dark, statusBarBrightness: Brightness.light),
      child: Material(
      color: Colors.white,
      child: Padding(
        padding: EdgeInsets.fromLTRB(28, pad.top + 56, 28, pad.bottom + 28),
        child: Column(children: [
          Container(
            width: 190,
            height: 190,
            decoration: const BoxDecoration(
              shape: BoxShape.circle,
              gradient: RadialGradient(colors: [C.honeyLight, C.cream], stops: [0, 1]),
            ),
            child: Stack(alignment: Alignment.center, children: [
              brandLogo(112),
              Positioned(
                right: 20,
                bottom: 22,
                child: Container(
                  width: 46,
                  height: 46,
                  decoration: BoxDecoration(color: C.espresso, shape: BoxShape.circle, border: Border.all(color: Colors.white, width: 4)),
                  alignment: Alignment.center,
                  child: const LIcon('Download', size: 18, color: C.honey),
                ),
              ),
            ]),
          ),
          const SizedBox(height: 30),
          txt('Time for a quick update', 24, w: w8, color: C.slate900, align: TextAlign.center, height: 1.2),
          const SizedBox(height: 10),
          txt(
            update.message ?? 'This version of Brunchy is too old to keep ordering. Update to continue.',
            13.5,
            color: C.cocoa,
            align: TextAlign.center,
            height: 1.55,
          ),
          const SizedBox(height: 20),
          Row(mainAxisAlignment: MainAxisAlignment.center, children: [
            _chip('You have ${update.installed}', C.purple50),
            const SizedBox(width: 8),
            _chip('Needs ${update.minimum}', C.amber100),
          ]),
          const SizedBox(height: 22),
          Container(
            width: double.infinity,
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
            decoration: BoxDecoration(color: C.cream, borderRadius: BorderRadius.circular(18)),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              _point('Your orders and cart stay safe'),
              const SizedBox(height: 8),
              _point('Takes less than a minute'),
            ]),
          ),
          const Spacer(),
          GradientButton(onTap: update.updateNow, radius: 18, child: Center(child: txt('Update now', 15, w: w8, color: C.espresso))),
          const SizedBox(height: 12),
          txt('Opens Google Play', 11.5, color: C.slate400),
        ]),
      ),
      ),
    );
  }

  Widget _chip(String label, Color fill) => Container(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
        decoration: BoxDecoration(color: fill, borderRadius: BorderRadius.circular(99)),
        child: txt(label, 11.5, w: w6, color: C.slate800),
      );

  Widget _point(String label) => Row(children: [
        const LIcon('Check', size: 15, color: C.caramel),
        const SizedBox(width: 8),
        txt(label, 12.5, color: C.slate800),
      ]);
}
