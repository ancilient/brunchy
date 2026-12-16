// Seasonal (festival) decorations: the Christmas look. Everything here is decoration only, so the screens keep
// their layout, buttons and flows. It shows only while the server's festival switch is live (GET /app-config
// `festivalTheme`, which the backend sends only between its start and end dates), so it turns off by itself
// after the end date with no app release.
//
// Colours: the app UI stays honey, brown and white. The decorations (Santa, tree, lights, hat) use the classic
// Christmas red, green, gold and white. Never orange. Snow and stars stand still when reduced motion is on.
import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter_svg/flutter_svg.dart';

import '../state/app_scope.dart';
import 'theme.dart';

/// Classic Christmas colours for the decorations only (not for app UI).
class XC {
  static const red = Color(0xFFC8102E);
  static const green = Color(0xFF1F7A3F);
  static const greenDark = Color(0xFF16612F);
  static const gold = C.honey;
  static const skin = Color(0xFFF3DCC4);
}

/// The Christmas look shows when the server's festival theme is named Christmas, and only from 1 to 30 Dec on the
/// phone's calendar (a safety net in case the server switch is left on). Works the same every year.
bool christmasThemeLive(String? themeName, DateTime now) =>
    (themeName ?? '').toLowerCase().contains('christmas') && now.month == 12 && now.day <= 30;

/// True while the Christmas theme is live. Safe to call anywhere under AppScope.
bool isChristmas(BuildContext context) => AppScope.of(context).christmasTheme;

// ---------------------------------------------------------------------------------------------------------
// Copy: no "Merry Christmas" before the day
// ---------------------------------------------------------------------------------------------------------

class FestiveCopy {
  FestiveCopy(DateTime now) : _now = now;
  final DateTime _now;

  /// Days left until 25 Dec this year, 0 on the day, negative after it (and in January).
  int get daysToChristmas {
    if (_now.month != 12) return -1;
    return 25 - _now.day;
  }

  bool get before => daysToChristmas > 0;
  bool get isDay => daysToChristmas == 0;

  String get tagline => before ? "Season's treats • Skip the queue" : isDay ? 'Merry Christmas • Skip the queue' : 'Happy holidays • Skip the queue';

  String get countdown {
    final d = daysToChristmas;
    if (d > 1) return '$d DAYS TO CHRISTMAS';
    if (d == 1) return 'CHRISTMAS EVE';
    if (d == 0) return "IT'S CHRISTMAS";
    return 'HAPPY HOLIDAYS';
  }

  String get bannerTitle => before ? "Season's treats\nare here" : isDay ? 'Merry Christmas\nfrom Brunchy' : 'Happy holidays\nfrom Brunchy';
  String get bannerLine => before ? 'Warm chai and fresh snacks, no queue.' : 'Warm chai and fresh snacks, no queue. Enjoy!';

  /// Short line for the profile card.
  String get profileTitle {
    final d = daysToChristmas;
    if (d > 1) return '$d days to Christmas';
    if (d == 1) return "It's Christmas Eve";
    if (d == 0) return 'Merry Christmas!';
    return 'Happy holidays!';
  }

  String get profileLine => before ? "Season's treats are on the menu" : 'Thanks for eating with Brunchy';
}

// ---------------------------------------------------------------------------------------------------------
// Pictures (SVG, drawn in code so no new assets are needed)
// ---------------------------------------------------------------------------------------------------------

String _hex(Color c) => '#${(c.toARGB32() & 0xFFFFFF).toRadixString(16).padLeft(6, '0')}';
final _red = _hex(XC.red), _green = _hex(XC.green), _greenDark = _hex(XC.greenDark), _gold = _hex(XC.gold), _skin = _hex(XC.skin);
const _cocoa = '#6B4A35', _esp = '#3B2A20', _tan = '#EADBC8';

