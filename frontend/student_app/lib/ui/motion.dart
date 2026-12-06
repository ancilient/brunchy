// Small motion helpers: add-to-cart flight, count pop, entrance animation for popups,
// the "order placed" tick, and the order-status progress bar. Every motion here is short (under ~0.5 s each)
// and never blocks a tap or changes what the screens do.
import 'dart:math' as math;

import 'package:flutter/material.dart';

import 'theme.dart';

/// Put on the Cart tab icon in the bottom dock; flying items land there.
final GlobalKey cartTargetKey = GlobalKey(debugLabel: 'cartTarget');

/// Ticks each time a flying item lands on the cart, so the cart icon can give a little bounce.
final ValueNotifier<int> cartLanded = ValueNotifier<int>(0);

/// Flies a small copy of [art] from [from] (the tapped Add button) to the Cart tab in the dock.
void flyToCart(BuildContext from, Widget art) {
  final overlay = Overlay.maybeOf(from, rootOverlay: true);
  final startBox = from.findRenderObject() as RenderBox?;
  final endBox = cartTargetKey.currentContext?.findRenderObject() as RenderBox?;
  if (overlay == null || startBox == null || !startBox.attached) return;
  final overlayBox = overlay.context.findRenderObject() as RenderBox?;
  if (overlayBox == null) return;
  if (endBox == null || !endBox.attached) {
    cartLanded.value++;
    return;
  }
  final start = overlayBox.globalToLocal(startBox.localToGlobal(startBox.size.center(Offset.zero)));
  final end = overlayBox.globalToLocal(endBox.localToGlobal(endBox.size.center(Offset.zero)));
  late OverlayEntry entry;
  entry = OverlayEntry(
    builder: (_) => _Flyer(
      start: start,
      end: end,
      art: art,
      onDone: () {
        entry.remove();
        cartLanded.value++;
      },
    ),
  );
  overlay.insert(entry);
}

class _Flyer extends StatefulWidget {
  const _Flyer({required this.start, required this.end, required this.art, required this.onDone});
  final Offset start;
  final Offset end;
  final Widget art;
  final VoidCallback onDone;
  @override
  State<_Flyer> createState() => _FlyerState();
}

class _FlyerState extends State<_Flyer> with SingleTickerProviderStateMixin {
  late final _c = AnimationController(vsync: this, duration: const Duration(milliseconds: 480))
    ..forward().whenComplete(widget.onDone);

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    const size = 34.0;
    return IgnorePointer(
      child: AnimatedBuilder(
        animation: _c,
        builder: (_, child) {
          final t = Curves.easeInOutCubic.transform(_c.value);
          // A gentle arc: rises a little above the straight line between the two points.
          final mid = Offset((widget.start.dx + widget.end.dx) / 2, math.min(widget.start.dy, widget.end.dy) - 70);
          final a = Offset.lerp(widget.start, mid, t)!;
          final b = Offset.lerp(mid, widget.end, t)!;
          final p = Offset.lerp(a, b, t)!;
          final scale = 1.0 - 0.55 * t;
          final opacity = _c.value < 0.85 ? 1.0 : (1 - (_c.value - 0.85) / 0.15).clamp(0.0, 1.0);
          return Stack(children: [
            Positioned(
              left: p.dx - size / 2,
              top: p.dy - size / 2,
              child: Opacity(opacity: opacity, child: Transform.scale(scale: scale, child: child)),
            ),
          ]);
        },
        child: Container(
          width: size,
          height: size,
          clipBehavior: Clip.antiAlias,
          alignment: Alignment.center,
          decoration: BoxDecoration(
            color: Colors.white,
            shape: BoxShape.circle,
            boxShadow: [BoxShadow(color: C.a(Colors.black, 0.18), blurRadius: 10, offset: const Offset(0, 4))],
          ),
          child: widget.art,
        ),
      ),
    );
  }
}

