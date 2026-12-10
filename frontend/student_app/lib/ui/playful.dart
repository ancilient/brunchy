// Playful, UI-only motion: the realistic empty-state pictures with gentle motion (tiffin, thali, idli,
// cold chai, closed stall), steam on hot dishes, the chai pour loader, filter coffee pull to refresh, the dosa on the
// cooking screen, food confetti, the idli thumbs up and the time-of-day greeting.
// Everything loops softly and stands still when the phone asks for reduced motion.
import 'dart:async';
import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter/scheduler.dart';

import 'theme.dart';

// ---------------------------------------------------------------------------------------------------------
// Small timing helpers
// ---------------------------------------------------------------------------------------------------------

/// Keyframes: [[time, value], ...] with times from 0 to 1, eased between each pair.
double kf(double t, List<List<double>> p) {
  for (var i = 1; i < p.length; i++) {
    if (t <= p[i][0]) {
      final span = p[i][0] - p[i - 1][0];
      final local = span <= 0 ? 1.0 : ((t - p[i - 1][0]) / span).clamp(0.0, 1.0);
      return p[i - 1][1] + (p[i][1] - p[i - 1][1]) * Curves.easeInOut.transform(local);
    }
  }
  return p.last[1];
}

/// 0 → 1 → 0 smooth wave, [cycles] times per loop.
double wave(double t, [double cycles = 1, double phase = 0]) => 0.5 - 0.5 * math.cos(2 * math.pi * (t * cycles + phase));

bool _still(BuildContext context) => MediaQuery.maybeDisableAnimationsOf(context) ?? false;

/// A repeating controller that pauses when reduced motion is on.
mixin _Looping<T extends StatefulWidget> on State<T>, TickerProviderStateMixin<T> {
  late final AnimationController loop = AnimationController(vsync: this, duration: loopDuration);
  Duration get loopDuration;
  bool still = false;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    still = _still(context);
    if (still) {
      loop.stop();
    } else if (!loop.isAnimating) {
      loop.repeat();
    }
  }

  @override
  void dispose() {
    loop.dispose();
    super.dispose();
  }
}

// ---------------------------------------------------------------------------------------------------------
// Empty-state characters
// ---------------------------------------------------------------------------------------------------------

enum ArtKind { tiffin, plate, search, offline, closed }

/// One of the five realistic empty-state pictures (assets/empty), each with its own gentle motion:
/// the open tiffin rattles, the empty thali tilts and floats, the idli squishes and hops, the cold chai
/// sways with "z z z", and the bulb over the closed stall glows.
class PlayfulArt extends StatefulWidget {
  const PlayfulArt(this.kind, {super.key, this.width = 190});
  final ArtKind kind;
  final double width;
  @override
  State<PlayfulArt> createState() => _PlayfulArtState();
}

class _PlayfulArtState extends State<PlayfulArt> with TickerProviderStateMixin, _Looping<PlayfulArt> {
  @override
  Duration get loopDuration => switch (widget.kind) {
        ArtKind.tiffin => const Duration(milliseconds: 3200),
        ArtKind.plate => const Duration(milliseconds: 3600),
        ArtKind.search => const Duration(milliseconds: 2800),
        ArtKind.offline => const Duration(milliseconds: 3000),
        ArtKind.closed => const Duration(milliseconds: 2400),
      };

