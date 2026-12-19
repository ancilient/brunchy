// StudentHome.tsx — layout after the Stitch "Pre-Book & Skip Queue" mockup:
// status row, hero, Skip-the-Queue pass, search, then the station deck (overview cards, or the tilted rail + menu panel).
import 'dart:async';
import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../state/app_scope.dart';
import '../state/app_state.dart';
import '../state/models.dart';
import '../ui/festive.dart';
import '../ui/icons.dart';
import '../ui/motion.dart';
import '../ui/playful.dart';
import '../ui/states.dart';
import '../ui/theme.dart';
import 'address_map.dart';
import 'how_it_works.dart';
import 'update.dart';

/// Soft warm shadow for the white cards (the mockup's `shadow-soft`).
List<BoxShadow> get _softShadow => [
      BoxShadow(color: C.a(C.brand, 0.07), blurRadius: 28, offset: const Offset(0, 8), spreadRadius: -4),
      BoxShadow(color: C.a(Colors.black, 0.03), blurRadius: 10, offset: const Offset(0, 3), spreadRadius: -2),
    ];

/// The emoji on a stall's tile, guessed from its name.
String _stallEmoji(String name) {
  final n = name.toLowerCase();
  if (n.contains('burger')) return '🍔';
  if (n.contains('juice') || n.contains('shake')) return '🍹';
  if (n.contains('chai') || n.contains('tea') || n.contains('coffee')) return '☕';
  if (n.contains('parotta') || n.contains('paratha')) return '🫓';
  if (n.contains('grill') || n.contains('bbq')) return '🍢';
  if (n.contains('south') || n.contains('meals')) return '🍛';
  return '🍽️';
}

/// A stall's photo (assets/stalls, transparent PNG), the colours behind it and the glow around the food.
/// Stalls without a photo get null and their emoji on their own accent colour.
(String?, List<Color>, Color) _stallLook(Stall st) {
  final n = st.name.toLowerCase();
  if (n.contains('burger')) return ('assets/stalls/burger.png', const [C.slate800, C.slate900], C.brandLight);
  if (n.contains('chai') || n.contains('snack')) return ('assets/stalls/chai.png', const [C.emerald700, Color(0xFF064E3B)], C.amber300);
  if (n.contains('juice') || n.contains('shake')) return ('assets/stalls/juice.png', const [C.indigo600, C.indigoBrand], C.amber500);
  if (n.contains('parotta') || n.contains('paratha')) return ('assets/stalls/parotta.png', const [C.amber600, C.amber800], C.amber200);
  final accent = C.hex(st.accentColor);
  return (null, [accent, Color.lerp(accent, Colors.black, 0.35)!], Colors.white);
}

/// A stall's full photo (assets/stall_photos), used edge to edge on its card. Null when there is none.
String? _stallPhoto(Stall st) {
  final n = st.name.toLowerCase();
  if (n.contains('burger')) return 'assets/stall_photos/burger.jpg';
  if (n.contains('chai') || n.contains('snack') || n.contains('tea')) return 'assets/stall_photos/chai.jpg';
  if (n.contains('juice') || n.contains('shake')) return 'assets/stall_photos/juice.jpg';
  if (n.contains('parotta') || n.contains('paratha')) return 'assets/stall_photos/parotta.jpg';
  if (n.contains('grill') || n.contains('sandwich')) return 'assets/food/sandwich.jpg';
  if (n.contains('south') || n.contains('meals') || n.contains('dosa')) return 'assets/food/thali.jpg';
  return null;
}

/// The stall's picture as a rounded photo tile, or its emoji when it has no photo.
Widget _stallArt(Stall st, double size) {
  final photo = _stallPhoto(st);
  return photo != null
      ? ClipRRect(
          borderRadius: BorderRadius.circular(size * 0.26),
          child: Image.asset(photo, width: size, height: size, fit: BoxFit.cover, filterQuality: FilterQuality.medium),
        )
      : SizedBox(width: size, height: size, child: Center(child: Text(_stallEmoji(st.name), style: TextStyle(fontSize: size * 0.6))));
}

/// OPEN / PAUSED / CLOSED for a stall (CLOSED also while the canteen is outside its hours).
(String, Color, Color, Color, Color) _stallState(bool canteenOpen, String stallStatus) => !canteenOpen || stallStatus == 'closed'
    ? ('CLOSED', C.slate400, C.slate500, C.slate100, C.slate200)
    : stallStatus == 'paused'
        ? ('PAUSED', C.amber500, C.amber700, C.amber50, C.amber200)
        : ('OPEN', C.emerald500, C.emerald700, C.emerald50, C.emerald200);

class StudentHome extends StatefulWidget {
  const StudentHome({super.key, required this.onOpenCanteenPicker, this.onOpenCart, this.onOpenOrders});
  final VoidCallback onOpenCanteenPicker;
  final VoidCallback? onOpenCart;
  final VoidCallback? onOpenOrders;
  @override
  State<StudentHome> createState() => _StudentHomeState();
}

class _StudentHomeState extends State<StudentHome> {
  int? _openStall; // null = deck overview; otherwise the stall shown in the rail view
  int _service = 0; // top cards: 0 Canteen, 1 Mom's Kitchen (coming soon), 2 FitFuel (coming soon)
  final _search = TextEditingController();
  final _deckKey = GlobalKey();
  DateTime _now = DateTime.now();
  Timer? _clock;

  @override
  void initState() {
    super.initState();
    if (AppScope.read(context).foodChoice == 'moms_kitchen') _service = 1;
    _clock = Timer.periodic(const Duration(seconds: 15), (_) => setState(() => _now = DateTime.now()));
    _search.addListener(() => setState(() {}));
    // Let Home settle on screen before the first-time guide slides up.
    Future.delayed(const Duration(milliseconds: 700), () {
      // Screen 06 can open Home on Mom's Kitchen: show the guide for the tab the student lands on.
      if (mounted) showGuideOnce(context, _service == 1 ? Guide.momsKitchen : Guide.canteen);
    });
  }

  @override
  void dispose() {
    _clock?.cancel();
    _search.dispose();
    super.dispose();
  }

