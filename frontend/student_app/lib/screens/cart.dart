// CartScreen.tsx
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../state/app_scope.dart';
import '../state/app_state.dart';
import '../state/models.dart';
import '../ui/ad_slot.dart';
import '../ui/festive.dart';
import '../ui/icons.dart';
import '../ui/playful.dart';
import '../ui/states.dart';
import '../ui/theme.dart';

/// The three pickup times as a wallet-style card stack: the other two show their title strip on top, the chosen
/// card sits in front, fully open. Tapping a strip slides that card to the front.
class _BreakSlotStack extends StatelessWidget {
  const _BreakSlotStack({required this.selected, required this.onSelect});
  final String selected;
  final ValueChanged<String> onSelect;

  static const _strip = 52.0; // visible part of a card behind
  static const _full = 116.0; // height of every card
  static const _slots = [
    // id, title, line, icon, gradient
    ('now', 'Now', 'Cook immediately', 'Flame', [C.honeySoft, C.honey]),
    ('15_min_break', '15-min Break', 'Ready for short break', 'Clock', [C.caramel, C.cocoa]),
    ('1_hour_break', '1-Hour Break', 'Ready for lunch time', 'UtensilsCrossed', [C.cocoa, C.espresso]),
  ];

  @override
  Widget build(BuildContext context) {
    final front = _slots.indexWhere((x) => x.$1 == selected);
    // Back cards first (painted first), the chosen card last so it sits in front.
    final order = [for (var i = 0; i < _slots.length; i++) if (i != front) i, if (front >= 0) front];
    return SizedBox(
      height: _strip * (_slots.length - 1) + _full,
      child: Stack(children: [
        for (var pos = 0; pos < order.length; pos++)
          AnimatedPositioned(
            key: ValueKey(_slots[order[pos]].$1),
            duration: const Duration(milliseconds: 420),
            curve: Curves.easeOutCubic,
            top: pos * _strip,
            // cards further back are a little narrower, which reads as depth
            left: (order.length - 1 - pos) * 7.0,
            right: (order.length - 1 - pos) * 7.0,
            height: _full,
            child: _card(_slots[order[pos]], order[pos] == front, isChristmas(context)),
          ),
      ]),
    );
  }

  Widget _card((String, String, String, String, List<Color>) slot, bool isFront, bool xmas) {
    final (id, title, line, icon, colors) = slot;
    // Brown text on the honey card, white on the brown ones.
    final fg = colors.first.computeLuminance() > 0.5 ? C.espresso : Colors.white;
    return Tap(
      scale: isFront ? 1 : 0.98,
      onTap: () => onSelect(id),
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 300),
        padding: const EdgeInsets.fromLTRB(16, 13, 14, 12),
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(22),
          gradient: LinearGradient(begin: Alignment.topLeft, end: Alignment.bottomRight, colors: colors),
          boxShadow: [BoxShadow(color: C.a(Colors.black, isFront ? 0.18 : 0.12), blurRadius: 18, offset: const Offset(0, -4), spreadRadius: -6)],
        ),
        clipBehavior: Clip.antiAlias,
        child: Stack(clipBehavior: Clip.none, children: [
          // Christmas: a few snowflakes drift over the chosen card.
          if (xmas && isFront) const Positioned.fill(child: Snowfall(count: 12, seed: 13, speed: 0.6)),
          // large faint icon in the corner of the front card
          Positioned(right: -6, bottom: -18, child: Opacity(opacity: isFront ? 0.14 : 0, child: LIcon(icon, size: 84, color: fg, strokeWidth: 1.6))),
          Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(children: [
              Container(
                width: 28, height: 28,
                decoration: BoxDecoration(color: C.a(fg, 0.2), borderRadius: BorderRadius.circular(9)),
                alignment: Alignment.center,
                child: LIcon(icon, size: 15, color: fg, strokeWidth: 2.3),
              ),
              const SizedBox(width: 10),
              Expanded(child: txt(title, 14, w: w7, color: fg, font: F.display)),
              AnimatedSwitcher(
                duration: const Duration(milliseconds: 220),
                child: isFront
                    ? Container(
                        key: const ValueKey('on'),
                        width: 22, height: 22,
                        decoration: BoxDecoration(color: fg == Colors.white ? Colors.white : C.espresso, shape: BoxShape.circle),
                        alignment: Alignment.center,
                        child: LIcon('Check', size: 13, color: fg == Colors.white ? colors.last : C.honey, strokeWidth: 3),
                      )
                    : KeyedSubtree(key: const ValueKey('off'), child: txt(line, 10, w: w5, color: C.a(fg, 0.8))),
              ),
            ]),
            const Spacer(),
            AnimatedOpacity(
              opacity: isFront ? 1 : 0,
              duration: const Duration(milliseconds: 250),
              child: Row(crossAxisAlignment: CrossAxisAlignment.end, children: [
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
                    txt('PICKUP', 9, w: w7, color: C.a(fg, 0.65), spacing: 1.4),
                    const SizedBox(height: 2),
                    txt(line, 15, w: w7, color: fg),
                  ]),
                ),
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                  decoration: BoxDecoration(color: C.a(fg, 0.18), borderRadius: BorderRadius.circular(99)),
                  child: txt('SELECTED', 9, w: w8, color: fg, spacing: 0.8),
                ),
              ]),
            ),
          ]),
        ]),
      ),
    );
  }
}