  Widget _motion(double t, Widget img) {
    switch (widget.kind) {
      case ArtKind.tiffin: // a little rattle every few seconds
        final deg = kf(t, [[0, 0], [.62, 0], [.66, -6], [.70, 5], [.74, -4], [.78, 3], [.82, 0], [1, 0]]);
        return Transform.rotate(angle: deg * math.pi / 180, alignment: const Alignment(0, 0.9), child: img);
      case ArtKind.plate: // slow tilt and float
        return Transform.translate(
          offset: Offset(0, -5 * wave(t)),
          child: Transform.rotate(angle: (-4 + 8 * wave(t)) * math.pi / 180, child: img),
        );
      case ArtKind.search: // squish and hop
        final sx = kf(t, [[0, 1], [.55, 1], [.62, 1.04], [.72, .97], [.82, 1.02], [.9, 1], [1, 1]]);
        final sy = kf(t, [[0, 1], [.55, 1], [.62, .94], [.72, 1.05], [.82, .97], [.9, 1], [1, 1]]);
        final dy = kf(t, [[0, 0], [.55, 0], [.62, 3], [.72, -10], [.82, 0], [1, 0]]);
        return Transform.translate(
          offset: Offset(0, dy),
          child: Transform(alignment: Alignment.bottomCenter, transform: Matrix4.diagonal3Values(sx, sy, 1), child: img),
        );
      case ArtKind.offline: // sleepy sway with floating z's
        final w = widget.width;
        return Stack(clipBehavior: Clip.none, alignment: Alignment.center, children: [
          Transform.rotate(angle: 2 * math.sin(2 * math.pi * t) * math.pi / 180, alignment: Alignment.bottomCenter, child: img),
          for (var i = 0; i < 3; i++)
            Builder(builder: (_) {
              final p = (t + i / 3) % 1;
              return Positioned(
                left: w * 0.24 + 18 * p,
                top: w * 0.12 - 30 * p,
                child: Opacity(
                  opacity: kf(p, [[0, 0], [.4, 1], [1, 0]]),
                  child: Transform.scale(scale: 0.6 + 0.55 * p, child: txt('z', 16, w: w8, color: C.caramel)),
                ),
              );
            }),
        ]);
      case ArtKind.closed: // the bulb glows and flickers, the stall floats a touch
        final flicker = (t > 0.45 && t < 0.48) ? 0.35 : 0.55 + 0.4 * wave(t);
        final w = widget.width;
        return Stack(clipBehavior: Clip.none, alignment: Alignment.center, children: [
          Transform.translate(offset: Offset(0, -3 * wave(t)), child: img),
          Positioned(
            top: w * 0.02,
            child: IgnorePointer(
              child: Container(
                width: w * 0.38,
                height: w * 0.38,
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  gradient: RadialGradient(colors: [C.a(C.honey, 0.8 * flicker), C.a(C.honey, 0)]),
                ),
              ),
            ),
          ),
        ]);
    }
  }

  @override
  Widget build(BuildContext context) {
    final h = widget.width * 140 / 160;
    final img = Image.asset('assets/empty/${widget.kind.name}.png', width: widget.width * 0.92, height: h * 0.92, fit: BoxFit.contain, filterQuality: FilterQuality.medium);
    return SizedBox(
      width: widget.width,
      height: h,
      child: Center(child: AnimatedBuilder(animation: loop, builder: (_, __) => _motion(still ? 0 : loop.value, img))),
    );
  }
}

// ---------------------------------------------------------------------------------------------------------
// Steam over hot dishes
// ---------------------------------------------------------------------------------------------------------

/// Is this a dish that is served hot? Those photos get soft steam.
bool isHotDish(String name) {
  final n = name.toLowerCase();
  if (n.contains('cold') || n.contains('juice')) return false;
  return const ['chai', 'tea', 'coffee', 'dosa', 'parotta', 'thali', 'samosa', 'idli', 'meals', 'biryani'].any(n.contains);
}

/// Three soft white wisps rising over a food photo.
class Steam extends StatefulWidget {
  const Steam({super.key, this.width = 30, this.height = 26});
  final double width;
  final double height;
  @override
  State<Steam> createState() => _SteamState();
}

class _SteamState extends State<Steam> with TickerProviderStateMixin, _Looping<Steam> {
  @override
  Duration get loopDuration => const Duration(milliseconds: 2600);

  @override
  Widget build(BuildContext context) {
    if (still) return SizedBox(width: widget.width, height: widget.height);
    return IgnorePointer(
      child: RepaintBoundary(
        child: AnimatedBuilder(
          animation: loop,
          builder: (_, __) => CustomPaint(size: Size(widget.width, widget.height), painter: _SteamPainter(loop.value)),
        ),
      ),
    );
  }
}

class _SteamPainter extends CustomPainter {
  _SteamPainter(this.t);
  final double t;
  @override
  void paint(Canvas canvas, Size size) {
    for (var i = 0; i < 3; i++) {
      final p = (t + i / 3) % 1;
      final x = size.width * (0.25 + 0.25 * i);
      final rise = size.height * 0.45 * p;
      final o = kf(p, [[0, 0], [.3, .9], [.75, .5], [1, 0]]);
      final h = size.height * 0.6;
      final top = size.height - h - rise;
      final path = Path()
        ..moveTo(x, top + h)
        ..cubicTo(x - 4, top + h * 0.66, x + 4, top + h * 0.33, x, top);
      canvas.drawPath(
        path,
        Paint()
          ..color = Colors.white.withValues(alpha: o)
          ..style = PaintingStyle.stroke
          ..strokeWidth = 2.4
          ..strokeCap = StrokeCap.round
          ..maskFilter = const MaskFilter.blur(BlurStyle.normal, 0.6),
      );
    }
  }