  void _scrollToDeck() {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      final ctx = _deckKey.currentContext;
      if (ctx != null) Scrollable.ensureVisible(ctx, duration: const Duration(milliseconds: 450), curve: Curves.easeOutCubic);
    });
  }

  void _openStation(int stallId) {
    setState(() => _openStall = stallId);
    _scrollToDeck();
  }

  @override
  Widget build(BuildContext context) {
    final s = AppScope.of(context);
    final current = s.canteenById(s.selectedCanteenId) ?? s.canteens.first;
    final canteenOpen = current.status == 'open';
    final stalls = s.stalls.where((st) => st.canteenId == s.selectedCanteenId).toList();
    final menu = s.products.where((p) => p.canteenId == s.selectedCanteenId && p.approvalStatus == 'published' && p.isActive).toList();
    final q = _search.text.trim().toLowerCase();
    final searching = _search.text.isNotEmpty;
    // The open station may belong to another canteen after switching: fall back to the overview.
    final openStall = stalls.where((st) => st.id == _openStall).firstOrNull;

    // Pull down for fresh menu: a davara fills with filter coffee, then the tumbler pours while it reloads.
    return CoffeeRefresh(
      onRefresh: () => s.refreshMenu(),
      child: SingleChildScrollView(
      physics: const BouncingScrollPhysics(parent: AlwaysScrollableScrollPhysics()),
      padding: const EdgeInsets.fromLTRB(16, 14, 16, 170), // clears the cart bar and the dock
      child: Center(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 416),
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            _serviceTabs(),
            const SizedBox(height: 16),
            if (_service != 0)
              _comingSoon()
            else ...[
            // Christmas: the festive banner stands in for the time-of-day greeting while the theme is on.
            if (s.christmasTheme) const FestiveBanner() else GreetingHeader(name: s.currentUser.name),
            const SizedBox(height: 16),
            _statusRow(current, canteenOpen),
            const SizedBox(height: 14),
            // Offline / closed notices slide in above the content instead of leaving the student guessing.
            AnimatedSize(
              duration: const Duration(milliseconds: 280),
              curve: Curves.easeOutCubic,
              alignment: Alignment.topCenter,
              child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                ListenableBuilder(
                  listenable: s.update,
                  builder: (_, __) => s.update.showBanner
                      ? Padding(padding: const EdgeInsets.only(bottom: 12), child: UpdateBanner(update: s.update))
                      : const SizedBox.shrink(),
                ),
                if (s.menuOffline)
                  Padding(
                    padding: const EdgeInsets.only(bottom: 12),
                    child: SoftBanner(
                      art: const PlayfulArt(ArtKind.offline, width: 76),
                      icon: 'AlertCircle',
                      tone: C.slate600,
                      title: "You're offline",
                      line: s.menuFromServer ? 'The chai went cold and the wifi is asleep. Showing the last menu we saved, prices may have changed.' : 'The chai went cold and the wifi is asleep. Connect to the internet to see the live menu.',
                      actionLabel: s.menuRefreshing ? 'Trying…' : 'Retry',
                      onAction: s.menuRefreshing ? null : () => s.refreshMenu(),
                    ),
                  ),
                if (!canteenOpen && !s.menuOffline)
                  const Padding(
                    padding: EdgeInsets.only(bottom: 12),
                    child: SoftBanner(
                      art: PlayfulArt(ArtKind.closed, width: 76),
                      icon: 'Clock',
                      tone: C.amber600,
                      title: 'The canteen is closed right now',
                      line: 'Have a look at the menu. Ordering opens when the kitchens do.',
                    ),
                  ),
              ]),
            ),
            _searchBox(),
            const SizedBox(height: 18),
            if (searching)
              ..._searchResults(context, s, stalls, menu, q, canteenOpen)
            else ...[
              _deckHeader(openStall),
              const SizedBox(height: 12),
              AnimatedSwitcher(
                duration: const Duration(milliseconds: 340),
                switchInCurve: Curves.easeOutCubic,
                switchOutCurve: Curves.easeInCubic,
                transitionBuilder: (child, anim) => FadeTransition(
                  opacity: anim,
                  child: ScaleTransition(scale: Tween(begin: 0.97, end: 1.0).animate(anim), alignment: Alignment.topCenter, child: child),
                ),
                layoutBuilder: (cur, prev) => Stack(alignment: Alignment.topCenter, children: [...prev, if (cur != null) cur]),
                child: !s.menuFromServer && s.menuRefreshing
                    // First load with nothing saved yet: shimmering placeholders instead of a spinner.
                    ? const KeyedSubtree(
                        key: ValueKey('skeleton'),
                        child: SkeletonScope(
                          child: Column(children: [SkeletonStallCard(), SizedBox(height: 14), SkeletonStallCard(), SizedBox(height: 14), SkeletonStallCard()]),
                        ),
                      )
                    : openStall == null
                    ? KeyedSubtree(key: const ValueKey('deck'), child: _deckOverview(stalls, menu, canteenOpen))
                    : KeyedSubtree(key: const ValueKey('rail'), child: _railView(context, s, stalls, openStall, menu, canteenOpen)),
              ),
            ],
            ],
          ]),
        ),
      ),
      ),
    );
  }

  // ---------------- top cards: Canteen, Mom's Kitchen, FitFuel ----------------

  static const _services = [
    ('Canteen', 'assets/services/canteen.png', false),
    ("Mom's Kitchen", 'assets/services/moms_kitchen.png', true),
    ('FitFuel', 'assets/services/fitfuel.png', true),
  ];

  Widget _serviceTabs() {
    return Row(children: [
      for (var i = 0; i < _services.length; i++) ...[
        if (i > 0) const SizedBox(width: 10),
        Expanded(child: _serviceTab(i)),
      ],
    ]);
  }

  Widget _serviceTab(int i) {
    final (name, asset, soon) = _services[i];
    final active = _service == i;
    final xmas = isChristmas(context);
    return Tap(
      onTap: () {
        setState(() {
          _service = i;
          if (i != 0) _search.clear();
        });
        if (i == 1) showGuideOnce(context, Guide.momsKitchen);
      },
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 220),
        curve: Curves.easeOutCubic,
        padding: const EdgeInsets.fromLTRB(6, 10, 6, 8),
        decoration: BoxDecoration(
          color: active ? Colors.white : C.slate50,
          borderRadius: BorderRadius.circular(22),
          boxShadow: active ? C.softShadow(0.10) : null,
        ),
        child: Column(children: [
          SizedBox(
            height: 56,
            child: Stack(clipBehavior: Clip.none, alignment: Alignment.center, children: [
              Image.asset(asset, width: 56, height: 56, filterQuality: FilterQuality.medium),
              if (soon)
                Positioned(
                  bottom: -2,
                  child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                    decoration: BoxDecoration(color: C.espresso, borderRadius: BorderRadius.circular(6)),
                    child: txt('SOON', 7, w: w8, color: Colors.white, spacing: 0.8),
                  ),
                ),
            ]),
          ),
          const SizedBox(height: 6),
          txt(name, 12, w: active ? w7 : w5, color: active ? C.espresso : C.slate600, maxLines: 1),
          const SizedBox(height: 5),
          AnimatedContainer(
            duration: const Duration(milliseconds: 220),
            width: active ? 22 : 0,
            height: 3,
            decoration: BoxDecoration(color: C.honey, borderRadius: BorderRadius.circular(2)),
          ),
        ]),
      ),
    ).withSnowCap(xmas);
  }

  /// Mom's Kitchen will deliver, so it is the one place that asks for an address. Opens near the college when known.
  Future<void> _addDeliveryAddress() async {
    final college = AppScope.read(context).college;
    final lat = college?.latitude, lng = college?.longitude;
    await Navigator.of(context).push(MaterialPageRoute<bool>(
      builder: (_) => AddressMapScreen(start: lat != null && lng != null ? (lat: lat, lng: lng) : null),
    ));
  }

  /// Mom's Kitchen and FitFuel are not open yet: a friendly coming-soon page with a way back to the canteen.
  Widget _comingSoon() {
    final (name, asset, _) = _services[_service];
    final line = _service == 1
        ? 'Home-style meals, cooked the way amma makes them. We\'re still cooking this one up.'
        : 'Healthy, protein-packed meals for your fitness goals. We\'re still cooking this one up.';
    return Padding(
      padding: const EdgeInsets.only(top: 40),
      child: EntranceMotion(
        key: ValueKey(_service),
        child: Column(children: [
          Stack(clipBehavior: Clip.none, alignment: Alignment.center, children: [
            Container(
              width: 200,
              height: 200,
              clipBehavior: Clip.antiAlias,
              decoration: const BoxDecoration(color: C.slate50, shape: BoxShape.circle),
              alignment: Alignment.center,
              child: Stack(alignment: Alignment.center, children: [
                if (isChristmas(context)) const Positioned.fill(child: Snowfall(count: 14, onDark: false, seed: 21, speed: 0.6)),
                Image.asset(asset, width: 150, height: 150, filterQuality: FilterQuality.medium),
              ]),
            ),
            if (isChristmas(context)) ...[
              const Positioned(left: -64, bottom: 10, child: XmasTree(height: 70)),
              const Positioned(right: -62, bottom: 6, child: Santa(height: 78)),
              const Positioned(left: -30, top: 10, child: XmasStar(size: 20)),
            ],
          ]),
          const SizedBox(height: 22),
          pill('COMING SOON', bg: C.amber100, fg: C.caramel, size: 10, radius: 99, pad: const EdgeInsets.symmetric(horizontal: 12, vertical: 4), spacing: 1),
          const SizedBox(height: 12),
          txt('$name is coming soon', 22, w: w7, color: C.espresso, font: F.display, align: TextAlign.center),
          const SizedBox(height: 10),
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16),
            child: txt(line, 13, color: C.slate600, align: TextAlign.center, height: 1.5),
          ),
          const SizedBox(height: 22),
          GradientButton(
            onTap: () => setState(() => _service = 0),
            padding: const EdgeInsets.symmetric(horizontal: 28, vertical: 14),
            child: txt('Back to Canteen', 14, w: w7, color: C.espresso),
          ),
          if (_service == 1) ...[
            const SizedBox(height: 12),
            Tap(
              onTap: _addDeliveryAddress,
              child: Padding(
                padding: const EdgeInsets.all(8),
                child: txt('Add your delivery address', 13, w: w6, color: C.goldDeep),
              ),
            ),
          ],
        ]),
      ),
    );
  }

  // ---------------- top row: live clock + canteen picker ----------------

  Widget _statusRow(Canteen current, bool canteenOpen) {
    return Row(children: [
      Container(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
        decoration: BoxDecoration(color: C.a(C.orange100, 0.7), borderRadius: BorderRadius.circular(99)),
        child: Row(mainAxisSize: MainAxisSize.min, children: [
          _PulseDot(color: canteenOpen ? C.emerald500 : C.slate400, pulse: canteenOpen),
          const SizedBox(width: 6),
          txt(formatClock(_now), 11, w: w7, color: C.slate800, font: F.mono),
          Padding(padding: const EdgeInsets.symmetric(horizontal: 5), child: txt('•', 11, w: w7, color: C.orange500)),
          txt(canteenOpen ? 'Kitchens Active' : 'Closed', 11, w: w7, color: canteenOpen ? C.emerald700 : C.slate500),
        ]),
      ),
      const SizedBox(width: 10),
      Expanded(
        child: Align(
          alignment: Alignment.centerRight,
          child: Tap(
            onTap: widget.onOpenCanteenPicker,
            child: Container(
              padding: const EdgeInsets.fromLTRB(10, 6, 10, 6),
              decoration: BoxDecoration(
                color: Colors.white,
                borderRadius: BorderRadius.circular(99),
                boxShadow: [BoxShadow(color: C.a(Colors.black, 0.04), blurRadius: 4, offset: const Offset(0, 1))],
              ),
              child: Row(mainAxisSize: MainAxisSize.min, children: [
                const LIcon('MapPin', size: 13, color: C.brand, strokeWidth: 2.4),
                const SizedBox(width: 5),
                Flexible(child: txt(current.name, 12, w: w7, color: C.slate800, maxLines: 1)),
                const SizedBox(width: 4),
                const LIcon('ChevronDown', size: 13, color: C.slate400, strokeWidth: 2.5),
              ]),
            ),
          ),
        ),
      ),
    ]);
  }

  // ---------------- search ----------------

  Widget _searchBox() {
    return Container(
      height: 48,
      decoration: BoxDecoration(borderRadius: BorderRadius.circular(18), boxShadow: C.softShadow(0.08)),
      child: TextField(
        controller: _search,
        style: ts(13, color: C.slate800, w: w5),
        textInputAction: TextInputAction.search,
        decoration: InputDecoration(
          hintText: 'Search burger, chai, fries, samosa...',
          hintStyle: ts(13, color: C.slate400),
          filled: true,
          fillColor: Colors.white,
          contentPadding: EdgeInsets.zero,
          prefixIcon: const Padding(padding: EdgeInsets.only(left: 16, right: 10), child: LIcon('Search', size: 17, color: C.slate400, strokeWidth: 2.2)),
          prefixIconConstraints: const BoxConstraints(minWidth: 44),
          suffixIcon: _search.text.isEmpty
              ? null
              : Tap(
                  onTap: () => _search.clear(),
                  child: Padding(
                    padding: const EdgeInsets.only(right: 10),
                    child: Center(
                      widthFactor: 1,
                      child: Container(
                        width: 24, height: 24,
                        decoration: const BoxDecoration(color: C.slate100, shape: BoxShape.circle),
                        alignment: Alignment.center,
                        child: const LIcon('X', size: 12, color: C.slate500, strokeWidth: 2.6),
                      ),
                    ),
                  ),
                ),
          enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(18), borderSide: BorderSide.none),
          focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(18), borderSide: const BorderSide(color: C.honey, width: 1.6)),
        ),
      ),
    );
  }

  List<Widget> _searchResults(BuildContext context, AppState s, List<Stall> stalls, List<Product> menu, String q, bool canteenOpen) {
    final hits = menu.where((p) => q.isEmpty || p.name.toLowerCase().contains(q) || p.category.toLowerCase().contains(q)).toList();
    final shown = stalls.where((st) => hits.any((p) => p.stallId == st.id)).toList();
    return [
      Padding(
        padding: const EdgeInsets.fromLTRB(4, 0, 4, 12),
        child: txt(hits.isEmpty ? 'No dishes found' : '${hits.length} ${hits.length == 1 ? 'dish' : 'dishes'} found', 12, w: w6, color: C.slate500),
      ),
      if (shown.isEmpty) _emptyState(_search.text.trim()),
      for (final st in shown)
        Padding(
          padding: const EdgeInsets.only(bottom: 16),
          child: _stallSection(context, s, st, hits.where((p) => p.stallId == st.id).toList(), canteenOpen),
        ),
    ];
  }

  Widget _emptyState(String? query) {
    return query == null
        ? const FriendlyEmpty(
            icon: 'UtensilsCrossed',
            art: PlayfulArt(ArtKind.plate),
            title: 'Nothing on the menu yet',
            line: 'Check back a little later, the stalls are still setting up.',
          )
        : FriendlyEmpty(
            icon: 'Search',
            art: const PlayfulArt(ArtKind.search),
            padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 32),
            title: 'No dishes match "$query"',
            line: 'We searched every stall and only found this one idli. Try another name, like "chai" or "burger".',
            buttonLabel: 'Clear search',
            onButton: () => _search.clear(),
          );
  }

  // ---------------- station deck ----------------

  Widget _deckHeader(Stall? openStall) {
    final rail = openStall != null;
    return Row(key: _deckKey, children: [
      txt('Food Stations', 15, w: w8, font: F.display, spacing: -0.2),
      const SizedBox(width: 8),
      AnimatedSwitcher(
        duration: const Duration(milliseconds: 220),
        child: Container(
          key: ValueKey(rail),
          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
          decoration: BoxDecoration(
            color: rail ? C.brand : C.orange100,
            borderRadius: BorderRadius.circular(99),
            border: Border.all(color: rail ? C.brand : C.orange200),
          ),
          child: txt(rail ? 'RAIL VIEW' : 'DECK VIEW', 9, w: w8, color: rail ? Colors.white : C.brand, spacing: 0.8),
        ),
      ),
      const Spacer(),
      AnimatedOpacity(
        opacity: rail ? 1 : 0,
        duration: const Duration(milliseconds: 220),
        child: IgnorePointer(
          ignoring: !rail,
          child: Tap(
            onTap: () => setState(() => _openStall = null),
            child: Container(
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
              decoration: BoxDecoration(color: C.orange50, borderRadius: BorderRadius.circular(99)),
              child: Row(mainAxisSize: MainAxisSize.min, children: [
                const LIcon('ArrowLeft', size: 12, color: C.brand, strokeWidth: 2.6),
                const SizedBox(width: 4),
                txt('All Cards', 11, w: w7, color: C.brand),
              ]),
            ),
          ),
        ),
      ),
    ]);
  }

  /// Overview: one card per stall with a peek at its first dishes. Tapping opens the rail view.
  Widget _deckOverview(List<Stall> stalls, List<Product> menu, bool canteenOpen) {
    final withItems = stalls.where((st) => menu.any((p) => p.stallId == st.id)).toList();
    if (withItems.isEmpty) return _emptyState(null);
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      for (var i = 0; i < withItems.length; i++)
        Padding(
          padding: const EdgeInsets.only(bottom: 14),
          child: _FadeSlideIn(
            delay: Duration(milliseconds: math.min(i, 5) * 70),
            child: _stationCard(withItems[i], menu.where((p) => p.stallId == withItems[i].id).toList(), canteenOpen),
          ),
        ),
    ]);
  }

  /// Full-width photo card: the stall's food photo fills the card, with its details over a dark brown fade.
  Widget _stationCard(Stall stall, List<Product> items, bool canteenOpen) {
    final (label, dotColor, _, _, _) = _stallState(canteenOpen, stall.status);
    final open = label == 'OPEN';
    final inStock = items.where((p) => p.stock > 0).length;
    final fromPrice = items.isEmpty ? null : items.map((p) => p.price).reduce(math.min);
    final photo = _stallPhoto(stall);
    final (_, colors, _) = _stallLook(stall);
    final white80 = C.a(Colors.white, 0.85);
    return Tap(
      onTap: () => _openStation(stall.id),
      child: Container(
        height: 150,
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(26),
          color: C.espresso,
          boxShadow: C.softShadow(0.14),
        ),
        clipBehavior: Clip.antiAlias,
        child: Stack(fit: StackFit.expand, children: [
          if (photo != null)
            ColorFiltered(
              colorFilter: open ? const ColorFilter.mode(Colors.transparent, BlendMode.dst) : const ColorFilter.matrix([0.33, 0.59, 0.11, 0, 0, 0.33, 0.59, 0.11, 0, 0, 0.33, 0.59, 0.11, 0, 0, 0, 0, 0, 1, 0]),
              child: Image.asset(photo, fit: BoxFit.cover, alignment: Alignment.centerRight, filterQuality: FilterQuality.medium),
            )
          else
            DecoratedBox(decoration: BoxDecoration(gradient: LinearGradient(begin: Alignment.topLeft, end: Alignment.bottomRight, colors: colors))),
          // Brown fade so the white text stays readable over any photo.
          DecoratedBox(
            decoration: BoxDecoration(
              gradient: LinearGradient(
                begin: Alignment.centerLeft,
                end: Alignment.centerRight,
                colors: [C.a(C.espresso, 0.92), C.a(C.espresso, 0.55), C.a(C.espresso, 0.0)],
                stops: const [0.0, 0.5, 0.85],
              ),
            ),
          ),
          if (photo == null)
            Positioned(right: 18, top: 0, bottom: 0, child: Center(child: Text(_stallEmoji(stall.name), style: const TextStyle(fontSize: 72)))),
          Padding(
            padding: const EdgeInsets.fromLTRB(18, 16, 120, 16),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 3),
                decoration: BoxDecoration(color: open ? C.honey : C.a(Colors.white, 0.9), borderRadius: BorderRadius.circular(99)),
                child: Row(mainAxisSize: MainAxisSize.min, children: [
                  dot(dotColor, 6),
                  const SizedBox(width: 5),
                  txt(label, 9, w: w8, color: C.espresso, spacing: 0.6),
                ]),
              ),
              const SizedBox(height: 8),
              txt(stall.name, 20, w: w7, color: Colors.white, font: F.display, maxLines: 1, spacing: -0.3),
              const SizedBox(height: 3),
              Row(children: [
                LIcon('Clock', size: 11, color: white80, strokeWidth: 2.4),
                const SizedBox(width: 4),
                Flexible(child: txt('~${stall.avgPrepMins} min · ${open ? '$inStock ready' : '${items.length} items'}', 11, w: w5, color: white80, maxLines: 1)),
              ]),
              const Spacer(),
              Row(children: [
                Container(
                  padding: const EdgeInsets.fromLTRB(12, 7, 10, 7),
                  decoration: BoxDecoration(color: C.honey, borderRadius: BorderRadius.circular(99)),
                  child: Row(mainAxisSize: MainAxisSize.min, children: [
                    txt('View menu', 11, w: w7, color: C.espresso),
                    const SizedBox(width: 4),
                    const LIcon('ArrowRight', size: 12, color: C.espresso, strokeWidth: 2.6),
                  ]),
                ),
                if (fromPrice != null) ...[
                  const SizedBox(width: 10),
                  Flexible(child: txt('from ₹${fmtNum(fromPrice)}', 11, w: w6, color: Colors.white, maxLines: 1)),
                ],
              ]),
            ]),
          ),
        ]),
      ),
    );
  }

  Widget _miniStatus(String label, Color dotColor, Color fg, Color bg, Color border) => Container(
        padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
        decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(99), border: Border.all(color: C.a(border, 0.7))),
        child: Row(mainAxisSize: MainAxisSize.min, children: [
          dot(dotColor, 5),
          const SizedBox(width: 4),
          txt(label, 9, w: w8, color: fg, spacing: 0.3),
        ]),
      );

  /// Rail view: the chosen stall's menu on the left, the stall cards in a rail on the right.
  Widget _railView(BuildContext context, AppState s, List<Stall> stalls, Stall open, List<Product> menu, bool canteenOpen) {
    final railStalls = stalls.where((st) => menu.any((p) => p.stallId == st.id)).toList();
    // Same height for rail and panel, so the panel's footer sits at the bottom instead of mid-card.
    return IntrinsicHeight(
      child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Expanded(child: _menuPanel(context, s, open, menu.where((p) => p.stallId == open.id).toList(), canteenOpen)),
      const SizedBox(width: 10),
      SizedBox(
        width: 92,
        child: Column(children: [
          for (final st in railStalls)
            Padding(
              padding: const EdgeInsets.only(bottom: 10),
              child: _RailCard(
                art: _stallArt(st, 54),
                name: st.name,
                state: _stallState(canteenOpen, st.status),
                active: st.id == open.id,
                onTap: () => setState(() => _openStall = st.id),
              ),
            ),
          Tap(
            onTap: () => setState(() => _openStall = null),
            child: Container(
              width: double.infinity,
              padding: const EdgeInsets.symmetric(vertical: 8),
              decoration: BoxDecoration(color: C.a(C.orange100, 0.7), borderRadius: BorderRadius.circular(14)),
              child: Column(children: [
                const LIcon('ArrowLeft', size: 15, color: C.brand, strokeWidth: 2.6),
                const SizedBox(height: 2),
                txt('All Cards', 10, w: w7, color: C.brand),
              ]),
            ),
          ),
        ]),
      ),
    ]),
    );
  }

  Widget _menuPanel(BuildContext context, AppState s, Stall stall, List<Product> items, bool canteenOpen) {
    final (label, dotColor, fg, bg, border) = _stallState(canteenOpen, stall.status);
    final ordering = label == 'OPEN';
    final inCartHere = s.cart.where((l) => s.productById(l.productId)?.stallId == stall.id).fold<int>(0, (n, l) => n + l.quantity);
    return Container(
      decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(24), boxShadow: _softShadow),
      clipBehavior: Clip.antiAlias,
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(14, 14, 10, 12),
          child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Row(children: [
                  _stallArt(stall, 30),
                  const SizedBox(width: 6),
                  Flexible(child: txt(stall.name, 14, w: w8, font: F.display, maxLines: 1)),
                ]),
                const SizedBox(height: 5),
                Wrap(spacing: 6, runSpacing: 4, crossAxisAlignment: WrapCrossAlignment.center, children: [
                  Row(mainAxisSize: MainAxisSize.min, children: [
                    const LIcon('Clock', size: 10, color: C.slate400, strokeWidth: 2.4),
                    const SizedBox(width: 3),
                    txt('~${stall.avgPrepMins} mins', 10, w: w5, color: C.slate500),
                  ]),
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 5, vertical: 1),
                    decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(4)),
                    child: txt(ordering ? 'OPEN NOW' : label, 9, w: w8, color: fg, spacing: 0.3),
                  ),
                ]),
              ]),
            ),
            Tap(
              onTap: () => setState(() => _openStall = null),
              child: Container(
                width: 28, height: 28,
                decoration: const BoxDecoration(color: C.slate100, shape: BoxShape.circle),
                alignment: Alignment.center,
                child: const LIcon('X', size: 13, color: C.slate500, strokeWidth: 2.6),
              ),
            ),
          ]),
        ),
        Divider(height: 1, thickness: 1, color: C.a(C.slate100, 0.9)),
        if (!ordering)
          Container(
            margin: const EdgeInsets.fromLTRB(12, 10, 12, 0),
            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 6),
            decoration: BoxDecoration(color: C.slate50, borderRadius: BorderRadius.circular(10), border: Border.all(color: C.slate200)),
            child: txt(!canteenOpen ? 'Canteen is closed right now.' : stall.status == 'paused' ? 'Paused for a few minutes.' : 'Not taking orders right now.', 10, w: w5, color: C.slate600),
          ),
        // Rows slide in one after another each time a station opens.
        KeyedSubtree(
          key: ValueKey(stall.id),
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            for (var i = 0; i < items.length; i++) ...[
              if (i > 0) Padding(padding: const EdgeInsets.symmetric(horizontal: 12), child: Divider(height: 1, thickness: 1, color: C.a(C.slate100, 0.9))),
              _FadeSlideIn(
                delay: Duration(milliseconds: math.min(i, 7) * 60),
                child: AnimatedOpacity(opacity: ordering ? 1 : 0.55, duration: const Duration(milliseconds: 250), child: _compactRow(context, s, items[i])),
              ),
            ],
          ]),
        ),
        const SizedBox(height: 6),
        const Spacer(),
        // Footer: selected station, and how many of its dishes are in the cart (the cart bar below does checkout)
        Container(
          padding: const EdgeInsets.fromLTRB(12, 10, 12, 10),
          decoration: BoxDecoration(color: C.a(C.orange50, 0.8), border: Border(top: BorderSide(color: C.a(C.orange100, 0.9)))),
          child: Row(children: [
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                txt('Selected Station', 9, w: w5, color: C.slate500),
                txt('${stall.name} · pickup', 11, w: w7, color: C.slate900, maxLines: 1),
              ]),
            ),
            if (inCartHere > 0) ...[
              const SizedBox(width: 6),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(99)),
                child: txt('$inCartHere in cart', 10, w: w7, color: C.brand),
              ),
            ],
          ]),
        ),
      ]),
    );
  }

  /// One dish in the narrow menu panel: tile, veg mark, name, line, price, stock, then + or a small stepper.
  Widget _compactRow(BuildContext context, AppState s, Product p) {
    CartLine? line;
    for (final l in s.cart) {
      if (l.productId == p.id) line = l;
    }
    final soldOut = p.stock <= 0;
    final low = p.stock > 0 && p.stock <= 3;
    return Padding(
      padding: const EdgeInsets.fromLTRB(12, 10, 10, 10),
      child: Row(children: [
        Opacity(
          opacity: soldOut ? 0.5 : 1,
          // The server photo when one is set (catalog item:photo), else the bundled food photo, else the emoji.
          child: Stack(clipBehavior: Clip.none, children: [
            foodImage(p.name, url: p.imageUrl, size: 48, radius: 14),
            // Soft steam rises over dishes that are served hot.
            if (!soldOut && isHotDish(p.name)) const Positioned(left: 9, top: -10, child: Steam(width: 30, height: 26)),
          ]),
        ),
        const SizedBox(width: 9),
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
              if (p.isVeg != null) ...[Padding(padding: const EdgeInsets.only(top: 2), child: _vegMark(p.isVeg!, 11)), const SizedBox(width: 5)],
              Expanded(child: txt(p.name, 12, w: w7, color: soldOut ? C.slate500 : C.slate800, maxLines: 2, height: 1.25)),
            ]),
            if (p.description.isNotEmpty) ...[
              const SizedBox(height: 1),
              txt(p.description, 10, color: C.slate400, maxLines: 1),
            ],
            const SizedBox(height: 3),
            Row(children: [
              txt('₹${fmtNum(p.price)}', 12, w: w8, font: F.mono, color: soldOut ? C.slate400 : C.slate900),
              const SizedBox(width: 5),
              Flexible(
                child: soldOut
                    ? _stockTag('SOLD OUT', C.slate100, C.slate500, 8)
                    : low
                        ? _stockTag('ONLY ${p.stock} LEFT', C.amber100, C.amber800, 8)
                        : _stockTag('IN STOCK', C.emerald50, C.emerald600, 8),
              ),
            ]),
          ]),
        ),
        const SizedBox(width: 6),
        AnimatedSwitcher(
          duration: const Duration(milliseconds: 200),
          switchInCurve: Curves.easeOutBack,
          transitionBuilder: (child, anim) => ScaleTransition(scale: Tween(begin: 0.8, end: 1.0).animate(anim), child: FadeTransition(opacity: anim, child: child)),
          child: line != null
              ? Container(
                  key: const ValueKey('stepper'),
                  padding: const EdgeInsets.all(2),
                  decoration: BoxDecoration(color: C.orange50, borderRadius: BorderRadius.circular(10)),
                  // Stacked (+ / qty / −) so it stays as narrow as the + button: the dish name and stock tag keep their room.
                  child: Column(mainAxisSize: MainAxisSize.min, children: [
                    _miniBtn('Plus', C.brand, Colors.white, () {
                      if (line!.quantity >= p.stock) {
                        showAlert(context, 'Only ${p.stock} available in stock.');
                      } else {
                        s.updateCartQuantity(p.id, 1);
                      }
                    }),
                    SizedBox(height: 18, width: 24, child: Center(child: RollingNumber(line.quantity, style: ts(12, w: w8, font: F.mono, color: C.slate900)))),
                    _miniBtn('Minus', Colors.white, C.brand, () => s.updateCartQuantity(p.id, -1)),
                  ]),
                )
              : soldOut
                  ? SizedBox(key: const ValueKey('soldout'), width: 30, child: Center(child: txt('—', 12, w: w7, color: C.slate300)))
                  : Builder(
                      key: const ValueKey('add'),
                      builder: (btn) => Tap(
                      scale: 0.88,
                      onTap: () {
                        final reason = s.addToCart(p);
                        if (reason != null) {
                          showAlert(context, reason);
                        } else {
                          flyToCart(btn, _flyArt(p));
                        }
                      },
                      child: Container(
                        width: 30, height: 30,
                        decoration: BoxDecoration(color: C.orange50, borderRadius: BorderRadius.circular(10)),
                        alignment: Alignment.center,
                        child: const LIcon('Plus', size: 15, color: C.brand, strokeWidth: 3),
                      ),
                    ),
                    ),
        ),
      ]),
    );
  }

  /// The small picture that flies to the cart: the food photo when there is one, else its emoji.
  Widget _flyArt(Product p) => foodImage(p.name, url: p.imageUrl, size: 34, radius: 10);

  Widget _miniBtn(String icon, Color bg, Color fg, VoidCallback onTap) => Tap(
        scale: 0.85,
        onTap: onTap,
        child: Container(
          width: 24, height: 24,
          decoration: BoxDecoration(
            color: bg,
            borderRadius: BorderRadius.circular(8),
            boxShadow: [BoxShadow(color: C.a(Colors.black, 0.06), blurRadius: 2, offset: const Offset(0, 1))],
          ),
          alignment: Alignment.center,
          child: LIcon(icon, size: 12, color: fg, strokeWidth: 3),
        ),
      );

  // ---------------- search results: one stall card with full-width rows ----------------

  Widget _stallSection(BuildContext context, AppState s, Stall stall, List<Product> items, bool canteenOpen) {
    final (label, dotColor, fg, bg, border) = _stallState(canteenOpen, stall.status);
    final ordering = label == 'OPEN';
    return Container(
      decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(24), boxShadow: _softShadow),
      clipBehavior: Clip.antiAlias,
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(14, 12, 14, 10),
          child: Row(children: [
            _stallArt(stall, 40),
            const SizedBox(width: 10),
            Expanded(child: txt(stall.name, 14, w: w7, font: F.display, maxLines: 1)),
            _miniStatus(label, dotColor, fg, bg, border),
          ]),
        ),
        Divider(height: 1, thickness: 1, color: C.a(C.amber100, 0.9)),
        for (var i = 0; i < items.length; i++) ...[
          if (i > 0) Padding(padding: const EdgeInsets.only(left: 64), child: Divider(height: 1, thickness: 1, color: C.a(C.slate100, 0.9))),
          AnimatedOpacity(opacity: ordering ? 1 : 0.55, duration: const Duration(milliseconds: 250), child: _compactRow(context, s, items[i])),
        ],
      ]),
    );
  }

  /// The Indian veg / non-veg mark: a square outline with a dot.
  Widget _vegMark(bool veg, [double size = 13]) {
    final c = veg ? C.emerald600 : C.rose600;
    return Container(
      width: size, height: size,
      decoration: BoxDecoration(borderRadius: BorderRadius.circular(3), border: Border.all(color: c, width: 1.3)),
      alignment: Alignment.center,
      child: dot(c, size * 0.4),
    );
  }

  Widget _stockTag(String label, Color bg, Color fg, [double size = 9]) => Container(
        padding: const EdgeInsets.symmetric(horizontal: 5, vertical: 1),
        decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(4)),
        child: txt(label, size, w: w8, color: fg, spacing: 0.3, maxLines: 1),
      );
}

