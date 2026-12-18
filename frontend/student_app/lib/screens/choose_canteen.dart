// Screen 06: one-time setup after login. The student confirms their college (filled in from the login email when
// the server knows the domain) and picks Canteen food or Mom's Kitchen. Home opens on that choice, and its small
// canteen button switches canteen later.
import 'package:flutter/material.dart';

import '../api/api_client.dart';
import '../state/app_scope.dart';
import '../ui/icons.dart';
import '../ui/theme.dart';
import 'college_sheet.dart';

class ChooseCanteenScreen extends StatefulWidget {
  const ChooseCanteenScreen({super.key, required this.onCanteenChosen});
  final VoidCallback onCanteenChosen;
  @override
  State<ChooseCanteenScreen> createState() => _ChooseCanteenScreenState();
}

class _ChooseCanteenScreenState extends State<ChooseCanteenScreen> {
  String _choice = 'canteen';
  /// The student picked the college on this screen, so the "picked from your login" note no longer applies.
  bool _pickedHere = false;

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

  Future<void> _pickCollege() async {
    final s = AppScope.read(context);
    final picked = await showCollegeSheet(context);
    if (picked == null || !mounted) return;
    try {
      await s.chooseCollege(picked);
      setState(() => _pickedHere = true);
    } on ApiException catch (e) {
      if (mounted) showAlert(context, e.message);
    }
  }

  void _continue() {
    final s = AppScope.read(context);
    if (_choice == 'canteen' && s.currentUser.collegeId == null) {
      _pickCollege();
      return;
    }
    s.finishSetup(_choice);
    widget.onCanteenChosen();
  }

  @override
  Widget build(BuildContext context) {
    final s = AppScope.of(context);
    final hasCollege = s.currentUser.collegeId != null;
    final domain = s.currentUser.phone.contains('@') ? s.currentUser.phone.split('@').last : null;
    return ColoredBox(
      color: C.ivory,
      child: Column(children: [
        Expanded(
          child: SingleChildScrollView(
            padding: const EdgeInsets.fromLTRB(22, 24, 22, 24),
            child: Center(
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 384),
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  txt('ONE-TIME SETUP', 10, w: w6, color: C.goldDeep, spacing: 1.6),
                  const SizedBox(height: 6),
                  txt("Let's set you up", 24, w: w6, color: C.slate900, spacing: -0.6),
                  const SizedBox(height: 6),
                  txt('Two quick picks. You can change both later.', 12, color: C.slate500),
                  _question('1 · YOUR COLLEGE'),
                  _collegeField(hasCollege ? (s.college?.name ?? 'Your college') : null),
                  if (hasCollege && !_pickedHere && domain != null) ...[
                    const SizedBox(height: 8),
                    Row(children: [
                      const LIcon('Check', size: 13, color: C.emerald600, strokeWidth: 2.4),
                      const SizedBox(width: 5),
                      Expanded(child: txt('Picked from your @$domain login', 11, color: C.slate500, maxLines: 1)),
                    ]),
                  ],
                  _question('2 · WHAT DO YOU WANT TO EAT?'),
                  IntrinsicHeight(
                    child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                      Expanded(child: _option('canteen', 'Canteen food', 'Order ahead, pick up at your college canteen', 'assets/services/canteen.png')),
                      const SizedBox(width: 12),
                      Expanded(child: _option('moms_kitchen', "Mom's Kitchen", 'Home-cooked food, delivered to you', 'assets/services/moms_kitchen.png')),
                    ]),
                  ),
                ]),
              ),
            ),
          ),
        ),
        Padding(
          padding: const EdgeInsets.fromLTRB(22, 0, 22, 24),
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 384),
            child: Tap(
              onTap: _continue,
              child: Container(
                width: double.infinity,
                padding: const EdgeInsets.symmetric(vertical: 17),
                decoration: BoxDecoration(color: C.roast, borderRadius: BorderRadius.circular(18)),
                child: Row(mainAxisAlignment: MainAxisAlignment.center, children: [
                  txt(_choice == 'canteen' && !hasCollege ? 'Choose your college' : 'Continue', 15, w: w6, color: C.goldTint),
                  const SizedBox(width: 8),
                  const LIcon('ArrowRight', size: 17, color: C.gold, strokeWidth: 2.2),
                ]),
              ),
            ),
          ),
        ),
      ]),
    );
  }

  Widget _question(String label) => Padding(
        padding: const EdgeInsets.only(top: 26, bottom: 10),
        child: txt(label, 10.5, w: w6, color: C.slate500, spacing: 1.4),
      );

  Widget _collegeField(String? name) => Tap(
        onTap: _pickCollege,
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
          decoration: BoxDecoration(
            color: Colors.white,
            borderRadius: BorderRadius.circular(16),
            border: Border.all(color: name == null ? C.gold : C.hairline, width: name == null ? 1.5 : 1),
          ),
          child: Row(children: [
            Container(
              width: 36,
              height: 36,
              decoration: BoxDecoration(color: C.goldTint, borderRadius: BorderRadius.circular(11)),
              alignment: Alignment.center,
              child: const LIcon('GraduationCap', size: 18, color: C.goldDeep),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                txt('College', 10.5, color: C.slate500),
                txt(name ?? 'Select your college', 14, w: w6, color: name == null ? C.slate500 : C.slate900, maxLines: 1),
              ]),
            ),
            txt(name == null ? 'Choose' : 'Change', 12, w: w6, color: C.goldDeep),
          ]),
        ),
      );

  Widget _option(String value, String title, String line, String image) {
    final on = _choice == value;
    return Tap(
      onTap: () => setState(() => _choice = value),
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 180),
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(20),
          border: Border.all(color: on ? C.gold : C.hairline, width: on ? 2 : 1),
          boxShadow: on ? [BoxShadow(color: C.a(C.goldDeep, 0.18), blurRadius: 18, offset: const Offset(0, 8))] : null,
        ),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Stack(children: [
            Container(
              height: 96,
              decoration: BoxDecoration(color: C.goldTint, borderRadius: BorderRadius.circular(14)),
              alignment: Alignment.center,
              child: Image.asset(image, height: 80, filterQuality: FilterQuality.medium),
            ),
            Positioned(
              top: 6,
              right: 6,
              child: AnimatedContainer(
                duration: const Duration(milliseconds: 180),
                width: 22,
                height: 22,
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  color: on ? C.roast : Colors.white,
                  border: on ? null : Border.all(color: C.slate300, width: 1.5),
                ),
                alignment: Alignment.center,
                child: on ? const LIcon('Check', size: 12, color: C.gold, strokeWidth: 3) : null,
              ),
            ),
          ]),
          const SizedBox(height: 12),
          txt(title, 14, w: w6, color: C.slate900),
          const SizedBox(height: 2),
          txt(line, 11, color: C.slate500, height: 1.4),
        ]),
      ),
    );
  }
}
