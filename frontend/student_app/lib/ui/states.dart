// Friendly empty states, the offline / closed banners, and skeleton loaders (soft shimmering placeholders shown
// while real content loads, instead of a spinner).
import 'package:flutter/material.dart';

import 'icons.dart';
import 'theme.dart';

// ======================= Skeletons =======================

/// Shares one shimmer sweep between every skeleton block below it, so they glow in step.
class SkeletonScope extends StatefulWidget {
  const SkeletonScope({super.key, required this.child});
  final Widget child;
  @override
  State<SkeletonScope> createState() => _SkeletonScopeState();
}

class _SkeletonScopeState extends State<SkeletonScope> with SingleTickerProviderStateMixin {
  late final _c = AnimationController(vsync: this, duration: const Duration(milliseconds: 1300))..repeat();

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => _ShimmerValue(animation: _c, child: widget.child);
}

class _ShimmerValue extends InheritedNotifier<Animation<double>> {
  const _ShimmerValue({required Animation<double> animation, required super.child}) : super(notifier: animation);
  static Animation<double>? of(BuildContext context) => context.dependOnInheritedWidgetOfExactType<_ShimmerValue>()?.notifier;
}

/// One grey rounded block with a soft light sweeping across it.
class SkeletonBox extends StatelessWidget {
  const SkeletonBox({super.key, this.width, this.height = 12, this.radius = 8, this.circle = false});
  final double? width;
  final double height;
  final double radius;
  final bool circle;

  @override
  Widget build(BuildContext context) {
    final t = _ShimmerValue.of(context)?.value ?? 0;
    const base = Color(0xFFF1ECE4);
    const light = Color(0xFFFBF8F3);
    final x = -1.6 + 3.2 * t;
    return Container(
      width: width,
      height: height,
      decoration: BoxDecoration(
        shape: circle ? BoxShape.circle : BoxShape.rectangle,
        borderRadius: circle ? null : BorderRadius.circular(radius),
        gradient: LinearGradient(
          begin: Alignment(x - 0.6, -0.2),
          end: Alignment(x + 0.6, 0.2),
          colors: const [base, light, base],
        ),
      ),
    );
  }
}

BoxDecoration _skeletonCard() => BoxDecoration(
      color: Colors.white,
      borderRadius: BorderRadius.circular(24),
      boxShadow: [BoxShadow(color: C.a(Colors.black, 0.05), blurRadius: 14, offset: const Offset(0, 4))],
    );

/// Stand-in for a stall card on Home while the menu loads.
class SkeletonStallCard extends StatelessWidget {
  const SkeletonStallCard({super.key});
  @override
  Widget build(BuildContext context) {
    return Container(
      height: 150,
      padding: const EdgeInsets.all(18),
      decoration: _skeletonCard(),
      child: Row(children: [
        const Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisAlignment: MainAxisAlignment.center, children: [
            SkeletonBox(width: 54, height: 18, radius: 99),
            SizedBox(height: 12),
            SkeletonBox(width: 140, height: 20),
            SizedBox(height: 8),
            SkeletonBox(width: 100, height: 11),
            SizedBox(height: 14),
            SkeletonBox(width: 104, height: 30, radius: 99),
          ]),
        ),
        const SizedBox(width: 12),
        const SkeletonBox(width: 120, height: 114, radius: 18),
      ]),
    );
  }
}

/// Stand-in for an order bill on the Orders page while orders load.
class SkeletonBillCard extends StatelessWidget {
  const SkeletonBillCard({super.key});
  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: _skeletonCard(),
      child: const Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Row(children: [
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              SkeletonBox(width: 70, height: 10),
              SizedBox(height: 8),
              SkeletonBox(width: 120, height: 16),
            ]),
          ),
          SkeletonBox(width: 110, height: 24, radius: 99),
        ]),
        SizedBox(height: 18),
        SkeletonBox(height: 6, radius: 99),
        SizedBox(height: 18),
        SkeletonBox(width: 90, height: 34),
        SizedBox(height: 18),
        SkeletonBox(height: 11),
        SizedBox(height: 8),
        SkeletonBox(width: 200, height: 11),
        SizedBox(height: 8),
        SkeletonBox(width: 160, height: 11),
      ]),
    );
  }
}

// ======================= Empty states =======================