String _starPts(double cx, double cy, double s) {
  const p = [0.0, -10.0, 2.9, -3.1, 9.5, -3.1, 4.3, 1.2, 6.2, 8.1, 0.0, 4.0, -6.2, 8.1, -4.3, 1.2, -9.5, -3.1, -2.9, -3.1];
  final b = StringBuffer();
  for (var i = 0; i < p.length; i += 2) {
    b.write('${(cx + p[i] * s).toStringAsFixed(1)},${(cy + p[i + 1] * s).toStringAsFixed(1)} ');
  }
  return b.toString();
}

final _santaSvg = '''<svg viewBox="0 0 70 92" xmlns="http://www.w3.org/2000/svg">
<path d="M14 92 Q12 60 35 56 Q58 60 56 92Z" fill="$_red"/><rect x="31" y="58" width="8" height="34" fill="#fff"/>
<rect x="14" y="76" width="42" height="7" fill="$_esp"/><rect x="30" y="75" width="10" height="9" rx="2" fill="none" stroke="$_gold" stroke-width="2.5"/>
<path d="M12 64 Q4 52 8 42" stroke="$_red" stroke-width="9" stroke-linecap="round" fill="none"/><circle cx="8" cy="40" r="5.5" fill="#fff"/>
<circle cx="35" cy="34" r="14" fill="$_skin"/><path d="M19 36 Q18 62 35 64 Q52 62 51 36 Q46 46 35 46 Q24 46 19 36Z" fill="#fff"/>
<path d="M28 44 Q35 40 42 44 Q35 47 28 44Z" fill="#fff" stroke="$_tan" stroke-width=".8"/><circle cx="35" cy="39" r="2.6" fill="#E9C3A6"/>
<circle cx="30" cy="33" r="1.6" fill="$_esp"/><circle cx="40" cy="33" r="1.6" fill="$_esp"/>
<path d="M20 26 Q24 6 44 8 Q58 12 60 26" fill="$_red"/><rect x="18" y="22" width="34" height="8" rx="4" fill="#fff"/><circle cx="60" cy="27" r="5" fill="#fff"/>
</svg>''';

final _treeSvg = '''<svg viewBox="0 0 80 92" xmlns="http://www.w3.org/2000/svg">
<polygon points="40,14 66,50 14,50" fill="$_green"/><polygon points="40,30 72,72 8,72" fill="$_greenDark"/>
<rect x="34" y="72" width="12" height="14" rx="2" fill="$_cocoa"/><polygon points="${_starPts(40, 12, 1.2)}" fill="$_gold"/>
<circle cx="30" cy="44" r="3" fill="$_gold"/><circle cx="50" cy="40" r="3" fill="$_red"/><circle cx="24" cy="64" r="3" fill="#fff"/>
<circle cx="46" cy="60" r="3" fill="$_gold"/><circle cx="58" cy="66" r="3" fill="$_red"/>
</svg>''';

final _hatSvg = '''<svg viewBox="0 0 40 26" xmlns="http://www.w3.org/2000/svg">
<path d="M6 20 Q14 2 30 4 Q36 6 37 14" fill="$_red"/><rect x="2" y="17" width="30" height="8" rx="4" fill="#fff"/><circle cx="37" cy="15" r="4.5" fill="#fff"/>
</svg>''';

String _starSvg(Color c) => '<svg viewBox="-11 -11 22 22" xmlns="http://www.w3.org/2000/svg"><polygon points="${_starPts(0, 0, 1)}" fill="${_hex(c)}"/></svg>';

const _capSvg = '''<svg viewBox="0 0 100 12" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">
<path d="M0 3 Q8 11 16 5 Q24 12 34 5 Q44 11 52 4 Q62 12 72 5 Q80 11 88 4 Q95 9 100 3 V0 H0Z" fill="#fff" stroke="#EADBC8" stroke-width=".6"/>
</svg>''';

/// Santa waving (classic red suit). [height] in logical pixels.
class Santa extends StatelessWidget {
  const Santa({super.key, this.height = 92});
  final double height;
  @override
  Widget build(BuildContext context) => SvgPicture.string(_santaSvg, height: height, width: height * 70 / 92);
}