  @override
  bool shouldRepaint(_SteamPainter old) => old.t != t;
}

// ---------------------------------------------------------------------------------------------------------
// Chai pour loader (instead of a spinner)
// ---------------------------------------------------------------------------------------------------------

class ChaiLoader extends StatefulWidget {
  const ChaiLoader({super.key, this.size = 56});
  final double size;
  @override
  State<ChaiLoader> createState() => _ChaiLoaderState();
}

class _ChaiLoaderState extends State<ChaiLoader> with TickerProviderStateMixin, _Looping<ChaiLoader> {
  @override
  Duration get loopDuration => const Duration(milliseconds: 2200);

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      width: widget.size,
      height: widget.size,
      child: AnimatedBuilder(animation: loop, builder: (_, __) => CustomPaint(painter: _ChaiPainter(still ? 0.6 : loop.value))),
    );
  }
}

class _ChaiPainter extends CustomPainter {
  _ChaiPainter(this.t);
  final double t;
  @override
  void paint(Canvas canvas, Size size) {
    final s = size.width / 40;
    canvas.save();
    canvas.scale(s);
    // fills for 75% of the loop, holds, then gently empties
    final fill = t < 0.7 ? Curves.easeOut.transform(t / 0.7) : t < 0.85 ? 1.0 : 1 - (t - 0.85) / 0.15;
    final glass = Path()
      ..moveTo(11, 12)
      ..lineTo(29, 12)
      ..lineTo(27, 37)
      ..lineTo(13, 37)
      ..close();
    canvas.drawPath(glass, Paint()..color = Colors.white);
    canvas.save();
    canvas.clipPath(glass);
    final level = 37 - 24 * fill;
    canvas.drawRect(Rect.fromLTRB(0, level, 40, 40), Paint()..color = const Color(0xFFC8945A));
    final wobble = math.sin(t * math.pi * 8) * 0.8;
    canvas.drawLine(Offset(10, level + wobble), Offset(30, level - wobble), Paint()
      ..color = C.honeySoft
      ..strokeWidth = 2);
    canvas.restore();
    canvas.drawPath(glass, Paint()
      ..color = C.espresso
      ..style = PaintingStyle.stroke
      ..strokeWidth = 2
      ..strokeJoin = StrokeJoin.round);
    // the stream pouring in from above while it fills
    if (t < 0.7) {
      canvas.drawLine(const Offset(20, 0), Offset(20, level), Paint()
        ..color = const Color(0xFFC8945A)
        ..strokeWidth = 2.6
        ..strokeCap = StrokeCap.round);
    }
    canvas.restore();
  }

  @override
  bool shouldRepaint(_ChaiPainter old) => old.t != t;
}

// ---------------------------------------------------------------------------------------------------------
// Filter coffee pull to refresh
// ---------------------------------------------------------------------------------------------------------

/// Wrap a scroll view that uses bouncing physics. Pulling down fills a davara with filter coffee; letting go
/// past the line pours coffee from the tumbler until [onRefresh] finishes.
class CoffeeRefresh extends StatefulWidget {
  const CoffeeRefresh({super.key, required this.child, required this.onRefresh});
  final Widget child;
  final Future<void> Function() onRefresh;
  @override
  State<CoffeeRefresh> createState() => _CoffeeRefreshState();
}

class _CoffeeRefreshState extends State<CoffeeRefresh> with SingleTickerProviderStateMixin {
  static const _trigger = 56.0;
  late final _pour = AnimationController(vsync: this, duration: const Duration(milliseconds: 1400));
  double _pull = 0;
  bool _busy = false;

  @override
  void dispose() {
    _pour.dispose();
    super.dispose();
  }

  Future<void> _start() async {
    setState(() => _busy = true);
    _pour.repeat();
    try {
      await Future.wait([widget.onRefresh(), Future<void>.delayed(const Duration(milliseconds: 1400))]);
    } catch (_) {}
    if (!mounted) return;
    _pour.stop();
    setState(() {
      _busy = false;
      _pull = 0;
    });
  }

