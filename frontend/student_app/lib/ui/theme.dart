// Colours, fonts and small building blocks matching the React app's Tailwind classes.
import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';

class C {
  // Honey & brown theme (Figma "Brunchy colors – Honey & brown"). Strictly no orange: the old names stay so
  // every screen picks up the new colours, but each now holds a white / honey yellow / brown shade.
  static const cream = Color(0xFFFFF9E8); // small warm fills (tiles, chips)
  static const page = Colors.white; // background of every page, the header and the splash
  static const brand = Color(0xFF3B2A20); // espresso brown: active states, accents
  static const brandLight = Color(0xFF6B4A35); // cocoa brown
  static const indigoBrand = Color(0xFF3B2A20);
  static const white = Colors.white;

  // Named palette.
  static const honey = Color(0xFFF6C343), honeyLight = Color(0xFFFFE9A8), honeySoft = Color(0xFFF9D877);
  static const espresso = Color(0xFF3B2A20), cocoa = Color(0xFF6B4A35), caramel = Color(0xFF8C6239), tan = Color(0xFFEADBC8);
  // Deeper "premium" shades, first used on screen 06 (Dec 2026).
  static const gold = Color(0xFFD9A63F), goldDeep = Color(0xFFB8862A), goldTint = Color(0xFFF6EBD3);
  static const ivory = Color(0xFFFBF8F3), hairline = Color(0xFFECE3D8), roast = Color(0xFF2E211A);

  static const slate900 = Color(0xFF2B201A), slate800 = Color(0xFF3B2A20), slate700 = Color(0xFF5A4636),
      slate600 = Color(0xFF6E5D50), slate500 = Color(0xFF857467), slate400 = Color(0xFFA6998D),
      slate300 = Color(0xFFCFC4B8), slate200 = Color(0xFFE8DFD3), slate100 = Color(0xFFF4EEE6), slate50 = Color(0xFFFAF7F2);
  static const amber50 = Color(0xFFFFF9E8), amber100 = Color(0xFFFFF1C7), amber200 = Color(0xFFFFE9A8), amber300 = Color(0xFFF9D877),
      amber500 = Color(0xFFF6C343), amber600 = Color(0xFF8C6239), amber700 = Color(0xFF6B4A35), amber800 = Color(0xFF5A3E2B), amber900 = Color(0xFF3B2A20);
  static const orange50 = Color(0xFFFFF9E8), orange100 = Color(0xFFFFF1C7), orange200 = Color(0xFFFFE9A8), orange500 = Color(0xFFD9A521);
  static const emerald50 = Color(0xFFECFDF5), emerald100 = Color(0xFFD1FAE5), emerald200 = Color(0xFFA7F3D0), emerald500 = Color(0xFF10B981),
      emerald600 = Color(0xFF059669), emerald700 = Color(0xFF047857), emerald800 = Color(0xFF065F46);
  static const rose50 = Color(0xFFFFF1F2), rose200 = Color(0xFFFECDD3), rose600 = Color(0xFFE11D48), rose700 = Color(0xFFBE123C);
  static const purple100 = Color(0xFFF4EEE6), purple500 = Color(0xFFC9971F), purple700 = Color(0xFF6B4A35), purple800 = Color(0xFF5A3E2B);
  static const indigo50 = Color(0xFFFFF9E8), indigo100 = Color(0xFFFFF1C7), indigo600 = Color(0xFF3B2A20);
  static const blue50 = Color(0xFFEFF6FF), blue200 = Color(0xFFBFDBFE), blue500 = Color(0xFF3B82F6), blue600 = Color(0xFF2563EB);
  static const purple50 = Color(0xFFFAF7F2), purple200 = Color(0xFFE8DFD3), purple600 = Color(0xFF8C6239);
  static const sky50 = Color(0xFFF0F9FF), sky200 = Color(0xFFBAE6FD), sky600 = Color(0xFF0284C7);
  static const emeraldBorder = Color(0xFFA7F3D0);