/// A small Christmas tree with a gold star.
class XmasTree extends StatelessWidget {
  const XmasTree({super.key, this.height = 92});
  final double height;
  @override
  Widget build(BuildContext context) => SvgPicture.string(_treeSvg, height: height, width: height * 80 / 92);
}

class XmasStar extends StatelessWidget {
  const XmasStar({super.key, this.size = 20, this.color = C.honey});
  final double size;
  final Color color;
  @override
  Widget build(BuildContext context) => SvgPicture.string(_starSvg(color), width: size, height: size);
}

/// Puts a little Santa hat on the top-left of [child] (a logo, an avatar or the ready bell).
class SantaHat extends StatelessWidget {
  const SantaHat({super.key, required this.child, this.width = 30, this.left = 0, this.top = -12});
  final Widget child;
  final double width, left, top;
  @override
  Widget build(BuildContext context) => Stack(clipBehavior: Clip.none, children: [
        child,
        Positioned(left: left, top: top, child: IgnorePointer(child: SvgPicture.string(_hatSvg, width: width, height: width * 26 / 40))),
      ]);
}

/// A wavy line of snow along the top edge of a card. Place it in a Stack over the card.
class SnowCap extends StatelessWidget {
  const SnowCap({super.key, this.height = 12});
  final double height;
  @override
  Widget build(BuildContext context) => Positioned(
        left: 10,
        right: 10,
        top: -3,
        height: height,
        child: IgnorePointer(child: SvgPicture.string(_capSvg, fit: BoxFit.fill)),
      );
}

// ---------------------------------------------------------------------------------------------------------
// Falling snow and twinkling stars
// ---------------------------------------------------------------------------------------------------------

/// Gentle falling snow (and a few twinkling stars) that fills its parent. White on dark cards, tan on white pages.
/// Stands still when reduced motion is on. Never takes taps.
class Snowfall extends StatefulWidget {
  const Snowfall({super.key, this.count = 24, this.onDark = true, this.stars = 0, this.seed = 7, this.speed = 1});
  final int count;
  final bool onDark;
  final int stars;
  final int seed;
  final double speed;
  @override
  State<Snowfall> createState() => _SnowfallState();
}

class _SnowfallState extends State<Snowfall> with SingleTickerProviderStateMixin {
  late final _c = AnimationController(vsync: this, duration: Duration(milliseconds: (14000 / widget.speed).round()));
  late final List<_Flake> _flakes;

  @override
  void initState() {
    super.initState();
    final r = math.Random(widget.seed);
    _flakes = [
      for (var i = 0; i < widget.count; i++)
        _Flake(r.nextDouble(), r.nextDouble(), 0.8 + r.nextDouble() * 1.6, 0.4 + r.nextDouble() * 0.6, r.nextDouble() < 0.22, r.nextDouble(), 1 + r.nextInt(2)),
    ];
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final still = MediaQuery.maybeDisableAnimationsOf(context) ?? false;
    if (still) {
      _c.stop();
      _c.value = 0.3;
    } else if (!_c.isAnimating) {
      _c.repeat();
    }
  }

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => IgnorePointer(
        child: RepaintBoundary(
          child: CustomPaint(
            painter: _SnowPainter(_c, _flakes, widget.onDark, widget.stars, widget.seed),
            size: Size.infinite,
          ),
        ),
      );
}

class _Flake {
  _Flake(this.x, this.y, this.r, this.alpha, this.crystal, this.phase, this.laps);
  final double x, y, r, alpha, phase;
  final bool crystal;
  final int laps; // whole falls per loop, so the loop is seamless
}

class _SnowPainter extends CustomPainter {
  _SnowPainter(this.t, this.flakes, this.onDark, this.stars, this.seed) : super(repaint: t);
  final Animation<double> t;
  final List<_Flake> flakes;
  final bool onDark;
  final int stars, seed;

