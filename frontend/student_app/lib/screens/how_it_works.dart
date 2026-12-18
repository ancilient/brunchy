// The short "how it works" guide that slides up the first time a student opens Canteen or Mom's Kitchen.
import 'package:flutter/material.dart';

import '../state/app_scope.dart';
import '../ui/icons.dart';
import '../ui/theme.dart';

enum Guide { canteen, momsKitchen }

/// Shows [guide] if this phone has not seen it yet. Skipping or finishing both count as seen.
Future<void> showGuideOnce(BuildContext context, Guide guide) async {
  final s = AppScope.read(context);
  if (s.hasSeenGuide(guide.name)) return;
  s.markGuideSeen(guide.name);
  await showHowItWorks(context, guide);
}

/// Shows [guide] again (Profile > How Brunchy works).
Future<void> showHowItWorks(BuildContext context, Guide guide) => showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.white,
      barrierColor: C.a(C.slate900, 0.5),
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(28))),
      builder: (_) => _GuideSheet(guide),
    );

class _Step {
  const _Step(this.chip, this.title, this.line, this.art);
  final String chip;
  final String title;
  final String line;
  final Widget art;
}

class _GuideSheet extends StatefulWidget {
  const _GuideSheet(this.guide);
  final Guide guide;
  @override
  State<_GuideSheet> createState() => _GuideSheetState();
}

class _GuideSheetState extends State<_GuideSheet> {
  final _pages = PageController();
  int _at = 0;

  @override
  void dispose() {
    _pages.dispose();
    super.dispose();
  }

  List<_Step> _steps(BuildContext context) {
    if (widget.guide == Guide.momsKitchen) {
      return const [
        _Step('Pick a kitchen', 'Home-cooked meals, near you',
            "Food made in real home kitchens around your college. It's coming soon, we'll tell you when it opens.", _MomsKitchenArt()),
        _Step('Add address', 'Add your address once', 'Only Mom\'s Kitchen asks for it, so your meal knows where to go.', _AddressArt()),
        _Step('Get it hot', 'Get it hot and fresh', "Order before lunch and we'll let you know when it's on the way.", _ArtImage('assets/empty/tiffin.png')),
      ];
    }
    final free = AppScope.read(context).freeOrdersPerStudent;
    return [
      const _Step('Pick food', 'Order from any stall', 'Pick a stall and add what you like. Switch canteen anytime from the pin at the top.', _FoodArt()),
      _Step('Pay in app', 'Pay in the app',
          free > 0 ? 'Pay by UPI or card. Your first $free orders have no extra fees.' : 'Pay by UPI or card, right in the app.', const _PayArt()),
      const _Step('Show code', 'Show your code, grab your food',
          "After you pay you get a 3-digit code. We tell you when it's ready, then just say the code at the counter.", _CodeArt()),
    ];
  }

  @override
  Widget build(BuildContext context) {
    final steps = _steps(context);
    final last = _at == steps.length - 1;
    final (label, icon) = widget.guide == Guide.canteen
        ? ('College canteen', 'assets/services/canteen.png')
        : ("Mom's Kitchen", 'assets/services/moms_kitchen.png');
    return SafeArea(
      child: Padding(
        padding: const EdgeInsets.fromLTRB(24, 12, 24, 20),
        child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Center(child: Container(width: 40, height: 4, decoration: BoxDecoration(color: C.hairline, borderRadius: BorderRadius.circular(2)))),
          const SizedBox(height: 14),
          Row(children: [
            Image.asset(icon, width: 26, height: 26),
            const SizedBox(width: 8),
            txt(label, 12, w: w6, color: C.cocoa),
            const Spacer(),
            Tap(
              onTap: () => Navigator.pop(context),
              child: Container(
                padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                decoration: BoxDecoration(color: C.ivory, borderRadius: BorderRadius.circular(99), border: Border.all(color: C.hairline)),
                child: txt('Skip', 13, w: w6, color: C.cocoa),
              ),
            ),
          ]),
          const SizedBox(height: 18),
          SizedBox(
            height: 320,
            child: PageView(
              controller: _pages,
              onPageChanged: (i) => setState(() => _at = i),
              children: [for (final step in steps) _page(step)],
            ),
          ),
          Row(children: [
            for (var i = 0; i < steps.length; i++) ...[
              if (i > 0) const SizedBox(width: 8),
              Expanded(child: _chip(i, steps[i].chip)),
            ],
          ]),
          const SizedBox(height: 20),
          Row(mainAxisAlignment: MainAxisAlignment.center, children: [
            for (var i = 0; i < steps.length; i++)
              AnimatedContainer(
                duration: const Duration(milliseconds: 220),
                margin: const EdgeInsets.symmetric(horizontal: 3),
                width: i == _at ? 22 : 7,
                height: 7,
                decoration: BoxDecoration(color: i == _at ? C.roast : C.hairline, borderRadius: BorderRadius.circular(9)),
              ),
          ]),
          const SizedBox(height: 18),
          Tap(
            onTap: last
                ? () => Navigator.pop(context)
                : () => _pages.nextPage(duration: const Duration(milliseconds: 300), curve: Curves.easeOutCubic),
            child: Container(
              padding: const EdgeInsets.symmetric(vertical: 16),
              decoration: BoxDecoration(color: C.roast, borderRadius: BorderRadius.circular(18)),
              alignment: Alignment.center,
              child: txt(last ? (widget.guide == Guide.canteen ? "Got it, let's eat" : 'Got it') : 'Next', 15, w: w6, color: C.goldTint),
            ),
          ),
        ]),
      ),
    );
  }

  Widget _page(_Step step) => Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Container(
          height: 170,
          width: double.infinity,
          clipBehavior: Clip.antiAlias,
          decoration: BoxDecoration(color: C.goldTint, borderRadius: BorderRadius.circular(24)),
          child: step.art,
        ),
        const SizedBox(height: 18),
        txt(step.title, 21, w: w6, color: C.slate900, spacing: -0.4),
        const SizedBox(height: 6),
        txt(step.line, 13.5, color: C.cocoa, height: 1.5),
      ]);

  Widget _chip(int i, String label) => AnimatedContainer(
        duration: const Duration(milliseconds: 220),
        padding: const EdgeInsets.symmetric(vertical: 8),
        decoration: BoxDecoration(
          color: i == _at ? C.goldTint : Colors.white,
          borderRadius: BorderRadius.circular(12),
          border: Border.all(color: i == _at ? C.gold : C.hairline),
        ),
        child: Column(children: [
          txt('${i + 1}', 12, w: w7, color: i == _at ? C.goldDeep : C.slate500),
          txt(label, 11, w: w6, color: C.cocoa, maxLines: 1),
        ]),
      );
}