  bool _armed = false;

  bool _onScroll(ScrollNotification n) {
    if (n.depth != 0 || _busy) return false;
    final px = n.metrics.pixels - n.metrics.minScrollExtent;
    final dragging = (n is ScrollUpdateNotification && n.dragDetails != null) || (n is OverscrollNotification && n.dragDetails != null);
    if (px < 0) {
      setState(() => _pull = -px);
      if (dragging && _pull >= _trigger) _armed = true;
    } else if (_pull != 0) {
      setState(() => _pull = 0);
    }
    // The finger let go after pulling past the line: pour and reload.
    final letGo = (n is ScrollUpdateNotification && n.dragDetails == null) || n is ScrollEndNotification;
    if (letGo && _armed) {
      _armed = false;
      _start();
    }
    return false;
  }

  @override
  Widget build(BuildContext context) {
    final show = _busy || _pull > 6;
    final p = (_pull / _trigger).clamp(0.0, 1.0);
    return NotificationListener<ScrollNotification>(
      onNotification: _onScroll,
      child: Stack(children: [
        widget.child,
        Positioned(
          top: 10,
          left: 0,
          right: 0,
          child: IgnorePointer(
            child: Center(
              child: AnimatedOpacity(
                opacity: show ? 1 : 0,
                duration: const Duration(milliseconds: 180),
                child: Transform.scale(
                  scale: _busy ? 1 : 0.7 + 0.3 * p,
                  child: Container(
                    width: 58,
                    height: 58,
                    decoration: BoxDecoration(color: Colors.white, shape: BoxShape.circle, boxShadow: C.softShadow(0.14)),
                    padding: const EdgeInsets.all(9),
                    child: AnimatedBuilder(
                      animation: _pour,
                      builder: (_, __) => CustomPaint(painter: _CoffeePainter(fill: p, pouring: _busy, t: _pour.value)),
                    ),
                  ),
                ),
              ),
            ),
          ),
        ),
      ]),
    );
  }
}

class _CoffeePainter extends CustomPainter {
  _CoffeePainter({required this.fill, required this.pouring, required this.t});
  final double fill;
  final bool pouring;
  final double t;

  @override
  void paint(Canvas canvas, Size size) {
    canvas.save();
    canvas.scale(size.width / 40);
    const coffee = Color(0xFFC8945A);
    final line = Paint()
      ..color = C.espresso
      ..style = PaintingStyle.stroke
      ..strokeWidth = 2.2
      ..strokeCap = StrokeCap.round
      ..strokeJoin = StrokeJoin.round;
    // davara (the wide bowl)
    final bowl = Path()
      ..moveTo(5, 25)
      ..quadraticBezierTo(7, 38, 20, 38)
      ..quadraticBezierTo(33, 38, 35, 25)
      ..close();
    canvas.drawPath(bowl, Paint()..color = const Color(0xFFEFE6DA));
    final level = pouring ? 0.45 + 0.4 * wave(t) : fill;
    canvas.save();
    canvas.clipPath(bowl);
    canvas.drawRect(Rect.fromLTRB(0, 38 - 13 * level, 40, 40), Paint()..color = coffee);
    canvas.drawLine(Offset(4, 38 - 13 * level), Offset(36, 38 - 13 * level), Paint()
      ..color = C.honeySoft
      ..strokeWidth = 1.6);
    canvas.restore();
    canvas.drawPath(bowl, line);
    canvas.drawLine(const Offset(3, 25), const Offset(37, 25), line..strokeWidth = 2.6);
    // tumbler: upright while pulling, tipped over the bowl while pouring
    final tip = pouring ? -1.05 + 0.08 * math.sin(t * 2 * math.pi) : -0.25 * fill;
    canvas.save();
    canvas.translate(27, 10);
    canvas.rotate(tip);
    final tumbler = Path()
      ..moveTo(-5, -8)
      ..lineTo(5, -8)
      ..lineTo(4, 8)
      ..lineTo(-4, 8)
      ..close();
    canvas.drawPath(tumbler, Paint()..color = const Color(0xFFEFE6DA));
    canvas.drawPath(tumbler, line..strokeWidth = 2.2);
    canvas.restore();
    if (pouring) {
      // the stream, with a little wobble
      final lip = Offset(27 + math.cos(tip - math.pi / 2) * 8 - 5 * math.cos(tip), 10 + math.sin(tip - math.pi / 2) * 8 - 5 * math.sin(tip));
      final path = Path()
        ..moveTo(lip.dx, lip.dy)
        ..quadraticBezierTo(lip.dx - 3 + math.sin(t * 12) * 0.8, (lip.dy + 30) / 2, 19, 36 - 13 * level);
      canvas.drawPath(path, Paint()
        ..color = coffee
        ..style = PaintingStyle.stroke
        ..strokeWidth = 2.4
        ..strokeCap = StrokeCap.round);
    }
    canvas.restore();
  }