// ---------------- tilted rail card ----------------

/// A stall card in the right-hand rail. Idle cards lean slightly towards the menu; the active one stands
/// straight, steps out towards the menu and gets an orange ring.
class _RailCard extends StatelessWidget {
  const _RailCard({required this.art, required this.name, required this.state, required this.active, required this.onTap});
  final Widget art; // the stall's photo (or emoji), no background
  final String name;
  final (String, Color, Color, Color, Color) state;
  final bool active;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final (label, _, fg, bg, _) = state;
    return TweenAnimationBuilder<double>(
      tween: Tween(end: active ? 1 : 0),
      duration: const Duration(milliseconds: 420),
      curve: Curves.easeOutCubic,
      builder: (_, t, child) {
        // idle: a gentle 10deg lean hinged on the right edge, scale .94 · active: upright, scale 1.03, 4 px towards the menu
        final ry = 10 * (1 - t) * math.pi / 180;
        final scale = 0.94 + 0.09 * t;
        return Opacity(
          opacity: 0.75 + 0.25 * t,
          child: Transform(
            alignment: Alignment.centerRight,
            transform: Matrix4.identity()
              ..setEntry(3, 2, 1 / 900)
              ..translateByDouble(-4 * t, 0, 0, 1)
              ..rotateY(ry)
              ..scaleByDouble(scale, scale, 1, 1),
            child: Container(
              padding: const EdgeInsets.fromLTRB(6, 10, 6, 9),
              // The selected card lifts onto a white tile with a soft shadow; the others stay flat.
              decoration: BoxDecoration(
                color: C.a(Colors.white, t),
                borderRadius: BorderRadius.circular(20),
                boxShadow: C.softShadow(0.10 * t),
              ),
              child: child,
            ),
          ),
        );
      },
      child: Tap(
        onTap: onTap,
        child: Stack(clipBehavior: Clip.none, children: [
          Column(mainAxisSize: MainAxisSize.min, children: [
            art,
            const SizedBox(height: 4),
            txt(name, 11, w: w8, color: C.slate800, align: TextAlign.center, maxLines: 2, height: 1.15),
            const SizedBox(height: 4),
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 1),
              decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(4)),
              child: txt(label, 8, w: w8, color: fg, spacing: 0.5),
            ),
          ]),
          // active indicator bar on the edge facing the menu
          Positioned(
            left: -6,
            top: 4,
            bottom: 4,
            child: AnimatedOpacity(
              opacity: active ? 1 : 0,
              duration: const Duration(milliseconds: 250),
              child: Container(width: 3, decoration: BoxDecoration(color: C.brand, borderRadius: BorderRadius.circular(2))),
            ),
          ),
        ]),
      ),
    );
  }
}