// ---------------- step pictures ----------------

class _ArtImage extends StatelessWidget {
  const _ArtImage(this.asset);
  final String asset;
  @override
  Widget build(BuildContext context) => Center(child: Image.asset(asset, height: 124));
}

/// A food photo tile, tilted a little, for the canteen's first step.
Widget _photo(String asset, double size, double turns) => Transform.rotate(
      angle: turns,
      child: Container(
        width: size,
        height: size,
        clipBehavior: Clip.antiAlias,
        decoration: BoxDecoration(borderRadius: BorderRadius.circular(22), boxShadow: C.softShadow(0.18)),
        child: Image.asset(asset, fit: BoxFit.cover),
      ),
    );

class _FoodArt extends StatelessWidget {
  const _FoodArt();
  @override
  Widget build(BuildContext context) => Stack(alignment: Alignment.center, children: [
        Positioned(left: 30, child: _photo('assets/food/veg_burger.jpg', 92, -0.14)),
        Positioned(right: 30, child: _photo('assets/food/chai.jpg', 92, 0.14)),
        _photo('assets/food/dosa.jpg', 110, 0),
      ]);
}

class _PayArt extends StatelessWidget {
  const _PayArt();
  @override
  Widget build(BuildContext context) => Center(
        child: Wrap(spacing: 12, runSpacing: 12, alignment: WrapAlignment.center, children: [
          for (final app in const ['gpay', 'phonepe', 'paytm', 'bhim'])
            Container(
              width: 64,
              height: 64,
              padding: const EdgeInsets.all(12),
              decoration: card(radius: 18, shadow: C.softShadow(0.1)),
              child: Image.asset('assets/payment/$app.png'),
            ),
        ]),
      );
}

class _CodeArt extends StatelessWidget {
  const _CodeArt();
  @override
  Widget build(BuildContext context) => Stack(children: [
        Positioned(
          top: 18,
          right: 18,
          child: pill('Your food is ready', bg: C.espresso, fg: Colors.white, size: 11, w: w6, radius: 99,
              pad: const EdgeInsets.symmetric(horizontal: 12, vertical: 6)),
        ),
        Center(
          child: Container(
            padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 14),
            decoration: card(radius: 20, shadow: C.softShadow(0.14)),
            child: Column(mainAxisSize: MainAxisSize.min, children: [
              txt('PICKUP CODE', 11, w: w6, color: C.slate500, spacing: 0.6),
              txt('427', 44, w: w8, spacing: 8, height: 1.1),
            ]),
          ),
        ),
      ]);
}

class _MomsKitchenArt extends StatelessWidget {
  const _MomsKitchenArt();
  @override
  Widget build(BuildContext context) => Stack(alignment: Alignment.center, children: [
        Image.asset('assets/services/moms_kitchen.png', height: 136),
        Positioned(right: 34, bottom: 24, child: _photo('assets/food/thali.jpg', 82, 0.1)),
      ]);
}

class _AddressArt extends StatelessWidget {
  const _AddressArt();
  @override
  Widget build(BuildContext context) => Center(
        child: Container(
          width: 230,
          padding: const EdgeInsets.all(14),
          decoration: card(radius: 18, shadow: C.softShadow(0.12)),
          child: Row(children: [
            Container(
              width: 40,
              height: 40,
              decoration: BoxDecoration(color: C.goldTint, borderRadius: BorderRadius.circular(12)),
              child: const Center(child: LIcon('MapPin', size: 20, color: C.goldDeep)),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                txt('Deliver to', 10, color: C.slate500),
                txt('Room 214, Hostel B', 13, w: w7, maxLines: 1),
              ]),
            ),
          ]),
        ),
      );
}
