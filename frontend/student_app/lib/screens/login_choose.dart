// LoginScreen (Sign in with Google) and ChooseCanteenScreen.
import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart' show SystemUiOverlayStyle;
import 'package:flutter_svg/flutter_svg.dart';

import '../api/api_client.dart';
import '../api/google_auth.dart';
import '../state/app_scope.dart';
import '../state/models.dart';
import '../state/terms.dart';
import '../ui/festive.dart';
import '../ui/icons.dart';
import '../ui/states.dart';
import '../ui/theme.dart';

class LoginScreen extends StatefulWidget {
  const LoginScreen({super.key, required this.onLoginSuccess});
  final VoidCallback onLoginSuccess;
  @override
  State<LoginScreen> createState() => LoginScreenState();
}

class LoginScreenState extends State<LoginScreen> {
  bool _busy = false;
  /// The student ticked "I agree to the Terms & Conditions". Sign-in stays disabled until then.
  bool _agreed = false;
  bool _loadingOptions = true;
  String? _optionsError;
  ({bool google, String? googleClientId, bool devLogin})? _options;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _loadOptions());
  }

  Future<void> _loadOptions() async {
    setState(() {
      _loadingOptions = true;
      _optionsError = null;
    });
    try {
      final o = await AppScope.read(context).loginOptions();
      if (mounted) setState(() => _options = o);
    } on ApiException catch (e) {
      if (mounted) setState(() => _optionsError = e.message);
    } finally {
      if (mounted) setState(() => _loadingOptions = false);
    }
  }

  Future<void> _run(Future<void> Function() action) async {
    if (_busy) return;
    setState(() => _busy = true);
    try {
      await action();
      widget.onLoginSuccess();
    } on GoogleAuthCancelled {
      // the student closed Google's account picker: nothing to say
    } on ApiException catch (e) {
      if (mounted) showAlert(context, e.message);
    } catch (e) {
      if (mounted) {
        showAlert(context, 'Google sign-in did not work on this phone. Check that the app is registered in Google Cloud Console (see README).');
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  void _google() {
    final clientId = _options?.googleClientId;
    if (_options?.google != true || clientId == null) {
      showAlert(context, 'Google sign-in is not set up on the server yet. Use the development login for now.');
      return;
    }
    _run(() => AppScope.read(context).signInWithGoogle(clientId));
  }

  /// Android back: nothing to go back to on this screen.
  bool handleBack() => false;

  /// The Terms & Conditions as a checklist (lib/state/terms.dart). "I agree" ticks the box.
  Future<void> _showTerms() async {
    final agree = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: Colors.white,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
        title: txt('Terms & Conditions', 18, w: w8, font: F.display),
        content: SingleChildScrollView(
          child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
            txt(termsIntro, 12, color: C.slate600),
            const SizedBox(height: 10),
            for (final point in termsPoints)
              Padding(
                padding: const EdgeInsets.only(bottom: 8),
                child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  const Padding(padding: EdgeInsets.only(top: 1), child: LIcon('CheckCircle2', size: 16, color: C.emerald600)),
                  const SizedBox(width: 8),
                  Expanded(child: txt(point, 12, color: C.slate800)),
                ]),
              ),
            txt(termsOutro, 11, color: C.slate500),
          ]),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: txt('Close', 13, w: w6, color: C.slate500)),
          TextButton(onPressed: () => Navigator.pop(ctx, true), child: txt('I agree', 13, w: w7, color: C.brand)),
        ],
      ),
    );
    if (agree == true && mounted) setState(() => _agreed = true);
  }

  Widget _termsCheckbox() => Row(crossAxisAlignment: CrossAxisAlignment.center, children: [
        SizedBox(
          width: 28,
          height: 28,
          child: Checkbox(
            value: _agreed,
            activeColor: C.brand,
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(4)),
            onChanged: _busy ? null : (v) => setState(() => _agreed = v ?? false),
          ),
        ),
        const SizedBox(width: 8),
        Expanded(
          child: Tap(
            onTap: _showTerms,
            child: Text.rich(TextSpan(style: ts(12, color: C.slate600), children: [
              const TextSpan(text: 'I agree to the '),
              TextSpan(text: 'Terms & Conditions', style: ts(12, w: w7, color: C.brand).copyWith(decoration: TextDecoration.underline)),
            ])),
          ),
        ),
      ]);

  @override
  Widget build(BuildContext context) {
    final o = _options;
    return Center(
      child: SingleChildScrollView(
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 32),
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 384),
          child: Container(
            padding: const EdgeInsets.all(24),
            decoration: card(shadow: C.softShadow(0.08)),
            child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Center(child: brandLogo(84)),
              const SizedBox(height: 12),
              txt('Welcome to Brunchy', 24, w: w8, font: F.display, align: TextAlign.center),
              const SizedBox(height: 4),
              txt('Skip the canteen queue · Order in 30 seconds', 12, color: C.slate500, align: TextAlign.center),
              const SizedBox(height: 28),
              if (_loadingOptions)
                // Sign-in options are loading: the shapes of what is coming (checkbox, Google button, hint).
                const SkeletonScope(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                    Row(children: [SkeletonBox(width: 18, height: 18, radius: 5), SizedBox(width: 10), SkeletonBox(width: 190, height: 12)]),
                    SizedBox(height: 14),
                    SkeletonBox(height: 48, radius: 16),
                    SizedBox(height: 10),
                    Center(child: SkeletonBox(width: 230, height: 10)),
                  ]),
                )
              else if (_optionsError != null) ...[
                txt(_optionsError!, 12, color: C.rose600, align: TextAlign.center),
                const SizedBox(height: 12),
                GradientButton(onTap: _loadOptions, child: txt('Try again', 12, w: w7, color: C.espresso)),
              ] else ...[
                _termsCheckbox(),
                const SizedBox(height: 14),
                // Sign in with Google (Google's button style: white, Google "G", dark text). Needs the terms ticked.
                Tap(
                  onTap: _busy || !_agreed ? null : _google,
                  child: AnimatedOpacity(
                    duration: const Duration(milliseconds: 150),
                    opacity: _agreed ? 1 : 0.45,
                    child: Container(
                    padding: const EdgeInsets.symmetric(vertical: 13, horizontal: 16),
                    decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(16), boxShadow: C.softShadow()),
                    child: Row(mainAxisAlignment: MainAxisAlignment.center, children: [
                      const _GoogleG(),
                      const SizedBox(width: 12),
                      txt(_busy ? 'Signing in...' : 'Sign in with Google', 14, w: w7, color: C.slate800),
                    ]),
                    ),
                  ),
                ),
                const SizedBox(height: 10),
                txt(
                  _agreed ? 'Use your college or personal Google account. Free, no SMS needed.' : 'Tick the box above to accept the Terms & Conditions and continue.',
                  11, color: C.slate500, align: TextAlign.center),
                if (o?.devLogin == true) ...[
                  const SizedBox(height: 20),
                  Tap(
                    onTap: _busy || !_agreed ? null : () => _run(() => AppScope.read(context).devLogin()),
                    child: Container(
                      padding: const EdgeInsets.all(12),
                      decoration: BoxDecoration(color: C.amber50, borderRadius: BorderRadius.circular(16)),
                      child: Column(children: [
                        txt('Continue as Demo Student', 12, w: w7, color: C.amber800, align: TextAlign.center),
                        const SizedBox(height: 2),
                        txt('(Development server only)', 10, color: C.amber700, align: TextAlign.center),
                      ]),
                    ),
                  ),
                ],
              ],
              const SizedBox(height: 24),
              Container(
                padding: const EdgeInsets.only(top: 16),
                decoration: const BoxDecoration(border: Border(top: BorderSide(color: C.slate100))),
                child: txt('Privacy Notice: we only use your name and email to run your orders.', 10, color: C.slate400, align: TextAlign.center),
              ),
            ]),
          ),
        ),
      ),
    );
  }
}