// ---------------- hero banner ----------------

class _FadeSlideIn extends StatefulWidget {
  const _FadeSlideIn({required this.child, this.delay = Duration.zero});
  final Widget child;
  final Duration delay;
  @override
  State<_FadeSlideIn> createState() => _FadeSlideInState();
}

class _FadeSlideInState extends State<_FadeSlideIn> with SingleTickerProviderStateMixin {
  late final _c = AnimationController(vsync: this, duration: const Duration(milliseconds: 380));
  late final _anim = CurvedAnimation(parent: _c, curve: const Cubic(0.16, 1, 0.3, 1));
  Timer? _start;

  @override
  void initState() {
    super.initState();
    if (widget.delay == Duration.zero) {
      _c.forward();
    } else {
      _start = Timer(widget.delay, () {
        if (mounted) _c.forward();
      });
    }
  }

  @override
  void dispose() {
    _start?.cancel();
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AnimatedBuilder(
      animation: _anim,
      builder: (_, child) {
        final v = _anim.value;
        return Opacity(
          opacity: v.clamp(0.0, 1.0),
          child: Transform.translate(offset: Offset(0, 16 * (1 - v)), child: Transform.scale(scale: 0.97 + 0.03 * v, child: child)),
        );
      },
      child: widget.child,
    );
  }
}

