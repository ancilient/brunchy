// SplashLogo.tsx and Header.tsx
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:lottie/lottie.dart';

import '../ui/festive.dart';
import '../ui/icons.dart';
import '../ui/theme.dart';

class SplashLogo extends StatefulWidget {
  const SplashLogo({super.key, required this.onFinish});
  final VoidCallback onFinish;
  @override
  State<SplashLogo> createState() => _SplashLogoState();
}

class _SplashLogoState extends State<SplashLogo> with SingleTickerProviderStateMixin {
  // Brunchy logo animation (assets/splash, built from the real logo): disc pops, the burger builds itself,
  // takes a bite, then "Brunchy" rises in. The quote at the bottom fades in with the letters.
  late final _c = AnimationController(vsync: this, duration: const Duration(seconds: 3));
  late final _quote = CurvedAnimation(parent: _c, curve: const Interval(0.6, 0.82, curve: Curves.easeOutCubic));
  bool _fading = false;
  Timer? _fallback;

  @override
  void initState() {
    super.initState();
    _c.addStatusListener((st) {
      if (st == AnimationStatus.completed) _finish(const Duration(milliseconds: 250));
    });
    // If the animation cannot load for any reason, never block the app.
    _fallback = Timer(const Duration(seconds: 5), () => _finish(Duration.zero));
  }

  void _finish(Duration hold) {
    _fallback?.cancel();
    Future.delayed(hold, () {
      if (!mounted || _fading) return;
      setState(() => _fading = true);
      Future.delayed(const Duration(milliseconds: 380), () { if (mounted) widget.onFinish(); });
    });
  }

  @override
  void dispose() {
    _fallback?.cancel();
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final size = MediaQuery.of(context).size;
    final logo = (size.shortestSide * 0.9).clamp(240.0, 460.0);
    return IgnorePointer(
      ignoring: _fading,
      child: AnimatedOpacity(
        opacity: _fading ? 0.0 : 1.0,
        duration: const Duration(milliseconds: 350),
        child: Container(
          color: C.page,
          child: Stack(children: [
            Center(
              child: Lottie.asset(
                'assets/splash/brunchy_splash.json',
                controller: _c,
                width: logo,
                height: logo,
                onLoaded: (comp) => _c
                  ..duration = comp.duration
                  ..forward(),
                errorBuilder: (_, __, ___) {
                  _finish(const Duration(milliseconds: 600));
                  return const SizedBox.shrink();
                },
              ),
            ),
            Positioned(
              left: 0,
              right: 0,
              bottom: MediaQuery.of(context).padding.bottom + 28,
              child: AnimatedBuilder(
                animation: _quote,
                builder: (_, child) => Opacity(
                  opacity: _quote.value,
                  child: Transform.translate(offset: Offset(0, 14 * (1 - _quote.value)), child: child),
                ),
                child: Text.rich(
                  TextSpan(children: [
                    TextSpan(text: 'A product of ', style: ts(12, w: w5, color: C.slate500, spacing: 0.3)),
                    TextSpan(text: 'ANCILIENT', style: ts(12, w: w8, color: C.slate800, spacing: 2.4)),
                  ]),
                  textAlign: TextAlign.center,
                ),
              ),
            ),
          ]),
        ),
      ),
    );
  }
}

class Header extends StatelessWidget {
  const Header({
    super.key,
    required this.onReplaySplash,
    this.initials,
    this.onOpenProfile,
    this.onOpenNotifications,
    this.notificationUnread = 0,
  });
  final VoidCallback onReplaySplash;
  final String? initials; // shown as the profile avatar once signed in
  final VoidCallback? onOpenProfile;
  final VoidCallback? onOpenNotifications;
  final int notificationUnread;

  @override
  Widget build(BuildContext context) {
    // Christmas: espresso header with falling snow and twinkling stars, the logo wears a Santa hat.
    final xmas = isChristmas(context);
    final bar = Container(
      decoration: BoxDecoration(
        color: xmas ? Colors.transparent : C.page,
        border: xmas ? null : Border(bottom: BorderSide(color: C.a(C.amber200, 0.6))),
        boxShadow: [BoxShadow(color: C.a(Colors.black, 0.05), blurRadius: 2, offset: const Offset(0, 1))],
      ),
      padding: EdgeInsets.only(top: MediaQuery.of(context).padding.top),
      child: Center(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 448),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
            child: Row(children: [
              // Brand & Subtitle
              xmas ? SantaHat(width: 26, left: 1, top: -9, child: brandLogo(40)) : brandLogo(40),
              const SizedBox(width: 10),
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
                  txt('Brunchy', 20, w: w8, font: F.display, spacing: -0.5, height: 1, color: xmas ? Colors.white : C.slate900),
                  const SizedBox(height: 2),
                  txt(xmas ? FestiveCopy(DateTime.now()).tagline : 'Pre-Book • Skip Queue • Enjoy Food', 10, w: w5, color: xmas ? C.honeyLight : C.slate500, maxLines: 1),
                ]),
              ),
              if (onOpenNotifications != null) ...[
                Tap(
                  onTap: onOpenNotifications,
                  child: Stack(
                    clipBehavior: Clip.none,
                    children: [
                      Container(
                        width: 40,
                        height: 40,
                        decoration: BoxDecoration(color: Colors.white, shape: BoxShape.circle, border: Border.all(color: C.amber200)),
                        child: const Center(child: LIcon('Bell', size: 18, color: C.slate700)),
                      ),
                      if (notificationUnread > 0)
                        Positioned(
                          right: -2,
                          top: -2,
                          child: Container(
                            padding: const EdgeInsets.symmetric(horizontal: 5, vertical: 2),
                            decoration: BoxDecoration(color: C.brand, borderRadius: BorderRadius.circular(10)),
                            child: txt(notificationUnread > 9 ? '9+' : '$notificationUnread', 9, w: w7, color: Colors.white),
                          ),
                        ),
                    ],
                  ),
                ),
                const SizedBox(width: 8),
              ],
              if (initials != null)
                Tap(
                  scale: 0.94,
                  onTap: onOpenProfile,
                  child: Container(
                    width: 40, height: 40,
                    padding: const EdgeInsets.all(2),
                    decoration: BoxDecoration(
                      color: Colors.white,
                      shape: BoxShape.circle,
                      boxShadow: [BoxShadow(color: C.a(Colors.black, 0.05), blurRadius: 4, offset: const Offset(0, 1))],
                    ),
                    child: Container(
                      decoration: const BoxDecoration(
                        shape: BoxShape.circle,
                        gradient: LinearGradient(begin: Alignment.topLeft, end: Alignment.bottomRight, colors: [C.amber100, C.orange200]),
                      ),
                      alignment: Alignment.center,
                      child: txt(initials!, 12, w: w7, color: C.slate700),
                    ),
                  ),
                ),
            ]),
          ),
        ),
      ),
    );
    if (!xmas) return bar;
    return AnnotatedRegion<SystemUiOverlayStyle>(
      // light status-bar icons on the dark festive header
      value: const SystemUiOverlayStyle(statusBarColor: Colors.transparent, statusBarIconBrightness: Brightness.light, statusBarBrightness: Brightness.dark),
      child: Stack(children: [
        const Positioned.fill(child: ColoredBox(color: C.espresso)),
        const Positioned.fill(child: Snowfall(count: 26, stars: 7, seed: 7)),
        bar,
      ]),
    );
  }
}