/// Google's official four-colour "G" (the vector from Google's sign-in button branding), at the 20 px size Google uses.
class _GoogleG extends StatelessWidget {
  const _GoogleG();
  @override
  Widget build(BuildContext context) => SvgPicture.asset('assets/brand/google_g.svg', width: 20, height: 20);
}

class ChooseCanteenScreen extends StatelessWidget {
  const ChooseCanteenScreen({super.key, required this.onCanteenChosen});
  final VoidCallback onCanteenChosen;

  Future<void> _select(BuildContext context, int canteenId) async {
    final s = AppScope.read(context);
    if (s.cart.isNotEmpty && s.productById(s.cart.first.productId)?.canteenId != canteenId) {
      if (!await showConfirm(context, 'Switching canteens will clear your current cart. Proceed?')) return;
      s.clearCart();
    }
    s.setSelectedCanteenId(canteenId);
    onCanteenChosen();
  }

  Widget _bigButton(BuildContext context, Canteen c, {required String tag, required Color tagBg, required Color tagFg, required String stalls, required String distance}) {
    final s = AppScope.of(context);
    return Tap(
      onTap: () => _select(context, c.id),
      child: Container(
        padding: const EdgeInsets.all(20),
        decoration: card(shadow: C.softShadow(0.08)),
        child: Row(children: [
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Row(children: [
                pill(tag, bg: tagBg, fg: tagFg, spacing: 0.5),
                const SizedBox(width: 8),
                // takingOrders from the server: switched on AND inside opening hours right now.
                dot(c.status == 'open' ? C.emerald500 : C.slate400),
                const SizedBox(width: 4),
                txt(c.status == 'open' ? 'OPEN' : 'CLOSED', 12, w: w6, color: c.status == 'open' ? C.emerald600 : C.slate500),
              ]),
              const SizedBox(height: 4),
              txt(c.name, 18, w: w8, font: F.display),
              const SizedBox(height: 8),
              Wrap(crossAxisAlignment: WrapCrossAlignment.center, spacing: 12, children: [
                Row(mainAxisSize: MainAxisSize.min, children: [const LIcon('Clock', size: 14, color: C.slate500), const SizedBox(width: 4), txt(c.hours, 12, color: C.slate500)]),
                txt('·', 12, color: C.slate500),
                Row(mainAxisSize: MainAxisSize.min, children: [const LIcon('Store', size: 14, color: C.slate500), const SizedBox(width: 4), txt(stalls, 12, color: C.slate500)]),
              ]),
              const SizedBox(height: 4),
              Wrap(crossAxisAlignment: WrapCrossAlignment.center, spacing: 12, children: [
                Row(mainAxisSize: MainAxisSize.min, children: [const LIcon('MapPin', size: 14, color: C.slate400), const SizedBox(width: 4), txt(distance, 12, color: C.slate500)]),
                txt('·', 12, color: C.slate500),
                Row(mainAxisSize: MainAxisSize.min, children: [const LIcon('Flame', size: 14, color: C.amber500), const SizedBox(width: 4), txt('Busy: ${s.getLiveBusyLevel(c.id)}', 12, w: w5, color: C.amber700)]),
              ]),
            ]),
          ),
          const SizedBox(width: 12),
          Container(
            width: 40, height: 40,
            decoration: BoxDecoration(color: C.orange100, borderRadius: BorderRadius.circular(16)),
            child: const Center(child: LIcon('ArrowRight', size: 20, color: C.brand)),
          ),
        ]),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final s = AppScope.of(context);
    final main = s.canteenById(1) ?? s.canteens.first;
    final advance = s.canteenById(2) ?? s.canteens[1];
    return Center(
      child: SingleChildScrollView(
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 32),
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 384),
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            brandLogo(72),
            const SizedBox(height: 12),
            txt('Choose Your Canteen', 24, w: w8, font: F.display),
            const SizedBox(height: 4),
            txt('Where would you like to pick up your food?', 12, color: C.slate600),
            const SizedBox(height: 32),
            _bigButton(context, main, tag: 'PRIMARY HUB', tagBg: C.orange100, tagFg: C.brand, stalls: '4 Stalls', distance: '250m away'),
            const SizedBox(height: 16),
            _bigButton(context, advance, tag: 'BLOCK 3', tagBg: C.slate100, tagFg: C.slate600, stalls: '2 Stalls', distance: '550m away'),
            const SizedBox(height: 24),
            txt('You can switch canteen at any time from your Profile', 11, color: C.slate400, align: TextAlign.center),
          ]),
        ),
      ),
    );
  }
}