class CartScreen extends StatelessWidget {
  const CartScreen({super.key, required this.onBackToMenu, required this.onProceedToPay});
  final VoidCallback onBackToMenu;
  final VoidCallback onProceedToPay;

  /// White cards with no amber outline — depth comes from a soft shadow instead.
  BoxDecoration get _card => BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(24),
        boxShadow: [
          BoxShadow(color: C.a(Colors.black, 0.08), blurRadius: 14, offset: const Offset(0, 4)),
          BoxShadow(color: C.a(C.orange500, 0.05), blurRadius: 6, offset: const Offset(0, 2)),
        ],
      );

  @override
  Widget build(BuildContext context) {
    final s = AppScope.of(context);
    // Group cart items by stall
    final groups = <int, List<CartLine>>{};
    for (final l in s.cart) {
      final p = s.productById(l.productId);
      if (p != null) groups.putIfAbsent(p.stallId, () => []).add(l);
    }
    double subtotal = 0;
    groups.forEach((stallId, lines) {
      final sub = lines.fold<double>(0, (a, l) => a + s.productById(l.productId)!.price * l.quantity);
      subtotal += sub;
    });
    // Same rule as the server (which decides the real amounts): items + platform fee % + convenience fee %,
    // or items only while the student still has free first orders.
    final free = s.nextOrderFree;
    double fee(double pct) => free ? 0 : (subtotal * pct).round() / 100;
    final platformFee = fee(s.platformFeePercent);
    final convenienceFee = fee(s.convenienceFeePercent);
    final grandTotal = subtotal + platformFee + convenienceFee;

    Future<void> checkout() async {
      final res = await s.startCheckout();
      if (!context.mounted) return;
      if (res.success) {
        onProceedToPay();
      } else if (!res.shortage && res.message != null) {
        showAlert(context, res.message!);
      }
    }

    return SingleChildScrollView(
      padding: const EdgeInsets.fromLTRB(16, 12, 16, 112),
      child: Center(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 416),
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            // Header
            Container(
              padding: const EdgeInsets.only(bottom: 12),
              margin: const EdgeInsets.only(bottom: 16),
              child: Row(children: [
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    txt('My Cart', 20, w: w7, font: F.display),
                    const SizedBox(height: 2),
                    txt('${s.cartCanteen?.name ?? 'Canteen'} · ${s.cart.length} item${s.cart.length == 1 ? '' : 's'}', 12, color: C.slate500),
                  ]),
                ),
                if (s.christmasTheme) const Padding(padding: EdgeInsets.only(right: 14), child: Santa(height: 46)),
                if (s.cart.isNotEmpty)
                  Tap(
                    onTap: s.clearCart,
                    child: Row(children: [const LIcon('Trash2', size: 14, color: C.slate400), const SizedBox(width: 4), txt('Clear', 12, color: C.slate400)]),
                  ),
              ]),
            ),
            if (s.cart.isEmpty)
              FriendlyEmpty(
                icon: 'ShoppingBag',
                art: const PlayfulArt(ArtKind.tiffin),
                title: 'Your tiffin is empty',
                line: "Nothing packed yet. Pick something tasty from a stall and we'll fill it up.",
                buttonLabel: 'Browse Menu',
                onButton: onBackToMenu,
                padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 32),
              )
            else ...[
              // Pre-order pickup time: a stack of cards, the chosen one in front
              Padding(
                padding: const EdgeInsets.only(left: 4, bottom: 10),
                child: Row(children: [
                  const LIcon('Clock', size: 15, color: C.brand, strokeWidth: 2.4),
                  const SizedBox(width: 6),
                  Expanded(child: txt('Pre-order for a break', 13, w: w7, font: F.display)),
                  txt('Tap a card', 10, w: w5, color: C.slate400),
                ]),
              ),
              _BreakSlotStack(selected: s.pickupSlot, onSelect: s.setPickupSlot),
              const SizedBox(height: 20),
              if (kShowAds) ...[
                const AdShowcase(),
                const SizedBox(height: 20),
              ],
              _itemsCard(s, groups),
              const SizedBox(height: 16),
              // Bill breakdown
              Container(
                padding: const EdgeInsets.all(16),
                decoration: _card,
                child: Column(children: [
                  _row(txt('Item Total', 12, color: C.slate600), txt('₹${fmtNum(subtotal)}', 12, w: w5, font: F.mono)),
                  const SizedBox(height: 8),
                  _row(
                    txt('Platform fee (${fmtPct(s.platformFeePercent)}%)', 12, color: C.slate600),
                    txt(free ? 'FREE' : '₹${platformFee.toStringAsFixed(2)}', 12, w: w5, font: F.mono, color: free ? C.emerald600 : C.slate800),
                  ),
                  const SizedBox(height: 8),
                  _row(
                    txt('Convenience fee (${fmtPct(s.convenienceFeePercent)}%)', 12, color: C.slate600),
                    txt(free ? 'FREE' : '₹${convenienceFee.toStringAsFixed(2)}', 12, w: w5, font: F.mono, color: free ? C.emerald600 : C.slate800),
                  ),
                  if (free) ...[
                    const SizedBox(height: 8),
                    Container(
                      width: double.infinity,
                      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                      decoration: BoxDecoration(color: C.emerald50, borderRadius: BorderRadius.circular(8)),
                      child: txt(
                        s.freeOrdersLeft == 1
                            ? 'Welcome offer: no fees on this order (your last free order).'
                            : 'Welcome offer: no fees on your first ${s.freeOrdersPerStudent} orders (${s.freeOrdersLeft} left).',
                        11, w: w6, color: C.emerald700),
                    ),
                  ],
                  Container(
                    margin: const EdgeInsets.only(top: 8),
                    padding: const EdgeInsets.only(top: 8),
                    decoration: const BoxDecoration(border: Border(top: BorderSide(color: C.slate100))),
                    child: _row(txt('To Pay', 14, w: w7), txt('₹${fmtNum(grandTotal)}', 18, w: w7, font: F.mono, color: C.brand)),
                  ),
                ]),
              ),
              const SizedBox(height: 16),
              GradientButton(
                onTap: checkout,
                padding: const EdgeInsets.symmetric(vertical: 16),
                child: Row(mainAxisSize: MainAxisSize.min, children: [
                  txt('Pay ₹${fmtNum(grandTotal)}', 14, w: w7, color: C.espresso),
                  const SizedBox(width: 8),
                  const LIcon('ArrowRight', size: 16, color: C.espresso),
                ]),
              ),
            ],
          ]),
        ),
      ),
    );
  }

  Widget _row(Widget a, Widget b) => Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [a, b]);

  /// Every item in one card, a divider under each. Items stay grouped by stall, and each row names its stall,
  /// because every stall still gives its own bill and 3-digit code.
  Widget _itemsCard(AppState s, Map<int, List<CartLine>> groups) {
    final rows = [for (final e in groups.entries) for (final l in e.value) (s.stallById(e.key)!, l)];
    return Container(
      padding: const EdgeInsets.fromLTRB(16, 14, 16, 6),
      decoration: _card,
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Row(children: [
          Expanded(child: txt('Items', 13, w: w7, font: F.display)),
          pill('Separate bill & code per stall', bg: C.orange100, fg: C.brand, radius: 99),
        ]),
        const SizedBox(height: 4),
        for (var i = 0; i < rows.length; i++) ...[
          _itemRow(s, rows[i].$1, rows[i].$2, divider: false),
          TextFormField(
            key: ValueKey('kitchen-note-${rows[i].$2.productId}'),
            initialValue: rows[i].$2.note,
            maxLength: 200,
            inputFormatters: [TextInputFormatter.withFunction((oldValue, newValue) => newValue.text.length <= 200 ? newValue : oldValue)],
            minLines: 1,
            maxLines: 2,
            style: ts(12, color: C.slate800),
            // Same look as the Customer Care message box: soft fill, rounded, the app's own fonts.
            decoration: InputDecoration(
              isDense: true,
              hintText: 'Note for the kitchen (e.g. less spicy)',
              hintStyle: ts(12, color: C.slate400),
              counterStyle: ts(10, color: C.slate400),
              filled: true,
              fillColor: C.slate50,
              contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
              prefixIcon: const Padding(
                padding: EdgeInsets.only(left: 12, right: 8),
                child: LIcon('MessageSquare', size: 14, color: C.slate400, strokeWidth: 2.2),
              ),
              prefixIconConstraints: const BoxConstraints(minWidth: 34),
              enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(16), borderSide: const BorderSide(color: C.slate200)),
              focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(16), borderSide: const BorderSide(color: C.brand, width: 1.4)),
            ),
            onChanged: (value) => s.updateCartNote(rows[i].$2.productId, value),
          ),
          if (i < rows.length - 1) const Divider(),
        ],
      ]),
    );
  }

  Widget _itemRow(AppState s, Stall stall, CartLine l, {required bool divider}) {
    final p = s.productById(l.productId)!;
    return Container(
      padding: const EdgeInsets.symmetric(vertical: 10),
      decoration: BoxDecoration(border: divider ? const Border(bottom: BorderSide(color: C.slate100)) : null),
      child: Row(children: [
        foodImage(p.name, url: p.imageUrl, size: 44, radius: 12),
        const SizedBox(width: 10),
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            txt(p.name, 12, w: w6, maxLines: 1),
            const SizedBox(height: 2),
            Row(children: [
              dot(C.caramel, 6),
              const SizedBox(width: 4),
              Flexible(child: txt(stall.name, 10, color: C.slate500, maxLines: 1)),
            ]),
          ]),
        ),
        const SizedBox(width: 8),
        Container(
          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
          decoration: BoxDecoration(color: C.cream, borderRadius: BorderRadius.circular(99)),
          child: Row(mainAxisSize: MainAxisSize.min, children: [
            _round(const LIcon('Minus', size: 12, color: C.slate700), Colors.white, () => s.updateCartQuantity(p.id, -1)),
            SizedBox(width: 26, child: Center(child: RollingNumber(l.quantity, style: ts(12, w: w7, font: F.mono)))),
            _round(const LIcon('Plus', size: 12, color: Colors.white), C.brand, () => s.updateCartQuantity(p.id, 1)),
          ]),
        ),
        SizedBox(width: 54, child: txt('₹${fmtNum(p.price * l.quantity)}', 12, w: w7, font: F.mono, align: TextAlign.right)),
        // Remove the item completely in one tap.
        Tap(
          onTap: () => s.removeFromCart(p.id),
          child: Padding(
            padding: const EdgeInsets.only(left: 8),
            child: Container(
              width: 24, height: 24,
              decoration: BoxDecoration(color: C.rose50, shape: BoxShape.circle, border: Border.all(color: C.rose200)),
              alignment: Alignment.center,
              child: const LIcon('X', size: 12, color: C.rose600, strokeWidth: 2.5),
            ),
          ),
        ),
      ]),
    );
  }

  Widget _round(Widget icon, Color bg, VoidCallback onTap) => Tap(
        onTap: onTap,
        child: Container(width: 20, height: 20, decoration: BoxDecoration(color: bg, shape: BoxShape.circle), child: Center(child: icon)),
      );
}

/// 3.0 -> "3", 2.5 -> "2.5" for the fee labels.
String fmtPct(double v) => v == v.roundToDouble() ? v.toStringAsFixed(0) : v.toString();