  @override
  bool shouldRepaint(_CoffeePainter old) => old.fill != fill || old.pouring != pouring || old.t != t;
}

// ---------------------------------------------------------------------------------------------------------
// Dosa flipping on the cooking screen
// ---------------------------------------------------------------------------------------------------------

/// A dosa on a tawa that flips now and then. [urgency] 0..1: the closer to ready, the faster it flips.
class DosaTawa extends StatefulWidget {
  const DosaTawa({super.key, this.urgency = 0, this.size = 64});
  final double urgency;
  final double size;
  @override
  State<DosaTawa> createState() => _DosaTawaState();
}

class _DosaTawaState extends State<DosaTawa> with SingleTickerProviderStateMixin {
  late final Ticker _ticker;
  Duration _last = Duration.zero;
  double _phase = 0;
  int _flips = 0;

  @override
  void initState() {
    super.initState();
    _ticker = createTicker((elapsed) {
      final dt = (elapsed - _last).inMicroseconds / 1e6;
      _last = elapsed;
      final period = 2.4 - 1.5 * widget.urgency.clamp(0.0, 1.0); // seconds per flip
      setState(() {
        _phase += dt / period;
        if (_phase >= 1) {
          _phase -= 1;
          _flips++;
        }
      });
    });
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_still(context)) {
      if (_ticker.isActive) _ticker.stop();
    } else if (!_ticker.isActive) {
      _last = Duration.zero;
      _ticker.start();
    }
  }

  @override
  void dispose() {
    _ticker.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return SizedBox(width: widget.size, height: widget.size, child: CustomPaint(painter: _DosaPainter(_phase, _flips.isOdd)));
  }
}

class _DosaPainter extends CustomPainter {
  _DosaPainter(this.phase, this.flipped);
  final double phase;
  final bool flipped;

  @override
  void paint(Canvas canvas, Size size) {
    canvas.save();
    canvas.scale(size.width / 64);
    // tawa with a handle
    canvas.drawLine(const Offset(50, 46), const Offset(62, 40), Paint()
      ..color = C.cocoa
      ..strokeWidth = 5
      ..strokeCap = StrokeCap.round);
    canvas.drawOval(const Rect.fromLTWH(6, 38, 48, 16), Paint()..color = C.espresso);
    canvas.drawOval(const Rect.fromLTWH(10, 40, 40, 11), Paint()..color = const Color(0xFF5A3E2B));
    // 0..0.6 sizzles on the tawa, 0.6..1 jumps and turns over
    final u = phase < 0.6 ? 0.0 : (phase - 0.6) / 0.4;
    final lift = math.sin(math.pi * u) * 26;
    final turn = math.cos(math.pi * u); // 1 → -1
    final showBack = (turn < 0) != flipped;
    canvas.save();
    canvas.translate(30, 44 - lift);
    canvas.rotate(math.sin(math.pi * u) * 0.25);
    canvas.scale(1, turn.abs().clamp(0.08, 1.0));
    final dosa = const Rect.fromLTWH(-17, -6, 34, 11);
    canvas.drawOval(dosa, Paint()..color = showBack ? const Color(0xFFE2A94A) : C.honey);
    canvas.drawOval(dosa, Paint()
      ..color = C.espresso
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1.8);
    final spot = Paint()..color = C.a(C.caramel, 0.55);
    for (final o in const [Offset(-8, -1), Offset(3, 1), Offset(9, -2), Offset(-2, -3)]) {
      canvas.drawCircle(o, 1.3, spot);
    }
    canvas.restore();
    // sizzle bubbles while it sits on the tawa
    if (phase < 0.6) {
      final b = Paint()..color = C.a(Colors.white, 0.6 * math.sin(phase / 0.6 * math.pi));
      canvas.drawCircle(Offset(16, 36 - phase * 10), 1.4, b);
      canvas.drawCircle(Offset(44, 35 - phase * 12), 1.2, b);
    }
    canvas.restore();
  }