/// A calm card for "nothing here": a soft round illustration, a warm title, one line, and at most one button.
class FriendlyEmpty extends StatelessWidget {
  const FriendlyEmpty({
    super.key,
    required this.icon,
    required this.title,
    required this.line,
    this.buttonLabel,
    this.onButton,
    this.tone = C.amber500,
    this.padding = const EdgeInsets.symmetric(horizontal: 24, vertical: 48),
    this.art,
  });
  final String icon;
  final String title;
  final String line;
  final String? buttonLabel;
  final VoidCallback? onButton;
  final Color tone;
  final EdgeInsets padding;

  /// A playful animated character (see playful.dart) shown instead of the icon disc.
  final Widget? art;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: padding,
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(24),
        boxShadow: C.softShadow(),
      ),
      child: Column(children: [
        if (art != null)
          SizedBox(
            height: 176,
            child: Stack(alignment: Alignment.center, children: [
              Container(width: 160, height: 160, decoration: const BoxDecoration(shape: BoxShape.circle, color: C.cream)),
              art!,
            ]),
          )
        else
        // A solid honey disc on a pale honey halo: clearly visible on white, like the "food is ready" bell.
        Container(
          width: 116,
          height: 116,
          decoration: const BoxDecoration(shape: BoxShape.circle, color: C.amber100),
          alignment: Alignment.center,
          child: Container(
            width: 80,
            height: 80,
            decoration: BoxDecoration(shape: BoxShape.circle, color: tone, boxShadow: C.softShadow(0.18)),
            alignment: Alignment.center,
            child: LIcon(icon, size: 34, color: C.espresso, strokeWidth: 2.2),
          ),
        ),
        const SizedBox(height: 18),
        txt(title, 18, w: w7, font: F.display, color: C.espresso, align: TextAlign.center),
        const SizedBox(height: 8),
        txt(line, 13, color: C.slate600, align: TextAlign.center, height: 1.5),
        if (buttonLabel != null && onButton != null) ...[
          const SizedBox(height: 22),
          SizedBox(
            width: double.infinity,
            child: GradientButton(onTap: onButton, padding: const EdgeInsets.symmetric(horizontal: 22, vertical: 14), child: txt(buttonLabel!, 14, w: w7, color: C.espresso)),
          ),
        ],
      ]),
    );
  }
}

/// Slim notice at the top of Home: offline (with Retry) or canteen closed.
class SoftBanner extends StatelessWidget {
  const SoftBanner({super.key, required this.icon, required this.title, required this.line, required this.tone, this.actionLabel, this.onAction, this.art});
  final String icon;
  final String title;
  final String line;
  final Color tone;
  final String? actionLabel;
  final VoidCallback? onAction;

  /// A small playful character shown instead of the icon tile.
  final Widget? art;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.fromLTRB(12, 12, 12, 12),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(18),
        boxShadow: [BoxShadow(color: C.a(Colors.black, 0.05), blurRadius: 14, offset: const Offset(0, 4))],
      ),
      child: Row(children: [
        if (art != null)
          Container(
            width: 84,
            height: 84,
            decoration: const BoxDecoration(color: C.cream, shape: BoxShape.circle),
            alignment: Alignment.center,
            child: art,
          )
        else
        Container(
          width: 38,
          height: 38,
          decoration: BoxDecoration(color: C.a(tone, 0.14), borderRadius: BorderRadius.circular(12)),
          alignment: Alignment.center,
          child: LIcon(icon, size: 18, color: tone),
        ),
        const SizedBox(width: 10),
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            txt(title, art != null ? 14 : 12.5, w: w7, color: C.slate800),
            const SizedBox(height: 2),
            txt(line, art != null ? 11.5 : 11, color: C.slate500, height: 1.35),
          ]),
        ),
        if (actionLabel != null) ...[
          const SizedBox(width: 8),
          Tap(
            onTap: onAction ?? () {},
            child: AnimatedContainer(
              duration: const Duration(milliseconds: 200),
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 7),
              decoration: BoxDecoration(color: onAction == null ? C.slate400 : C.slate900, borderRadius: BorderRadius.circular(99)),
              child: txt(actionLabel!, 11, w: w7, color: Colors.white),
            ),
          ),
        ],
      ]),
    );
  }
}