  @override
  void paint(Canvas canvas, Size size) {
    final v = t.value;
    final base = onDark ? Colors.white : C.tan;
    final dot = Paint();
    final line = Paint()
      ..strokeWidth = 1.3
      ..strokeCap = StrokeCap.round;
    for (final f in flakes) {
      final y = ((f.y + v * f.laps) % 1.0) * (size.height + 16) - 8;
      final x = f.x * size.width + 4 * math.sin(2 * math.pi * (v * 2 + f.phase));
      final c = base.withValues(alpha: f.alpha * (onDark ? 0.9 : 1));
      if (f.crystal) {
        line.color = c;
        final s = 3.2 + f.r;
        for (var k = 0; k < 3; k++) {
          final a = k * math.pi / 3 + v * math.pi;
          final d = Offset(math.cos(a) * s, math.sin(a) * s);
          canvas.drawLine(Offset(x, y) - d, Offset(x, y) + d, line);
        }
      } else {
        dot.color = c;
        canvas.drawCircle(Offset(x, y), f.r, dot);
      }
    }
    if (stars > 0) {
      final r = math.Random(seed * 31);
      final p = Paint();
      for (var i = 0; i < stars; i++) {
        final x = r.nextDouble() * size.width, y = r.nextDouble() * size.height;
        final s = 3.0 + r.nextDouble() * 3;
        final tw = 0.55 + 0.45 * math.sin(2 * math.pi * (v * 3 + r.nextDouble()));
        p.color = (i.isEven ? C.honey : C.honeyLight).withValues(alpha: tw);
        canvas.drawPath(_star(Offset(x, y), s), p);
      }
    }
  }

  Path _star(Offset c, double s) {
    final path = Path();
    for (var i = 0; i < 10; i++) {
      final a = -math.pi / 2 + i * math.pi / 5;
      final rr = i.isEven ? s : s * 0.42;
      final pt = c + Offset(math.cos(a) * rr, math.sin(a) * rr);
      i == 0 ? path.moveTo(pt.dx, pt.dy) : path.lineTo(pt.dx, pt.dy);
    }
    return path..close();
  }

  @override
  bool shouldRepaint(_SnowPainter old) => false;
}

/// A string of fairy lights (red, gold, green, white) hanging along the top of its parent.
class StringLights extends StatelessWidget {
  const StringLights({super.key, this.height = 30, this.bulbs = 11});
  final double height;
  final int bulbs;
  @override
  Widget build(BuildContext context) => IgnorePointer(child: SizedBox(height: height, width: double.infinity, child: CustomPaint(painter: _LightsPainter(bulbs))));
}

class _LightsPainter extends CustomPainter {
  _LightsPainter(this.bulbs);
  final int bulbs;
  static const _colors = [XC.red, XC.gold, XC.green, Colors.white];

  @override
  void paint(Canvas canvas, Size size) {
    final w = size.width;
    double sag(double x) => 2 + 8 * math.sin(x / w * math.pi * 2).abs();
    final wire = Path()..moveTo(0, sag(0));
    for (var x = 0.0; x <= w; x += 4) {
      wire.lineTo(x, sag(x));
    }
    canvas.drawPath(wire, Paint()
      ..color = C.caramel
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1.4);
    for (var i = 1; i <= bulbs; i++) {
      final x = i * w / (bulbs + 1);
      final c = Offset(x, sag(x) + 7);
      final col = _colors[i % _colors.length];
      canvas.drawCircle(c, 9, Paint()..color = col.withValues(alpha: 0.18));
      canvas.drawOval(Rect.fromCenter(center: c, width: 8, height: 12), Paint()..color = col);
    }
  }

  @override
  bool shouldRepaint(_LightsPainter old) => old.bulbs != bulbs;
}

// ---------------------------------------------------------------------------------------------------------
// Composite pieces used by the screens
// ---------------------------------------------------------------------------------------------------------

/// Snow behind the content of a dark (espresso) card. Put it first in the card's Stack.
class DarkCardSnow extends StatelessWidget {
  const DarkCardSnow({super.key, this.count = 12, this.seed = 13});
  final int count, seed;
  @override
  Widget build(BuildContext context) => Positioned.fill(child: Snowfall(count: count, seed: seed, speed: 0.7));
}