  @override
  bool shouldRepaint(_DosaPainter old) => old.phase != phase || old.flipped != flipped;
}

// ---------------------------------------------------------------------------------------------------------
// Food confetti: honey bits, little idlis and chillies
// ---------------------------------------------------------------------------------------------------------

class FoodConfettiPainter extends CustomPainter {
  FoodConfettiPainter(this.t, {this.count = 22, this.reach = 1});
  final double t; // 0..1
  final int count;
  final double reach;

  static final _rnd = List.generate(40, (i) {
    final r = math.Random(i * 13 + 5);
    return (a: r.nextDouble(), d: r.nextDouble(), s: r.nextDouble() * 2 - 1, k: i % 4);
  });

  @override
  void paint(Canvas canvas, Size size) {
    if (t <= 0 || t >= 1) return;
    final c = size.center(Offset.zero);
    final burst = Curves.easeOutCubic.transform((t / 0.7).clamp(0.0, 1.0));
    final fade = 1 - ((t - 0.6) / 0.4).clamp(0.0, 1.0);
    final stroke = Paint()
      ..color = C.a(C.espresso, fade)
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1.4;
    for (var i = 0; i < count; i++) {
      final p = _rnd[i % _rnd.length];
      final ang = (i / count) * 2 * math.pi + p.a * 0.5;
      final dist = (70 + p.d * 70) * reach;
      final pos = c + Offset(math.cos(ang), math.sin(ang)) * dist * burst + Offset(0, 50 * t * t * reach);
      canvas.save();
      canvas.translate(pos.dx, pos.dy);
      canvas.rotate(p.s * 6 * burst);
      switch (p.k) {
        case 0: // idli
          final r = Path()
            ..moveTo(-6, 3)
            ..quadraticBezierTo(0, -7, 6, 3)
            ..close();
          canvas.drawPath(r, Paint()..color = C.a(Colors.white, fade));
          canvas.drawPath(r, stroke);
        case 1: // chilli
          final ch = Path()
            ..moveTo(-6, -2)
            ..quadraticBezierTo(2, -3, 7, 4)
            ..quadraticBezierTo(0, 2, -6, 1)
            ..close();
          canvas.drawPath(ch, Paint()..color = C.a(C.caramel, fade));
          canvas.drawLine(const Offset(-6, -1), const Offset(-9, -3), Paint()
            ..color = C.a(C.honey, fade)
            ..strokeWidth = 2
            ..strokeCap = StrokeCap.round);
        case 2:
          canvas.drawRRect(RRect.fromRectAndRadius(const Rect.fromLTWH(-4, -2, 8, 4), const Radius.circular(2)), Paint()..color = C.a(C.honey, fade));
        default:
          canvas.drawRRect(RRect.fromRectAndRadius(const Rect.fromLTWH(-4, -2, 8, 4), const Radius.circular(2)), Paint()..color = C.a(C.cocoa, fade));
      }
      canvas.restore();
    }
  }

  @override
  bool shouldRepaint(FoodConfettiPainter old) => old.t != t;
}

/// Plays one burst of food confetti over its area, then stays empty.
class FoodConfettiBurst extends StatefulWidget {
  const FoodConfettiBurst({super.key, this.delay = Duration.zero, this.count = 22, this.reach = 1});
  final Duration delay;
  final int count;
  final double reach;
  @override
  State<FoodConfettiBurst> createState() => _FoodConfettiBurstState();
}

class _FoodConfettiBurstState extends State<FoodConfettiBurst> with SingleTickerProviderStateMixin {
  late final _c = AnimationController(vsync: this, duration: const Duration(milliseconds: 1500));
  Timer? _wait;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_still(context) || _c.isAnimating || _c.value > 0 || _wait != null) return;
    _wait = Timer(widget.delay, () {
      if (mounted) _c.forward();
    });
  }

  @override
  void dispose() {
    _wait?.cancel();
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => IgnorePointer(
        child: AnimatedBuilder(
          animation: _c,
          builder: (_, __) => CustomPaint(size: Size.infinite, painter: FoodConfettiPainter(_c.value, count: widget.count, reach: widget.reach)),
        ),
      );
}

