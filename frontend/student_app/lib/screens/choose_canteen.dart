// Screen 06: where the student eats. College canteen (pickup, from their own college only) or Mom's Kitchen
// (home-cooked, delivered, so it asks for an address). The college comes from the login email when the server
// knows the domain; otherwise the student picks it once and it is remembered.
import 'package:flutter/material.dart';

import '../api/api_client.dart';
import '../places/location.dart';
import '../state/app_scope.dart';
import '../state/models.dart';
import '../ui/icons.dart';
import '../ui/theme.dart';
import 'address_map.dart';
import 'college_sheet.dart';

class ChooseCanteenScreen extends StatefulWidget {
  const ChooseCanteenScreen({super.key, required this.onCanteenChosen});
  final VoidCallback onCanteenChosen;
  @override
  State<ChooseCanteenScreen> createState() => _ChooseCanteenScreenState();
}

class _ChooseCanteenScreenState extends State<ChooseCanteenScreen> {
  bool _momsKitchen = false;
  /// The student picked the college on this screen, so the "picked from your login" note no longer applies.
  bool _pickedHere = false;
  bool _addressesLoaded = false;
  bool _locating = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _loadCollegeName());
  }

  /// /me only carries the college id; the list gives its name.
  Future<void> _loadCollegeName() async {
    final s = AppScope.read(context);
    if (s.currentUser.collegeId == null || s.college != null) return;
    try {
      await s.findColleges();
    } on ApiException {
      // the field shows "Your college" until the next try
    }
  }

  Future<void> _pickCollege({bool useLocation = false}) async {
    final s = AppScope.read(context);
    final picked = await showCollegeSheet(context, useLocation: useLocation);
    if (picked == null || !mounted) return;
    try {
      await s.chooseCollege(picked);
      setState(() => _pickedHere = true);
    } on ApiException catch (e) {
      if (mounted) showAlert(context, e.message);
    }
  }

  Future<void> _select(Canteen c) async {
    final s = AppScope.read(context);
    if (s.cart.isNotEmpty && s.productById(s.cart.first.productId)?.canteenId != c.id) {
      if (!await showConfirm(context, 'Switching canteens will clear your current cart. Proceed?')) return;
      s.clearCart();
    }
    s.setSelectedCanteenId(c.id);
    widget.onCanteenChosen();
  }

  Future<void> _openMomsKitchen() async {
    setState(() => _momsKitchen = true);
    if (_addressesLoaded) return;
    try {
      await AppScope.read(context).loadAddresses();
      _addressesLoaded = true;
    } on ApiException catch (e) {
      if (mounted) showAlert(context, e.message);
    }
  }

  Future<void> _addAddress({required bool fromGps}) async {
    GeoPoint? start;
    if (fromGps) {
      setState(() => _locating = true);
      try {
        start = await currentPosition();
      } on LocationUnavailable catch (e) {
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(SnackBar(
            content: Text(e.message),
            action: e.openSettings ? SnackBarAction(label: 'Settings', onPressed: openLocationSettings) : null,
          ));
        }
        return;
      } catch (_) {
        if (mounted) showAlert(context, 'Could not find your location. Enter the address instead.');
        return;
      } finally {
        if (mounted) setState(() => _locating = false);
      }
    } else {
      final college = AppScope.read(context).college;
      if (college?.latitude != null && college?.longitude != null) start = (lat: college!.latitude!, lng: college.longitude!);
    }
    if (!mounted) return;
    await Navigator.of(context).push(MaterialPageRoute<bool>(builder: (_) => AddressMapScreen(start: start)));
  }

  @override
  Widget build(BuildContext context) {
    return Align(
      alignment: Alignment.topCenter,
      child: SingleChildScrollView(
        padding: const EdgeInsets.fromLTRB(16, 24, 16, 32),
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 384),
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            txt('Where are you eating today?', 22, w: w8, font: F.display, spacing: -0.3),
            const SizedBox(height: 4),
            txt('Pick up from your college canteen, or get home food delivered.', 12, color: C.slate600),
            const SizedBox(height: 16),
            _tabs(),
            const SizedBox(height: 16),
            AnimatedSwitcher(
              duration: const Duration(milliseconds: 200),
              child: _momsKitchen ? _momsKitchenTab() : _canteenTab(),
            ),
          ]),
        ),
      ),
    );
  }

  Widget _tabs() => Container(
        padding: const EdgeInsets.all(4),
        decoration: BoxDecoration(color: C.slate100, borderRadius: BorderRadius.circular(16)),
        child: Row(children: [
          Expanded(child: _tab('GraduationCap', 'College canteen', !_momsKitchen, () => setState(() => _momsKitchen = false))),
          const SizedBox(width: 4),
          Expanded(child: _tab('Home', "Mom's Kitchen", _momsKitchen, _openMomsKitchen)),
        ]),
      );

  Widget _tab(String icon, String label, bool on, VoidCallback onTap) => Tap(
        onTap: onTap,
        child: AnimatedContainer(
          duration: const Duration(milliseconds: 180),
          padding: const EdgeInsets.symmetric(vertical: 10),
          decoration: BoxDecoration(
            color: on ? Colors.white : Colors.transparent,
            borderRadius: BorderRadius.circular(12),
            boxShadow: on ? [BoxShadow(color: C.a(C.espresso, 0.1), blurRadius: 8, offset: const Offset(0, 2))] : null,
          ),
          child: Row(mainAxisAlignment: MainAxisAlignment.center, children: [
            LIcon(icon, size: 16, color: on ? C.espresso : C.slate500),
            const SizedBox(width: 6),
            txt(label, 12, w: on ? w6 : w5, color: on ? C.espresso : C.slate500),
          ]),
        ),
      );

  // ---------------------------------------------------------------- college canteen

  Widget _canteenTab() {
    final s = AppScope.of(context);
    final hasCollege = s.currentUser.collegeId != null;
    final canteens = s.collegeCanteens;
    final open = canteens.where((c) => c.status == 'open').length;
    final domain = s.currentUser.phone.contains('@') ? s.currentUser.phone.split('@').last : null;
    return Column(key: const ValueKey('canteens'), crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      _collegeField(hasCollege ? (s.college?.name ?? 'Your college') : null),
      if (hasCollege && !_pickedHere && domain != null) ...[
        const SizedBox(height: 10),
        Align(
          alignment: Alignment.centerLeft,
          child: Container(
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
            decoration: BoxDecoration(color: C.emerald50, borderRadius: BorderRadius.circular(10)),
            child: Row(mainAxisSize: MainAxisSize.min, children: [
              const LIcon('ShieldCheck', size: 14, color: C.emerald700),
              const SizedBox(width: 6),
              txt('Picked from your @$domain login', 10, w: w5, color: C.emerald700),
            ]),
          ),
        ),
      ],
      const SizedBox(height: 16),
      if (!hasCollege) ..._noCollege() else ...[
        Row(children: [
          Expanded(child: txt('Canteens here', 13, w: w6)),
          txt('$open open', 11, color: C.slate500),
        ]),
        const SizedBox(height: 12),
        if (canteens.isEmpty)
          txt('No canteens at this college yet.', 12, color: C.slate500, align: TextAlign.center)
        else
          for (final c in canteens) ...[_canteenCard(c), const SizedBox(height: 16)],
        txt('You can change your college or canteen any time from Profile', 10, color: C.slate400, align: TextAlign.center),
      ],
    ]);
  }

  Widget _collegeField(String? name) => Tap(
        onTap: _pickCollege,
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
          decoration: BoxDecoration(
            color: name == null ? C.honeyLight : Colors.white,
            borderRadius: BorderRadius.circular(16),
            border: Border.all(color: name == null ? C.honey : C.slate200, width: 1.5),
          ),
          child: Row(children: [
            Container(
              width: 40,
              height: 40,
              decoration: BoxDecoration(color: name == null ? Colors.white : C.honeyLight, borderRadius: BorderRadius.circular(12)),
              alignment: Alignment.center,
              child: const LIcon('GraduationCap', size: 20, color: C.espresso),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                txt('Your college', 10, color: C.slate500),
                txt(name ?? 'Select your college', 14, w: name == null ? w5 : w6, color: name == null ? C.slate600 : C.slate900, maxLines: 1),
              ]),
            ),
            if (name != null) ...[txt('Change', 12, w: w6, color: C.espresso), const SizedBox(width: 2)],
            const LIcon('ChevronDown', size: 16, color: C.espresso),
          ]),
        ),
      );

  List<Widget> _noCollege() => [
        const SizedBox(height: 20),
        Center(
          child: Container(
            width: 96,
            height: 96,
            decoration: BoxDecoration(color: C.honeyLight, borderRadius: BorderRadius.circular(30)),
            alignment: Alignment.center,
            child: const LIcon('GraduationCap', size: 44, color: C.espresso),
          ),
        ),
        const SizedBox(height: 12),
        txt('Which college are you at?', 16, w: w6, align: TextAlign.center),
        const SizedBox(height: 6),
        txt("We couldn't match your college from your login. Pick it once and we'll remember it.", 11, color: C.slate600, align: TextAlign.center),
        const SizedBox(height: 24),
        GradientButton(
          onTap: () => _pickCollege(useLocation: true),
          padding: const EdgeInsets.symmetric(vertical: 15),
          child: Row(mainAxisSize: MainAxisSize.min, children: [
            const LIcon('MapPin', size: 18, color: C.espresso),
            const SizedBox(width: 8),
            txt('Use my location', 14, w: w6, color: C.espresso),
          ]),
        ),
        const SizedBox(height: 12),
        _outlineButton('Search', 'Search by college name', () => _pickCollege()),
        const SizedBox(height: 12),
        txt("We only use your location to find the nearest college. It's never shared.", 9, color: C.slate400, align: TextAlign.center),
      ];

  Widget _canteenCard(Canteen c) {
    final s = AppScope.of(context);
    final open = c.status == 'open';
    return Tap(
      onTap: () => _select(c),
      child: Container(
        padding: const EdgeInsets.all(20),
        decoration: card(shadow: C.softShadow(0.08)),
        child: Row(children: [
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Row(children: [
                if (c.location.isNotEmpty) ...[
                  Flexible(child: pill(c.location.toUpperCase(), bg: C.honeyLight, fg: C.brand, spacing: 0.5)),
                  const SizedBox(width: 8),
                ],
                dot(open ? C.emerald500 : C.slate400),
                const SizedBox(width: 4),
                txt(open ? 'OPEN' : 'CLOSED', 12, w: w6, color: open ? C.emerald600 : C.slate500),
              ]),
              const SizedBox(height: 4),
              txt(c.name, 18, w: w8, font: F.display),
              const SizedBox(height: 8),
              Wrap(crossAxisAlignment: WrapCrossAlignment.center, spacing: 12, children: [
                Row(mainAxisSize: MainAxisSize.min, children: [const LIcon('Clock', size: 14, color: C.slate500), const SizedBox(width: 4), txt(c.hours, 12, color: C.slate500)]),
                txt('·', 12, color: C.slate500),
                Row(mainAxisSize: MainAxisSize.min, children: [
                  const LIcon('Flame', size: 14, color: C.amber500),
                  const SizedBox(width: 4),
                  txt('Busy: ${s.getLiveBusyLevel(c.id)}', 12, w: w5, color: C.amber700),
                ]),
              ]),
            ]),
          ),
          const SizedBox(width: 12),
          Container(
            width: 40,
            height: 40,
            decoration: BoxDecoration(color: C.honeyLight, borderRadius: BorderRadius.circular(16)),
            child: const Center(child: LIcon('ArrowRight', size: 20, color: C.brand)),
          ),
        ]),
      ),
    );
  }

  // ---------------------------------------------------------------- Mom's Kitchen

  Widget _momsKitchenTab() {
    final addresses = AppScope.of(context).addresses;
    return Column(key: const ValueKey('moms-kitchen'), crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      const SizedBox(height: 12),
      Center(child: Image.asset('assets/services/moms_kitchen.png', width: 140, height: 140)),
      const SizedBox(height: 10),
      txt('Home-cooked food, delivered', 17, w: w6, align: TextAlign.center),
      const SizedBox(height: 6),
      txt(
        addresses.isEmpty
            ? "Tell us where to deliver and we'll show home kitchens near you."
            : "Home kitchens are coming to your area soon. We'll let you know when the first one opens.",
        11,
        color: C.slate600,
        align: TextAlign.center,
      ),
      const SizedBox(height: 20),
      if (addresses.isNotEmpty) ...[
        txt('Delivering to', 13, w: w6),
        const SizedBox(height: 10),
        _addressCard(addresses.first),
        const SizedBox(height: 16),
        _outlineButton('Plus', 'Add another address', () => _addAddress(fromGps: false)),
      ] else ...[
        GradientButton(
          onTap: _locating ? null : () => _addAddress(fromGps: true),
          padding: const EdgeInsets.symmetric(vertical: 15),
          child: _locating
              ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2, color: C.espresso))
              : Row(mainAxisSize: MainAxisSize.min, children: [
                  const LIcon('MapPin', size: 18, color: C.espresso),
                  const SizedBox(width: 8),
                  txt('Use my current location', 14, w: w6, color: C.espresso),
                ]),
        ),
        const SizedBox(height: 12),
        _outlineButton('Plus', 'Enter address manually', () => _addAddress(fromGps: false)),
      ],
      const SizedBox(height: 14),
      Container(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
        decoration: BoxDecoration(color: C.slate50, borderRadius: BorderRadius.circular(12)),
        child: Row(children: [
          const LIcon('Info', size: 16, color: C.slate600),
          const SizedBox(width: 8),
          Expanded(child: txt("Only Mom's Kitchen needs an address. College canteens stay pickup, no address.", 10, color: C.slate600)),
        ]),
      ),
    ]);
  }

  Widget _addressCard(DeliveryAddress a) => Container(
        padding: const EdgeInsets.all(14),
        decoration: card(radius: 18, shadow: C.softShadow(0.08)),
        child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Container(
            width: 36,
            height: 36,
            decoration: BoxDecoration(color: C.honeyLight, borderRadius: BorderRadius.circular(11)),
            alignment: Alignment.center,
            child: const LIcon('MapPin', size: 18, color: C.espresso),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              txt('${a.label[0].toUpperCase()}${a.label.substring(1)}', 13, w: w6),
              const SizedBox(height: 2),
              txt(a.oneLine, 11, color: C.slate500, height: 1.4),
            ]),
          ),
        ]),
      );

  Widget _outlineButton(String icon, String label, VoidCallback onTap) => Tap(
        onTap: onTap,
        child: Container(
          padding: const EdgeInsets.symmetric(vertical: 14),
          decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(16), border: Border.all(color: C.slate200, width: 1.5)),
          child: Row(mainAxisAlignment: MainAxisAlignment.center, children: [
            LIcon(icon, size: 18, color: C.espresso),
            const SizedBox(width: 8),
            txt(label, 14, w: w6, color: C.espresso),
          ]),
        ),
      );
}