  // Main buttons are honey yellow with espresso text.
  static const brandGradient = LinearGradient(colors: [honey, honey]);
  static const brandGradientDiag = LinearGradient(begin: Alignment.topLeft, end: Alignment.bottomRight, colors: [honeySoft, honey]);

  /// The soft shadow that replaced card borders in the redesign.
  static List<BoxShadow> softShadow([double a = 0.06]) => [BoxShadow(color: Color.fromRGBO(43, 29, 22, a), blurRadius: 24, offset: const Offset(0, 8))];

  static Color hex(String h) => Color(int.parse('FF${h.replaceFirst('#', '')}', radix: 16));
  static Color a(Color c, double opacity) => c.withValues(alpha: opacity);
}

enum F { sans, display, mono }

/// Text in the app's single font, Poppins. The F values are kept so call sites stay the same.
TextStyle ts(double size, {FontWeight w = FontWeight.w400, Color color = C.slate900, F font = F.sans, double? spacing, double? height}) {
  final base = TextStyle(fontSize: size, fontWeight: w, color: color, letterSpacing: spacing, height: height);
  switch (font) {
    case F.display:
      return GoogleFonts.poppins(textStyle: base);
    case F.mono:
    case F.sans:
      // One font across the app (Poppins), as in the redesign.
      return GoogleFonts.poppins(textStyle: base);
  }
}

Widget txt(String s, double size, {FontWeight w = FontWeight.w400, Color color = C.slate900, F font = F.sans, double? spacing, TextAlign? align, int? maxLines, double? height}) =>
    Text(s, textAlign: align, maxLines: maxLines, overflow: maxLines != null ? TextOverflow.ellipsis : null,
        style: ts(size, w: w, color: color, font: font, spacing: spacing, height: height));

const w4 = FontWeight.w400, w5 = FontWeight.w500, w6 = FontWeight.w600, w7 = FontWeight.w700, w8 = FontWeight.w800;

/// Tappable box with a press-shrink like `active:scale-[0.98]`.
class Tap extends StatefulWidget {
  const Tap({super.key, required this.child, this.onTap, this.scale = 0.97});
  final Widget child;
  final VoidCallback? onTap;
  final double scale;
  @override
  State<Tap> createState() => _TapState();
}

class _TapState extends State<Tap> {
  bool _down = false;
  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      behavior: HitTestBehavior.opaque,
      onTap: widget.onTap,
      onTapDown: widget.onTap == null ? null : (_) => setState(() => _down = true),
      onTapUp: (_) => setState(() => _down = false),
      onTapCancel: () => setState(() => _down = false),
      child: AnimatedScale(
        scale: _down ? widget.scale : 1.0,
        // Presses in quickly, then springs back with a tiny overshoot.
        duration: Duration(milliseconds: _down ? 90 : 220),
        curve: _down ? Curves.easeOut : Curves.easeOutBack,
        child: widget.child,
      ),
    );
  }
}

/// Honey yellow button used for the main actions (espresso text on it).
class GradientButton extends StatelessWidget {
  const GradientButton({super.key, required this.child, this.onTap, this.radius = 16, this.padding = const EdgeInsets.symmetric(vertical: 14), this.shadow = true});
  final Widget child;
  final VoidCallback? onTap;
  final double radius;
  final EdgeInsets padding;
  final bool shadow;
  @override
  Widget build(BuildContext context) {
    return Tap(
      onTap: onTap,
      child: Container(
        padding: padding,
        decoration: BoxDecoration(
          gradient: C.brandGradient,
          borderRadius: BorderRadius.circular(radius),
          boxShadow: shadow ? [BoxShadow(color: C.a(C.espresso, 0.22), blurRadius: 15, offset: const Offset(0, 8))] : null,
        ),
        child: Center(child: child),
      ),
    );
  }
}

/// White rounded card with a soft shadow.
BoxDecoration card({double radius = 24, Color color = Colors.white, Color? border, double borderWidth = 1, List<BoxShadow>? shadow}) => BoxDecoration(
      color: color,
      borderRadius: BorderRadius.circular(radius),
      // Borders became soft shadows in the redesign; a border is drawn only when a caller asks for one.
      border: border == null ? null : Border.all(color: border, width: borderWidth),
      boxShadow: shadow ?? C.softShadow(),
    );