/// A status dot with a soft ring that keeps pulsing outwards (only while [pulse]).
class _PulseDot extends StatefulWidget {
  const _PulseDot({required this.color, required this.pulse});
  final Color color;
  final bool pulse;
  static const double size = 8;
  @override
  State<_PulseDot> createState() => _PulseDotState();
}

class _PulseDotState extends State<_PulseDot> with SingleTickerProviderStateMixin {
  late final _c = AnimationController(vsync: this, duration: const Duration(milliseconds: 1600));

  @override
  void initState() {
    super.initState();
    if (widget.pulse) _c.repeat();
  }

  @override
  void didUpdateWidget(_PulseDot old) {
    super.didUpdateWidget(old);
    if (widget.pulse && !_c.isAnimating) _c.repeat();
    if (!widget.pulse && _c.isAnimating) _c.reset();
  }

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final s = _PulseDot.size;
    return SizedBox(
      width: s, height: s,
      child: Stack(clipBehavior: Clip.none, alignment: Alignment.center, children: [
        if (widget.pulse)
          AnimatedBuilder(
            animation: _c,
            builder: (_, __) => Transform.scale(
              scale: 1 + _c.value * 1.4,
              child: Container(decoration: BoxDecoration(shape: BoxShape.circle, color: C.a(widget.color, 0.45 * (1 - _c.value)))),
            ),
          ),
        dot(widget.color, s),
      ]),
    );
  }
}