/// Full-page "you're in" moment right after a successful login: a check pops in, a food quote, then it moves on
/// by itself after 10 s (or straight away on "Let's eat"). Fades in over the app and fades away when done.
class LoginSuccessScreen extends StatefulWidget {
  const LoginSuccessScreen({super.key, required this.name, required this.onContinue});
  final String name;
  final VoidCallback onContinue;
  @override
  State<LoginSuccessScreen> createState() => _LoginSuccessScreenState();
}

class _LoginSuccessScreenState extends State<LoginSuccessScreen> with TickerProviderStateMixin {
  static const _quotes = [
    ('Order the foods and snacks you wish for', 'Skip the queue. Just say your code at the counter.'),
    ('Hungry? Your canteen is one tap away', 'Fresh burgers, juices and hot meals, ready when you are.'),
    ('Good food, zero waiting', 'Order now and pick it up on your break.'),
    ('Craving something tasty?', "Browse today's menu and grab it while it's hot."),
  ];
  late final _intro = AnimationController(vsync: this, duration: const Duration(milliseconds: 1100))..forward();
  late final _countdown = AnimationController(vsync: this, duration: const Duration(seconds: 10))..forward();
  late final _quote = _quotes[math.Random().nextInt(_quotes.length)];
  bool _leaving = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => FocusManager.instance.primaryFocus?.unfocus());
    _countdown.addStatusListener((st) {
      if (st == AnimationStatus.completed) _leave();
    });
  }

  void _leave() {
    if (_leaving) return;
    _countdown.stop();
    setState(() => _leaving = true);
    Future.delayed(const Duration(milliseconds: 320), () {
      if (mounted) widget.onContinue();
    });
  }

  @override
  void dispose() {
    _intro.dispose();
    _countdown.dispose();
    super.dispose();
  }

  Animation<double> _step(double a, double b, [Curve curve = Curves.easeOutCubic]) =>
      CurvedAnimation(parent: _intro, curve: Interval(a, b, curve: curve));

  Widget _rise(Animation<double> a, Widget child) => AnimatedBuilder(
        animation: a,
        builder: (_, c) => Opacity(
          opacity: a.value.clamp(0.0, 1.0),
          child: Transform.translate(
            offset: Offset(0, 18 * (1 - a.value)),
            child: c,
          ),
        ),
        child: child,
      );

  @override
  Widget build(BuildContext context) {
    final first = widget.name.trim().split(' ').first;
    final pad = MediaQuery.of(context).padding;
    return IgnorePointer(
      ignoring: _leaving,
      child: AnimatedOpacity(
        opacity: _leaving ? 0 : 1,
        duration: const Duration(milliseconds: 300),
        child: Material(
          color: C.page,
          child: _festiveBackdrop(context, LayoutBuilder(
            builder: (context, box) => SingleChildScrollView(
              child: ConstrainedBox(
                constraints: BoxConstraints(minHeight: box.maxHeight),
                child: Padding(
                  padding: EdgeInsets.fromLTRB(28, pad.top + 32, 28, pad.bottom + 28),
                  child: Column(children: [
                    SizedBox(height: box.maxHeight * 0.12),
                    ScaleTransition(
                      scale: _step(0.0, 0.45, Curves.easeOutBack),
                      child: Container(
                        width: 92,
                        height: 92,
                        decoration: BoxDecoration(
                          gradient: C.brandGradientDiag,
                          shape: BoxShape.circle,
                          boxShadow: [
                            BoxShadow(
                              color: C.a(C.espresso, 0.22),
                              blurRadius: 28,
                              offset: const Offset(0, 12),
                            )
                          ],
                        ),
                        alignment: Alignment.center,
                        child: const LIcon('Check', size: 44, color: C.espresso, strokeWidth: 3),
                      ),
                    ).withChristmasFriends(isChristmas(context)),
                    const SizedBox(height: 28),
                    _rise(_step(0.2, 0.6), txt(first.isEmpty ? 'Welcome!' : 'Welcome, $first!', 26, w: w8, font: F.display, align: TextAlign.center)),
                    const SizedBox(height: 8),
                    _rise(
                      _step(0.3, 0.7),
                      Container(
                        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 5),
                        decoration: BoxDecoration(
                          color: C.emerald50,
                          borderRadius: BorderRadius.circular(99),
                          border: Border.all(color: C.emerald200),
                        ),
                        child: Row(mainAxisSize: MainAxisSize.min, children: [
                          const LIcon('ShieldCheck', size: 13, color: C.emerald600),
                          const SizedBox(width: 6),
                          txt("You've logged in successfully", 12, w: w6, color: C.emerald700),
                        ]),
                      ),
                    ),
                    const SizedBox(height: 32),
                    _rise(
                      _step(0.45, 0.9),
                      // A Tamil Nadu breakfast photo behind the welcome line (no sparkle icon).
                      Container(
                        width: double.infinity,
                        height: 160,
                        clipBehavior: Clip.antiAlias,
                        decoration: BoxDecoration(borderRadius: BorderRadius.circular(24), color: C.espresso, boxShadow: C.softShadow(0.16)),
                        child: Stack(fit: StackFit.expand, children: [
                          Image.asset('assets/brand/tamil_breakfast.jpg', fit: BoxFit.cover, filterQuality: FilterQuality.medium),
                          DecoratedBox(
                            decoration: BoxDecoration(
                              gradient: LinearGradient(
                                begin: Alignment.topCenter,
                                end: Alignment.bottomCenter,
                                colors: [C.a(C.espresso, 0.0), C.a(C.espresso, 0.35), C.a(C.espresso, 0.88)],
                                stops: const [0.25, 0.55, 1.0],
                              ),
                            ),
                          ),
                          Padding(
                            padding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
                            child: Column(mainAxisAlignment: MainAxisAlignment.end, children: [
                              txt(_quote.$1, 15, w: w7, font: F.display, align: TextAlign.center, color: Colors.white),
                              const SizedBox(height: 4),
                              txt(_quote.$2, 11.5, color: C.a(Colors.white, 0.88), align: TextAlign.center, height: 1.4),
                            ]),
                          ),
                        ]),
                      ),
                    ),
                    SizedBox(height: box.maxHeight * 0.1),
                    _rise(
                      _step(0.6, 1.0),
                      Column(children: [
                        GradientButton(
                          onTap: _leave,
                          padding: const EdgeInsets.symmetric(vertical: 15),
                          child: Row(mainAxisSize: MainAxisSize.min, children: [
                            txt("Let's eat", 14, w: w7, color: C.espresso),
                            const SizedBox(width: 8),
                            const LIcon('ArrowRight', size: 16, color: C.espresso),
                          ]),
                        ),
                        const SizedBox(height: 16),
                        SizedBox(
                          width: 96,
                          child: ClipRRect(
                            borderRadius: BorderRadius.circular(99),
                            child: AnimatedBuilder(
                              animation: _countdown,
                              builder: (_, __) => LinearProgressIndicator(
                                value: _countdown.value,
                                minHeight: 4,
                                backgroundColor: C.a(C.amber200, 0.6),
                                color: C.brand,
                              ),
                            ),
                          ),
                        ),
                        const SizedBox(height: 8),
                        AnimatedBuilder(
                          animation: _countdown,
                          builder: (_, __) => txt('Continuing in ${(10 - _countdown.value * 10).ceil()}s', 10, color: C.slate400),
                        ),
                      ]),
                    ),
                  ]),
                ),
              ),
            ),
          )),
        ),
      ),
    );
  }

  /// Christmas: light snow and stars on the page, fairy lights along the top and two trees at the bottom.
  Widget _festiveBackdrop(BuildContext context, Widget page) {
    if (!isChristmas(context)) return page;
    final pad = MediaQuery.of(context).padding;
    // This white page covers the dark festive header, whose light status-bar icons would
    // otherwise stay on and vanish against white: ask for dark icons here.
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: const SystemUiOverlayStyle(statusBarColor: Colors.transparent, statusBarIconBrightness: Brightness.dark, statusBarBrightness: Brightness.light),
      child: Stack(children: [
        const Positioned.fill(child: Snowfall(count: 40, onDark: false, stars: 8, seed: 5, speed: 0.6)),
        Positioned(left: 0, right: 0, top: pad.top, child: const StringLights(bulbs: 12)),
        Positioned(left: 20, bottom: pad.bottom + 18, child: const IgnorePointer(child: XmasTree(height: 80))),
        Positioned(right: 26, bottom: pad.bottom + 26, child: const IgnorePointer(child: XmasTree(height: 56))),
        page,
      ]),
    );
  }
}