// ---------------------------------------------------------------------------------------------------------
// Idli giving a thumbs up (order placed)
// ---------------------------------------------------------------------------------------------------------

class IdliThumbsPainter extends CustomPainter {
  IdliThumbsPainter(this.wiggle);
  final double wiggle; // thumb wiggle, -1..1
  @override
  void paint(Canvas canvas, Size size) {
    canvas.save();
    canvas.scale(size.width / 60);
    final ink = Paint()
      ..color = C.espresso
      ..style = PaintingStyle.stroke
      ..strokeWidth = 2.4
      ..strokeCap = StrokeCap.round
      ..strokeJoin = StrokeJoin.round;
    // arm and thumb (behind the body)
    canvas.save();
    canvas.translate(46, 34);
    canvas.rotate(-0.3 + 0.15 * wiggle);
    canvas.drawLine(const Offset(-6, 6), const Offset(4, -4), ink);
    final fist = RRect.fromRectAndRadius(const Rect.fromLTWH(0, -12, 10, 9), const Radius.circular(3));
    canvas.drawRRect(fist, Paint()..color = Colors.white);
    canvas.drawRRect(fist, ink);
    final thumb = RRect.fromRectAndRadius(const Rect.fromLTWH(1, -20, 4.6, 10), const Radius.circular(2.3));
    canvas.drawRRect(thumb, Paint()..color = Colors.white);
    canvas.drawRRect(thumb, ink);
    canvas.restore();
    // idli body
    final body = Path()
      ..moveTo(8, 50)
      ..quadraticBezierTo(8, 16, 30, 16)
      ..quadraticBezierTo(52, 16, 52, 50)
      ..close();
    canvas.drawPath(body, Paint()..color = Colors.white);
    canvas.drawPath(body, ink);
    // happy face
    canvas.drawArc(const Rect.fromLTWH(19, 30, 7, 6), math.pi, math.pi, false, ink..strokeWidth = 2.2);
    canvas.drawArc(const Rect.fromLTWH(34, 30, 7, 6), math.pi, math.pi, false, ink);
    canvas.drawArc(const Rect.fromLTWH(25, 36, 10, 7), 0.2, math.pi - 0.4, false, ink);
    final cheek = Paint()..color = C.a(C.honeySoft, 0.9);
    canvas.drawCircle(const Offset(17, 40), 3, cheek);
    canvas.drawCircle(const Offset(43, 40), 3, cheek);
    canvas.restore();
  }

  @override
  bool shouldRepaint(IdliThumbsPainter old) => old.wiggle != wiggle;
}

// ---------------------------------------------------------------------------------------------------------
// Time-of-day greeting (below the three top cards on Home)
// ---------------------------------------------------------------------------------------------------------

class GreetingHeader extends StatefulWidget {
  const GreetingHeader({super.key, required this.name});
  final String name;
  @override
  State<GreetingHeader> createState() => _GreetingHeaderState();
}

class _GreetingHeaderState extends State<GreetingHeader> with TickerProviderStateMixin, _Looping<GreetingHeader> {
  Timer? _clock;

  @override
  Duration get loopDuration => const Duration(milliseconds: 3000);

  @override
  void initState() {
    super.initState();
    // Moves to the next greeting on its own when the time slot changes.
    _clock = Timer.periodic(const Duration(minutes: 1), (_) {
      if (mounted) setState(() {});
    });
  }

  @override
  void dispose() {
    _clock?.cancel();
    super.dispose();
  }

  static int slotFor(int hour) => hour >= 5 && hour < 11
      ? 0
      : hour >= 11 && hour < 16
          ? 1
          : hour >= 16 && hour < 20
              ? 2
              : 3;