/// Gently floats its child up and down (the mockup's slow bounce).
class _Bob extends StatefulWidget {
  const _Bob({required this.child});
  final Widget child;
  @override
  State<_Bob> createState() => _BobState();
}

class _BobState extends State<_Bob> with SingleTickerProviderStateMixin {
  late final _c = AnimationController(vsync: this, duration: const Duration(milliseconds: 1500))..repeat(reverse: true);

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AnimatedBuilder(
      animation: _c,
      builder: (_, child) => Transform.translate(offset: Offset(0, -8 * Curves.easeInOut.transform(_c.value)), child: child),
      child: widget.child,
    );
  }
}

/// Floating orange "View Cart" bar shown above the bottom navigation on Home.
class FloatingCartBar extends StatelessWidget {
  const FloatingCartBar({super.key, required this.onOpenCart});
  final VoidCallback onOpenCart;
  @override
  Widget build(BuildContext context) {
    final s = AppScope.of(context);
    final count = s.cartItemCount;
    // Slides up and fades in when the first item is added, and back out when the cart empties.
    return AnimatedSwitcher(
      duration: const Duration(milliseconds: 300),
      switchInCurve: Curves.easeOutBack,
      switchOutCurve: Curves.easeInCubic,
      transitionBuilder: (child, anim) => FadeTransition(
        opacity: anim,
        child: SlideTransition(position: Tween(begin: const Offset(0, 0.6), end: Offset.zero).animate(anim), child: child),
      ),
      child: count == 0 ? const SizedBox.shrink(key: ValueKey('empty')) : KeyedSubtree(key: const ValueKey('bar'), child: _bar(context, s, count)),
    );
  }