/// Gives its child a quick "pop" (grow then settle) whenever [value] changes, and also when [trigger] ticks.
class PopOnChange extends StatefulWidget {
  const PopOnChange({super.key, required this.value, required this.child, this.trigger, this.amount = 0.3, this.popOnMount = false});
  final Object? value;
  final Widget child;
  final Listenable? trigger;
  final double amount;
  final bool popOnMount;
  @override
  State<PopOnChange> createState() => _PopOnChangeState();
}

class _PopOnChangeState extends State<PopOnChange> with SingleTickerProviderStateMixin {
  late final _c = AnimationController(vsync: this, duration: const Duration(milliseconds: 320), value: 1);

  void _pop() {
    if (mounted) _c.forward(from: 0);
  }

  @override
  void initState() {
    super.initState();
    widget.trigger?.addListener(_pop);
    if (widget.popOnMount) _c.forward(from: 0);
  }

  @override
  void didUpdateWidget(PopOnChange old) {
    super.didUpdateWidget(old);
    if (old.trigger != widget.trigger) {
      old.trigger?.removeListener(_pop);
      widget.trigger?.addListener(_pop);
    }
    if (old.value != widget.value) _pop();
  }

  @override
  void dispose() {
    widget.trigger?.removeListener(_pop);
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AnimatedBuilder(
      animation: _c,
      builder: (_, child) => Transform.scale(scale: 1 + widget.amount * math.sin(math.pi * _c.value), child: child),
      child: widget.child,
    );
  }
}

/// Plays once when it first appears: fades in and slides up a little (sheets), or fades in and grows
/// slightly (centred dialogs).
class EntranceMotion extends StatefulWidget {
  const EntranceMotion({super.key, required this.child, this.fromBottom = true});
  final Widget child;
  final bool fromBottom;
  @override
  State<EntranceMotion> createState() => _EntranceMotionState();
}

class _EntranceMotionState extends State<EntranceMotion> with SingleTickerProviderStateMixin {
  late final _c = AnimationController(vsync: this, duration: const Duration(milliseconds: 320))..forward();

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final curve = CurvedAnimation(parent: _c, curve: Curves.easeOutCubic);
    final child = widget.fromBottom
        ? SlideTransition(position: Tween(begin: const Offset(0, 0.35), end: Offset.zero).animate(curve), child: widget.child)
        : ScaleTransition(scale: Tween(begin: 0.94, end: 1.0).animate(curve), child: widget.child);
    return FadeTransition(opacity: curve, child: child);
  }
}

/// A short celebration after payment: a tick draws itself in a circle, a few confetti pieces burst out,
/// then everything fades away by itself. Taps go straight through to the page underneath.
class OrderPlacedBurst extends StatefulWidget {
  const OrderPlacedBurst({super.key, required this.onDone});
  final VoidCallback onDone;
  @override
  State<OrderPlacedBurst> createState() => _OrderPlacedBurstState();
}

class _OrderPlacedBurstState extends State<OrderPlacedBurst> with SingleTickerProviderStateMixin {
  // 0.00-0.30 circle pops in, 0.15-0.50 tick draws, 0.20-0.75 confetti, 0.80-1.00 fade out.
  late final _c = AnimationController(vsync: this, duration: const Duration(milliseconds: 1300))
    ..forward().whenComplete(() {
      if (mounted) widget.onDone();
    });

  static final _pieces = List.generate(14, (i) {
    final r = math.Random(i * 7 + 3);
    return (angle: (i / 14) * 2 * math.pi + r.nextDouble() * 0.4, dist: 70.0 + r.nextDouble() * 50, spin: r.nextDouble() * 6 - 3, color: i);
  });

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  double _seg(double a, double b) => ((_c.value - a) / (b - a)).clamp(0.0, 1.0);