  @override
  Widget build(BuildContext context) {
    final first = widget.name.trim().split(RegExp(r'\s+')).first;
    final hasName = first.isNotEmpty;
    final slot = slotFor(DateTime.now().hour);
    final (lead, tail, line) = switch (slot) {
      0 => ('Good morning', '', 'Breakfast is ready'),
      1 => ('Good afternoon', '', 'Lunch time!'),
      2 => ('Good evening', '', 'Snack break?'),
      _ => ('Hungry late', '?', 'Late-night bites are still on'),
    };
    return Row(children: [
      Container(
        width: 42,
        height: 42,
        decoration: BoxDecoration(color: C.amber100, borderRadius: BorderRadius.circular(14)),
        alignment: Alignment.center,
        child: AnimatedBuilder(animation: loop, builder: (_, __) => CustomPaint(size: const Size(24, 24), painter: _GreetIconPainter(slot, still ? 0.3 : loop.value))),
      ),
      const SizedBox(width: 12),
      Expanded(
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text.rich(
            TextSpan(style: ts(19, w: w7, color: C.espresso, font: F.display), children: [
              TextSpan(text: hasName ? '$lead, ' : lead),
              if (hasName) TextSpan(text: first, style: ts(19, w: w7, color: C.caramel, font: F.display)),
              TextSpan(text: tail),
            ]),
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
          ),
          const SizedBox(height: 1),
          txt(line, 12.5, color: C.slate600),
        ]),
      ),
    ]);
  }
}

class _GreetIconPainter extends CustomPainter {
  _GreetIconPainter(this.slot, this.t);
  final int slot;
  final double t;

  @override
  void paint(Canvas canvas, Size size) {
    canvas.save();
    canvas.scale(size.width / 24);
    final ink = Paint()
      ..color = C.espresso
      ..style = PaintingStyle.stroke
      ..strokeWidth = 2
      ..strokeCap = StrokeCap.round
      ..strokeJoin = StrokeJoin.round;
    void steam(double x, double phase) {
      final p = (t + phase) % 1;
      final o = kf(p, [[0, 0], [.3, 1], [.8, .4], [1, 0]]);
      final y = 7 - 3 * p;
      final path = Path()
        ..moveTo(x, y)
        ..quadraticBezierTo(x - 1.2, y - 1.6, x, y - 3.2);
      canvas.drawPath(path, Paint()
        ..color = C.a(C.espresso, o)
        ..style = PaintingStyle.stroke
        ..strokeWidth = 1.8
        ..strokeCap = StrokeCap.round);
    }

    switch (slot) {
      case 0: // sun: rays turn slowly
        canvas.drawCircle(const Offset(12, 12), 4, ink);
        canvas.save();
        canvas.translate(12, 12);
        canvas.rotate(t * math.pi / 2);
        for (var i = 0; i < 8; i++) {
          final a = i * math.pi / 4;
          canvas.drawLine(Offset(math.cos(a) * 7, math.sin(a) * 7), Offset(math.cos(a) * 9.5, math.sin(a) * 9.5), ink);
        }
        canvas.restore();
      case 1: // bowl with steam
        final bowl = Path()
          ..moveTo(3, 12)
          ..lineTo(21, 12)
          ..arcToPoint(const Offset(3, 12), radius: const Radius.circular(9))
          ..close();
        canvas.drawPath(bowl, ink);
        steam(8, 0);
        steam(12, 0.33);
        steam(16, 0.66);
      case 2: // chai cup with steam
        final cup = Path()
          ..moveTo(4, 10)
          ..lineTo(17, 10)
          ..lineTo(17, 15)
          ..arcToPoint(const Offset(12, 20), radius: const Radius.circular(5), clockwise: true)
          ..lineTo(9, 20)
          ..arcToPoint(const Offset(4, 15), radius: const Radius.circular(5), clockwise: true)
          ..close();
        canvas.drawPath(cup, ink);
        canvas.drawArc(const Rect.fromLTWH(15, 12, 5, 5), -math.pi / 2, math.pi, false, ink);
        steam(9, 0);
        steam(13, 0.5);
      default: // moon rocks, a star twinkles
        canvas.save();
        canvas.translate(11, 13);
        canvas.rotate(0.14 * math.sin(2 * math.pi * t));
        canvas.translate(-11, -13);
        final moon = Path()
          ..moveTo(19, 15.5)
          ..arcToPoint(const Offset(8.5, 5), radius: const Radius.circular(8), largeArc: true, clockwise: true)
          ..arcToPoint(const Offset(19, 15.5), radius: const Radius.circular(6.5), clockwise: false);
        canvas.drawPath(moon, ink);
        canvas.restore();
        final w = wave(t);
        final star = Paint()..color = C.a(C.caramel, 0.35 + 0.65 * w);
        canvas.drawCircle(const Offset(19.5, 5), 1 + 0.8 * w, star);
    }
    canvas.restore();
  }

  @override
  bool shouldRepaint(_GreetIconPainter old) => old.t != t || old.slot != slot;
}