/// The Home banner: countdown pill, lead-up copy, string lights, tree and Santa.
class FestiveBanner extends StatelessWidget {
  const FestiveBanner({super.key});
  @override
  Widget build(BuildContext context) {
    final copy = FestiveCopy(DateTime.now());
    // Narrow phones: smaller Santa and tree so the copy keeps its room; the card grows if the text wraps.
    final narrow = MediaQuery.sizeOf(context).width < 360;
    final art = narrow ? 0.78 : 1.0;
    return Container(
      constraints: const BoxConstraints(minHeight: 150),
      clipBehavior: Clip.antiAlias,
      decoration: BoxDecoration(color: C.espresso, borderRadius: BorderRadius.circular(24), boxShadow: C.softShadow(0.12)),
      child: Stack(children: [
        const Positioned(right: 0, top: 0, bottom: 0, width: 150, child: Snowfall(count: 10, seed: 11, speed: 0.7)),
        const Positioned(left: 0, right: 0, top: 0, child: StringLights()),
        Positioned(right: 6, bottom: 4, child: Row(crossAxisAlignment: CrossAxisAlignment.end, children: [XmasTree(height: 66 * art), Santa(height: 96 * art)])),
        Padding(
          padding: EdgeInsets.fromLTRB(18, 34, 150 * art, 14),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            pill(copy.countdown, bg: C.honey, fg: C.espresso, size: 9.5, radius: 99, pad: const EdgeInsets.symmetric(horizontal: 9, vertical: 2), spacing: 0.5),
            const SizedBox(height: 6),
            txt(copy.bannerTitle, 18, w: w7, color: Colors.white, font: F.display, height: 1.2, maxLines: 3),
            const SizedBox(height: 3),
            txt(copy.bannerLine, 11, color: C.honeyLight, maxLines: 3, height: 1.35),
          ]),
        ),
      ]),
    );
  }
}

/// The Profile countdown card: star, countdown and a little Santa.
class FestiveProfileCard extends StatelessWidget {
  const FestiveProfileCard({super.key});
  @override
  Widget build(BuildContext context) {
    final copy = FestiveCopy(DateTime.now());
    return Container(
      constraints: const BoxConstraints(minHeight: 66),
      clipBehavior: Clip.antiAlias,
      decoration: BoxDecoration(color: C.espresso, borderRadius: BorderRadius.circular(22)),
      child: Stack(children: [
        const DarkCardSnow(count: 10, seed: 31),
        Padding(
          padding: const EdgeInsets.only(left: 16),
          child: Row(children: [
            const XmasStar(size: 24),
            const SizedBox(width: 12),
            Expanded(
              child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
                txt(copy.profileTitle, 13, w: w7, color: Colors.white),
                txt(copy.profileLine, 11, color: C.honeyLight, maxLines: 2),
              ]),
            ),
            const Padding(padding: EdgeInsets.only(right: 8, top: 6), child: Santa(height: 58)),
          ]),
        ),
      ]),
    );
  }
}

extension FestiveWidgetX on Widget {
  /// Adds a snow cap along the top edge when [on] (the Christmas theme is live).
  Widget withSnowCap(bool on) => on ? Stack(clipBehavior: Clip.none, fit: StackFit.passthrough, children: [this, const SnowCap()]) : this;
}

extension FestiveFriendsX on Widget {
  /// The welcome tick with a gold star beside it and Santa waving to its right.
  Widget withChristmasFriends(bool on) => on
      ? Stack(clipBehavior: Clip.none, alignment: Alignment.center, children: [
          this,
          const Positioned(right: -22, top: -6, child: XmasStar(size: 22)),
          const Positioned(left: -20, bottom: 8, child: XmasStar(size: 13, color: C.honeyLight)),
          const Positioned(right: -128, top: -8, child: IgnorePointer(child: Santa(height: 82))),
        ])
      : this;
}

extension SantaHatX on Widget {
  /// Puts a Santa hat on this widget's top-left corner when [on].
  Widget withSantaHat(bool on, {double width = 30, double left = 4, double top = -13}) =>
      on ? SantaHat(width: width, left: left, top: top, child: this) : this;
}