/// Small pill label (`px-2 py-0.5 rounded-md text-[10px] font-bold`).
Widget pill(String text, {required Color bg, required Color fg, double size = 10, FontWeight w = w7, double radius = 6, EdgeInsets? pad, double? spacing}) => Container(
      padding: pad ?? const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
      decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(radius)),
      child: txt(text, size, w: w, color: fg, spacing: spacing),
    );

Widget dot(Color c, [double s = 8]) => Container(width: s, height: s, decoration: BoxDecoration(color: c, shape: BoxShape.circle));

/// The bundled photo for a dish (assets/food), guessed from its name, or null when there is none
/// (then the emoji below is drawn). Used on the menu, in search results and in the cart.
String? foodPhoto(String name) {
  final n = name.toLowerCase();
  bool has(List<String> words) => words.any(n.contains);
  String a(String f) => 'assets/food/$f.jpg';
  if (has(['chicken burger'])) return a('chicken_burger');
  if (has(['veg burger', 'aloo'])) return a('veg_burger');
  if (has(['burger'])) return a('cheese_burger');
  if (has(['fries'])) return a('fries');
  if (has(['samosa'])) return a('samosa');
  if (has(['mango'])) return a('mango_juice');
  if (has(['watermelon'])) return a('watermelon_juice');
  if (has(['cold coffee', 'iced coffee', 'shake'])) return a('cold_coffee');
  if (has(['chai', 'tea'])) return a('chai');
  if (has(['egg parotta', 'kothu'])) return a('egg_parotta');
  if (has(['parotta', 'paratha'])) return a('parotta');
  if (has(['sandwich', 'grill'])) return a('sandwich');
  if (has(['dosa', 'idli', 'uttapam'])) return a('dosa');
  if (has(['thali', 'meals'])) return a('thali');
  return null;
}

/// A dish's picture: its server photo, else the bundled photo, else its emoji on a cream tile.
Widget foodImage(String name, {String? url, double size = 56, double radius = 16}) {
  final asset = foodPhoto(name);
  Widget emoji() => Container(
        width: size, height: size, color: C.cream, alignment: Alignment.center,
        child: Text(foodEmoji(name), style: TextStyle(fontSize: size * 0.5)),
      );
  final Widget img = url != null && url.isNotEmpty
      ? Image.network(url, width: size, height: size, fit: BoxFit.cover, errorBuilder: (_, __, ___) => asset != null ? Image.asset(asset, width: size, height: size, fit: BoxFit.cover) : emoji())
      : asset != null
          ? Image.asset(asset, width: size, height: size, fit: BoxFit.cover, filterQuality: FilterQuality.medium)
          : emoji();
  return ClipRRect(borderRadius: BorderRadius.circular(radius), child: SizedBox(width: size, height: size, child: img));
}

/// The emoji a dish is drawn with when there is no photo for it.
String foodEmoji(String name) {
  final n = name.toLowerCase();
  bool has(List<String> words) => words.any(n.contains);
  if (has(['burger'])) return '🍔';
  if (has(['fries'])) return '🍟';
  if (has(['samosa'])) return '🥟';
  if (has(['vada', 'bonda', 'bajji'])) return '🧆';
  if (has(['mango'])) return '🥭';
  if (has(['lime', 'lemon'])) return '🍋';
  if (has(['shake', 'smoothie', 'cold coffee', 'milk'])) return '🥤';
  if (has(['juice', 'soda', 'drink'])) return '🍹';
  if (has(['coffee', 'tea', 'chai'])) return '☕';
  if (has(['parotta', 'paratha', 'chapati', 'roti'])) return '🫓';
  if (has(['dosa', 'idli', 'uttapam'])) return '🥞';
  if (has(['biryani', 'rice', 'meals', 'thali', 'curry', 'kurma'])) return '🍛';
  if (has(['chicken', 'grill', 'kebab', 'tikka'])) return '🍗';
  if (has(['noodle'])) return '🍜';
  if (has(['puff', 'croissant', 'bun'])) return '🥐';
  if (has(['cake', 'donut', 'sweet'])) return '🍩';
  if (has(['soup'])) return '🍲';
  return '🥪';
}