  @override
  Widget build(BuildContext context) {
    const colors = [C.brand, C.amber300, C.emerald500, C.brandLight, C.amber500];
    return IgnorePointer(
      child: AnimatedBuilder(
        animation: _c,
        builder: (_, __) {
          final pop = Curves.easeOutBack.transform(_seg(0.0, 0.3));
          final tick = Curves.easeOutCubic.transform(_seg(0.15, 0.5));
          final burst = Curves.easeOutCubic.transform(_seg(0.2, 0.75));
          final fade = 1 - _seg(0.8, 1.0);
          return Opacity(
            opacity: fade,
            child: Container(
              color: C.a(Colors.white, 0.55 * fade),
              alignment: Alignment.center,
              child: SizedBox(
                width: 260,
                height: 260,
                child: Stack(alignment: Alignment.center, children: [
                  for (final p in _pieces)
                    Transform.translate(
                      offset: Offset(math.cos(p.angle), math.sin(p.angle)) * p.dist * burst + Offset(0, 30 * burst * burst),
                      child: Transform.rotate(
                        angle: p.spin * burst,
                        child: Opacity(
                          opacity: (1 - _seg(0.55, 0.8)) * (burst > 0 ? 1 : 0),
                          child: Container(width: 8, height: 4, decoration: BoxDecoration(color: colors[p.color % colors.length], borderRadius: BorderRadius.circular(2))),
                        ),
                      ),
                    ),
                  Transform.scale(
                    scale: pop,
                    child: Container(
                      width: 92,
                      height: 92,
                      decoration: BoxDecoration(
                        gradient: C.brandGradient,
                        shape: BoxShape.circle,
                        boxShadow: [BoxShadow(color: C.a(C.brand, 0.35), blurRadius: 24, offset: const Offset(0, 10))],
                      ),
                      child: CustomPaint(painter: _TickPainter(tick)),
                    ),
                  ),
                  Positioned(
                    bottom: 18,
                    child: Opacity(opacity: _seg(0.3, 0.5), child: txt('Order placed!', 16, w: w8, font: F.display, color: C.slate900)),
                  ),
                ]),
              ),
            ),
          );
        },
      ),
    );
  }
}

class _TickPainter extends CustomPainter {
  _TickPainter(this.t);
  final double t;
  @override
  void paint(Canvas canvas, Size size) {
    if (t <= 0) return;
    final path = Path()
      ..moveTo(size.width * 0.29, size.height * 0.52)
      ..lineTo(size.width * 0.44, size.height * 0.66)
      ..lineTo(size.width * 0.72, size.height * 0.37);
    final metric = path.computeMetrics().first;
    canvas.drawPath(
      metric.extractPath(0, metric.length * t),
      Paint()
        ..color = Colors.white
        ..style = PaintingStyle.stroke
        ..strokeWidth = 7
        ..strokeCap = StrokeCap.round
        ..strokeJoin = StrokeJoin.round,
    );
  }

  @override
  bool shouldRepaint(_TickPainter old) => old.t != t;
}

/// Three-step order progress (Sent, Cooking, Ready). The bar slides smoothly to the new step whenever the
/// status changes.
class OrderStatusProgress extends StatelessWidget {
  const OrderStatusProgress({super.key, required this.step});

  /// 0 = sent (waiting for the stall), 1 = accepted / cooking, 2 = ready to collect.
  final int step;

  @override
  Widget build(BuildContext context) {
    const labels = ['Sent', 'Cooking', 'Ready'];
    final target = step <= 0 ? 0.08 : step == 1 ? 0.5 : 1.0;
    return TweenAnimationBuilder<double>(
      tween: Tween(end: target),
      duration: const Duration(milliseconds: 500),
      curve: Curves.easeOutCubic,
      builder: (_, v, __) => Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        SizedBox(
          height: 6,
          child: Stack(children: [
            Positioned.fill(child: DecoratedBox(decoration: BoxDecoration(color: C.a(C.slate200, 0.8), borderRadius: BorderRadius.circular(99)))),
            Positioned.fill(
              child: FractionallySizedBox(
                alignment: Alignment.centerLeft,
                widthFactor: v,
                child: DecoratedBox(decoration: BoxDecoration(gradient: C.brandGradient, borderRadius: BorderRadius.circular(99))),
              ),
            ),
          ]),
        ),
        const SizedBox(height: 4),
        Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
          for (var i = 0; i < 3; i++) txt(labels[i], 9.5, w: i <= step ? w7 : w5, color: i <= step ? C.slate800 : C.slate400),
        ]),
      ]),
    );
  }
}