  Widget _bar(BuildContext context, AppState s, int count) {
    final total = s.cart.fold<double>(0, (sum, l) => sum + (s.productById(l.productId)?.price ?? 0) * l.quantity);
    final current = s.canteenById(s.selectedCanteenId) ?? s.canteens.first;
    return Center(
      child: ConstrainedBox(
        // Kept clearly narrower than the dock below it.
        constraints: const BoxConstraints(maxWidth: 320),
        child: Tap(
          onTap: onOpenCart,
          child: _festive(context, Container(
            padding: const EdgeInsets.all(8),
            decoration: BoxDecoration(
              color: isChristmas(context) ? Colors.transparent : C.espresso,
              borderRadius: BorderRadius.circular(20),
              boxShadow: [BoxShadow(color: C.a(C.brand, 0.35), blurRadius: 24, offset: const Offset(0, 12), spreadRadius: -6)],
            ),
            child: Row(children: [
              Container(
                width: 36, height: 36,
                decoration: BoxDecoration(color: C.a(Colors.white, 0.2), borderRadius: BorderRadius.circular(13)),
                child: Stack(clipBehavior: Clip.none, alignment: Alignment.center, children: [
                  const LIcon('ShoppingBag', size: 17, color: Colors.white, strokeWidth: 2.2),
                  Positioned(
                    top: -5,
                    right: -5,
                    child: Container(
                      constraints: const BoxConstraints(minWidth: 18),
                      height: 18,
                      padding: const EdgeInsets.symmetric(horizontal: 4),
                      decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(9)),
                      alignment: Alignment.center,
                      child: RollingNumber(count, style: ts(10, w: w8, font: F.mono, color: C.brand)),
                    ),
                  ),
                ]),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
                  txt('${count == 1 ? '1 item' : '$count items'} · ${current.name}', 10, w: w6, color: C.orange100, maxLines: 1),
                  txt('₹${fmtNum(total)}', 15, w: w8, font: F.mono, color: Colors.white),
                ]),
              ),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(13)),
                child: Row(mainAxisSize: MainAxisSize.min, children: [
                  txt('View Cart', 12, w: w8, color: C.brand),
                  const SizedBox(width: 4),
                  const LIcon('ArrowRight', size: 14, color: C.brand, strokeWidth: 2.6),
                ]),
              ),
            ]),
          )),
        ),
      ),
    );
  }

  /// Christmas: snow falls behind the bar and Santa peeks over its top edge.
  Widget _festive(BuildContext context, Widget bar) {
    if (!isChristmas(context)) return bar;
    return Stack(clipBehavior: Clip.none, children: [
      Positioned.fill(
        child: ClipRRect(
          borderRadius: BorderRadius.circular(20),
          child: const ColoredBox(color: C.espresso, child: Snowfall(count: 9, seed: 4, speed: 0.7)),
        ),
      ),
      bar,
      const Positioned(left: 14, top: -30, child: IgnorePointer(child: Santa(height: 34))),
    ]);
  }
}