/// Initials for the avatar ("Demo Student" -> "DS").
String initialsOf(String name) {
  final parts = name.trim().split(RegExp(r'\s+')).where((p) => p.isNotEmpty).toList();
  if (parts.isEmpty) return '?';
  return (parts.first[0] + (parts.length > 1 ? parts.last[0] : '')).toUpperCase();
}

/// The orange square logo tile with crossed utensils.
/// The Brunchy logo (yellow burger disc, assets/brand/logo.png) with a soft shadow.
Widget brandLogo(double size) => Container(
      width: size,
      height: size,
      decoration: BoxDecoration(
        shape: BoxShape.circle,
        boxShadow: [BoxShadow(color: C.a(C.honey, 0.35), blurRadius: size * 0.28, offset: Offset(0, size * 0.1))],
      ),
      child: Image.asset('assets/brand/logo.png', width: size, height: size, filterQuality: FilterQuality.medium),
    );

// ---------------- dialogs (the React app uses alert() / confirm()) ----------------
Future<void> showAlert(BuildContext context, String message) => showDialog<void>(
      context: context,
      builder: (c) => AlertDialog(
        content: Text(message, style: ts(14, color: C.slate800)),
        actions: [TextButton(onPressed: () => Navigator.pop(c), child: Text('OK', style: ts(14, w: w7, color: C.brand)))],
      ),
    );

Future<bool> showConfirm(BuildContext context, String message) async {
  final r = await showDialog<bool>(
    context: context,
    builder: (c) => AlertDialog(
      content: Text(message, style: ts(14, color: C.slate800)),
      actions: [
        TextButton(onPressed: () => Navigator.pop(c, false), child: Text('Cancel', style: ts(14, w: w6, color: C.slate500))),
        TextButton(onPressed: () => Navigator.pop(c, true), child: Text('OK', style: ts(14, w: w7, color: C.brand))),
      ],
    ),
  );
  return r ?? false;
}

/// A number whose digits roll like a suitcase lock: counting up, the new digit drops in from the top;
/// counting down, it rolls up from below. Only the digits that change move.
class RollingNumber extends StatefulWidget {
  const RollingNumber(this.value, {super.key, required this.style});
  final int value;
  final TextStyle style;
  @override
  State<RollingNumber> createState() => _RollingNumberState();
}

class _RollingNumberState extends State<RollingNumber> {
  bool _up = true;

  @override
  void didUpdateWidget(RollingNumber old) {
    super.didUpdateWidget(old);
    if (widget.value != old.value) _up = widget.value > old.value;
  }

  @override
  Widget build(BuildContext context) {
    final digits = '${widget.value}'.split('');
    final dir = _up ? 1.0 : -1.0;
    return ClipRect(
      child: Row(mainAxisSize: MainAxisSize.min, children: [
        // Keyed from the right, so the ones digit stays the same switcher when the number gains a digit.
        for (var i = 0; i < digits.length; i++)
          AnimatedSwitcher(
            key: ValueKey(digits.length - i),
            duration: const Duration(milliseconds: 280),
            switchInCurve: Curves.easeOutCubic,
            switchOutCurve: Curves.easeInCubic,
            transitionBuilder: (child, anim) {
              final incoming = child.key == ValueKey(digits[i]);
              // The outgoing digit plays this in reverse, so it leaves in the same direction the new one arrives.
              final from = Offset(0, incoming ? -dir : dir);
              return SlideTransition(position: Tween(begin: from, end: Offset.zero).animate(anim), child: child);
            },
            layoutBuilder: (current, previous) => Stack(alignment: Alignment.center, children: [...previous, if (current != null) current]),
            child: Text(digits[i], key: ValueKey(digits[i]), style: widget.style),
          ),
      ]),
    );
  }
}
