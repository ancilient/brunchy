// OrdersPage.tsx and ProfilePage.tsx
import 'dart:ui' show ImageFilter;

import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../state/app_scope.dart';
import '../state/app_state.dart';
import '../state/models.dart';
import '../ui/icons.dart';
import '../ui/motion.dart';
import '../ui/theme.dart';

class OrdersPage extends StatelessWidget {
  const OrdersPage({super.key, required this.onBackToMenu, required this.onOpenCustomerCare});
  final VoidCallback onBackToMenu;
  final VoidCallback onOpenCustomerCare;

  @override
  Widget build(BuildContext context) {
    final s = AppScope.of(context);
    final bills = s.getStudentBills();
    return SingleChildScrollView(
      padding: const EdgeInsets.fromLTRB(16, 12, 16, 112),
      child: Center(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 416),
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Container(
              padding: const EdgeInsets.only(bottom: 12),
              margin: const EdgeInsets.only(bottom: 20),
              decoration: BoxDecoration(border: Border(bottom: BorderSide(color: C.a(C.amber200, 0.6)))),
              child: Row(children: [
                Tap(
                  onTap: onBackToMenu,
                  child: Container(width: 32, height: 32, decoration: BoxDecoration(color: Colors.white, shape: BoxShape.circle, border: Border.all(color: C.amber200)),
                      child: const Center(child: LIcon('ArrowLeft', size: 16, color: C.slate700))),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    txt('My Orders', 20, w: w7, font: F.display),
                    txt('Live tokens & bills', 11, color: C.slate500),
                  ]),
                ),
                Tap(
                  onTap: onOpenCustomerCare,
                  child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                    decoration: BoxDecoration(color: C.orange50, borderRadius: BorderRadius.circular(16), border: Border.all(color: C.orange200)),
                    child: Row(children: [const LIcon('HelpCircle', size: 16, color: C.brand), const SizedBox(width: 6), txt('Customer Care', 12, w: w7, color: C.brand)]),
                  ),
                ),
              ]),
            ),
            if (bills.isEmpty)
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 80),
                decoration: card(border: C.a(C.amber200, 0.6)),
                child: Column(children: [
                  Container(width: 64, height: 64, decoration: const BoxDecoration(color: C.cream, shape: BoxShape.circle),
                      child: const Center(child: LIcon('ShoppingBag', size: 32, color: C.brand))),
                  const SizedBox(height: 12),
                  txt('No Orders Yet', 16, w: w7, color: C.slate800),
                  const SizedBox(height: 4),
                  txt('Order from the canteen to receive your 3-digit pickup code!', 12, color: C.slate500, align: TextAlign.center),
                  const SizedBox(height: 20),
                  GradientButton(onTap: onBackToMenu, padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 10), child: txt('Explore Menu', 12, w: w7, color: Colors.white)),
                ]),
              )
            else
              for (final b in bills) Padding(padding: const EdgeInsets.only(bottom: 16), child: _BillCard(bill: b)),
          ]),
        ),
      ),
    );
  }
}

class _BillCard extends StatelessWidget {
  const _BillCard({required this.bill});
  final StallBill bill;

  @override
  Widget build(BuildContext context) {
    final s = AppScope.read(context);
    final b = bill;
    final isWaiting = b.status == 'waiting_for_acceptance';
    final isReady = b.status == 'ready';
    final isAccepted = const ['accepted', 'preparing', 'ready'].contains(b.status);
    final isCompleted = b.status == 'completed' || b.status == 'collected' || b.isBlurredSealed;
    final isRefunded = b.status == 'refunded' || b.status == 'rejected';
    final isExpired = b.status == 'expired';

    Widget badge;
    if (isWaiting) {
      badge = _Pulse(child: _statusPill('Waiting for Acceptance', C.amber100, C.amber800, const LIcon('Clock', size: 14, color: C.amber600)));
    } else if (isReady) {
      badge = _Pulse(child: _statusPill('Ready! Collect now', C.emerald100, C.emerald800, const LIcon('Check', size: 14, color: C.emerald600)));
    } else if (isAccepted) {
      badge = _statusPill('Accepted & Cooking', C.emerald100, C.emerald800, const LIcon('Sparkles', size: 14, color: C.emerald600));
    } else if (isCompleted) {
      badge = _statusPill('Handed Over', C.slate200, C.slate700, const LIcon('Check', size: 14, color: C.slate700));
    } else if (isRefunded) {
      badge = _statusPill('Refunded', C.purple100, C.purple700, null);
    } else {
      badge = const SizedBox.shrink();
    }

    // Refunds: the server's figure when it has one. The stall's fault (rejected / emergency) refunds the platform fee
    // share too; a student cancellation refunds only the item total.
    final stallFault = b.status == 'rejected';
    final refundAmount = b.refundedAmount > 0 ? b.refundedAmount : (stallFault ? b.amountPaid : b.total);
    final feeKept = isRefunded && b.feesPaid > 0 && refundAmount < b.amountPaid;

    Widget codeBox;
    if (isRefunded || isExpired) {
      codeBox = Padding(
        padding: const EdgeInsets.symmetric(vertical: 8),
        child: Column(children: [
          txt(isExpired ? 'Pickup window expired' : b.status == 'rejected' ? 'The stall could not take this order' : 'Order cancelled', 12, w: w7, color: C.purple800, align: TextAlign.center),
          const SizedBox(height: 4),
          txt(
            (isExpired ? 'This bill can no longer be collected.' : '₹${fmtNum(refundAmount)} is being refunded to your original payment method.') +
                (b.cancelReason != null && !isExpired ? ' Reason: ${b.cancelReason}.' : '') +
                (!isExpired && feeKept ? ' The ₹${fmtNum(b.feesPaid)} platform and convenience fees are not refunded when you cancel.' : ''),
            11, color: C.slate500, align: TextAlign.center),
        ]),
      );
    } else if (isWaiting) {
      codeBox = Padding(
        padding: const EdgeInsets.symmetric(vertical: 8),
        child: Column(children: [
          txt('Order sent; waiting for the stall to accept...', 12, w: w7, color: C.amber900, align: TextAlign.center),
          const SizedBox(height: 4),
          txt('Stall staff has been alerted. Your 3-digit pickup code will appear right here as soon as accepted.', 11, color: C.slate500, align: TextAlign.center),
        ]),
      );
    } else {
      codeBox = Row(crossAxisAlignment: CrossAxisAlignment.center, children: [
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            txt('COUNTER PICKUP CODE:', 10, w: w7, color: C.slate500, spacing: 0.5),
            const SizedBox(height: 2),
            // The code fades and grows in the moment the stall accepts and it arrives.
            AnimatedSwitcher(
              duration: const Duration(milliseconds: 450),
              switchInCurve: Curves.easeOutBack,
              transitionBuilder: (child, anim) => FadeTransition(opacity: anim, child: ScaleTransition(alignment: Alignment.centerLeft, scale: Tween(begin: 0.7, end: 1.0).animate(anim), child: child)),
              child: KeyedSubtree(key: ValueKey('code-${b.pickupCode}'), child: txt(b.pickupCode.isEmpty ? '---' : b.pickupCode, 36, w: w8, font: F.mono, color: C.brand, spacing: 3.6)),
            ),
          ]),
        ),
        Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
          txt('Estimated Time:', 10, w: w6, color: C.slate500),
          txt('~${b.estimatedTimeMins} mins (${b.estimatedReadyTime ?? 'Ready soon'})', 12, w: w7, font: F.mono),
          const SizedBox(height: 2),
          txt('Tell this code to counter staff', 10, w: w5, color: C.emerald700),
        ]),
      ]);
    }

    final content = Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      // Bill header
      Container(
        padding: const EdgeInsets.all(16),
        decoration: const BoxDecoration(border: Border(bottom: BorderSide(color: C.slate100))),
        child: Row(children: [
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              txt(b.stallName.toUpperCase(), 12, w: w6, color: C.slate500, spacing: 0.5),
              txt('Bill ${b.billNo.isEmpty ? '#ORDER' : b.billNo}', 16, w: w7, font: F.display),
            ]),
          ),
          badge,
        ]),
      ),
      // 3-digit pickup code box
      Container(
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(color: C.a(C.orange50, 0.5), border: const Border(bottom: BorderSide(color: C.orange100))),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          if ((isWaiting || isAccepted) && !isCompleted && !isRefunded && !isExpired) ...[
            OrderStatusProgress(step: isReady ? 2 : isAccepted ? 1 : 0),
            const SizedBox(height: 12),
          ],
          // Waiting message -> pickup code: a soft cross-fade instead of a jump.
          AnimatedSwitcher(
            duration: const Duration(milliseconds: 400),
            reverseDuration: const Duration(milliseconds: 150),
            transitionBuilder: (child, anim) => FadeTransition(opacity: anim, child: SizeTransition(sizeFactor: anim, alignment: Alignment.topCenter, child: child)),
            child: KeyedSubtree(key: ValueKey(isWaiting ? 'waiting' : isRefunded || isExpired ? 'closed' : 'code'), child: codeBox),
          ),
          if (isAccepted && !isCompleted)
            Container(
              margin: const EdgeInsets.only(top: 8),
              padding: const EdgeInsets.all(8),
              decoration: BoxDecoration(color: C.a(Colors.white, 0.8), borderRadius: BorderRadius.circular(12), border: Border.all(color: C.a(C.amber200, 0.5))),
              child: txt('💡 Note: Works when the order is Ready. The vendor types it to hand over your food.', 10, color: C.slate500),
            ),
        ]),
      ),
      // Order details & items
      Padding(
        padding: const EdgeInsets.all(16),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          // Order ID (what to quote to Customer Care) is not the pickup code.
          Row(children: [
            Expanded(child: txt(b.orderCode.isEmpty ? 'Ordered: ${formatTime2Digit(b.createdAt)}' : 'Order ID: ${b.orderCode}', 10, w: w6, color: C.slate500, font: F.mono)),
            if (b.orderCode.isNotEmpty) txt('Ordered: ${formatTime2Digit(b.createdAt)}', 10, color: C.slate400),
          ]),
          const SizedBox(height: 4),
          for (final it in b.items)
            Padding(
              padding: const EdgeInsets.only(top: 6),
              child: Row(children: [
                Expanded(
                  child: Text.rich(TextSpan(style: ts(12, w: w6, color: C.slate800), children: [
                    TextSpan(text: '${it.quantity}x ${it.productName}'),
                    if (it.itemStatus == 'unavailable_refunded') TextSpan(text: ' (Unavailable - Refunded)', style: ts(12, w: w7, color: C.rose600)),
                  ])),
                ),
                txt('₹${fmtNum(it.price * it.quantity)}', 12, font: F.mono),
              ]),
            ),
          for (final (label, amount) in [('Platform fee', b.platformFee), ('Convenience fee', b.convenienceFee)])
            if (amount > 0)
              Padding(
                padding: const EdgeInsets.only(top: 6),
                child: Row(children: [
                  Expanded(child: txt(label, 12, color: C.slate500)),
                  txt('₹${fmtNum(amount)}', 12, font: F.mono, color: C.slate500),
                ]),
              ),
          Container(
            margin: const EdgeInsets.only(top: 8),
            padding: const EdgeInsets.only(top: 8),
            decoration: const BoxDecoration(border: Border(top: BorderSide(color: C.slate100))),
            child: Column(children: [
              Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
                txt('Total Paid', 12, w: w7),
                txt('₹${fmtNum(b.amountPaid)}', 12, w: w7, font: F.mono, color: isRefunded ? C.slate500 : C.brand),
              ]),
              if (isRefunded) ...[
                const SizedBox(height: 4),
                Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
                  txt('Refunded', 12, w: w7, color: C.purple700),
                  txt('₹${fmtNum(refundAmount)}', 12, w: w7, font: F.mono, color: C.purple700),
                ]),
              ],
            ]),
          ),
          // GST number of the seller (server setting); a placeholder until it is registered.
          Padding(
            padding: const EdgeInsets.only(top: 6),
            child: txt('GSTIN: ${s.gstin ?? 'to be added'}', 10, color: C.slate400, font: F.mono),
          ),
          // The stall accepts and hands over from the vendor app; the student can still cancel before cooking starts.
          if (b.status == 'waiting_for_acceptance' || b.status == 'accepted') ...[
            const SizedBox(height: 12),
            _action('Cancel & Refund (₹${fmtNum(b.total)})', C.rose50, C.rose700, C.rose200, null, () async {
              final message = b.feesPaid > 0
                  ? 'Cancel this bill? ₹${fmtNum(b.total)} is refunded to your payment method. '
                      'The ₹${fmtNum(b.feesPaid)} platform and convenience fees are not refunded when you cancel.'
                  : 'Cancel this bill? The full amount is refunded to your payment method.';
              if (!await showConfirm(context, message)) return;
              final error = await s.cancelStudentBill(b.stallOrderId);
              if (error != null && context.mounted) showAlert(context, error);
            }),
          ],
          if (isReady)
            Center(
              child: Container(
                margin: const EdgeInsets.only(top: 12),
                padding: const EdgeInsets.symmetric(vertical: 10, horizontal: 18),
                decoration: BoxDecoration(gradient: C.brandGradient, borderRadius: BorderRadius.circular(99)),
                child: Row(mainAxisSize: MainAxisSize.min, children: [
                  const LIcon('Check', size: 14, color: Colors.white, strokeWidth: 3),
                  const SizedBox(width: 6),
                  Flexible(child: txt('Go to the counter and say code ${b.pickupCode}', 12, w: w7, color: Colors.white, align: TextAlign.center)),
                ]),
              ),
            ),
        ]),
      ),
    ]);

    return Container(
      clipBehavior: Clip.antiAlias,
      decoration: BoxDecoration(
        color: isCompleted ? C.a(C.slate100, 0.7) : Colors.white,
        borderRadius: BorderRadius.circular(24),
        border: Border.all(color: isCompleted ? C.slate300 : isWaiting ? C.amber300 : C.orange200),
        boxShadow: isCompleted ? null : [BoxShadow(color: C.a(Colors.black, isWaiting ? 0.05 : 0.08), blurRadius: isWaiting ? 3.0 : 8.0, offset: const Offset(0, 2))],
      ),
      child: Stack(children: [
        content,
        // Blurred / Sealed stamp overlay for completed orders
        if (isCompleted)
          Positioned.fill(
            child: IgnorePointer(
              child: ClipRect(
                child: BackdropFilter(
                  filter: ImageFilter.blur(sigmaX: 2, sigmaY: 2),
                  child: Container(
                    color: C.a(C.slate200, 0.4),
                    alignment: Alignment.center,
                    child: Transform.rotate(
                      angle: -12 * math.pi / 180,
                      child: Container(
                        padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 8),
                        decoration: BoxDecoration(color: C.a(Colors.white, 0.8), borderRadius: BorderRadius.circular(16),
                            border: Border.all(color: C.a(C.slate600, 0.7), width: 4),
                            boxShadow: [BoxShadow(color: C.a(Colors.black, 0.1), blurRadius: 6, offset: const Offset(0, 4))]),
                        child: Column(mainAxisSize: MainAxisSize.min, children: [
                          txt('COMPLETED', 20, w: w8, font: F.display, color: C.slate700, spacing: 2),
                          txt('SEALED · CANNOT BE REUSED', 10, w: w7, color: C.slate500, spacing: 0.5),
                        ]),
                      ),
                    ),
                  ),
                ),
              ),
            ),
          ),
      ]),
    );
  }

  Widget _statusPill(String label, Color bg, Color fg, Widget? icon) => Container(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
        decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(99)),
        child: Row(mainAxisSize: MainAxisSize.min, children: [
          if (icon != null) ...[icon, const SizedBox(width: 4)],
          txt(label, 11, w: w7, color: fg),
        ]),
      );

  /// Sized to its label and centred, not stretched across the card.
  Widget _action(String label, Color bg, Color fg, Color border, Widget? icon, VoidCallback onTap) => Center(
        child: Tap(
          onTap: onTap,
          child: Container(
            padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 8),
            decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(99), border: Border.all(color: border)),
            child: Row(mainAxisSize: MainAxisSize.min, children: [
              if (icon != null) ...[icon, const SizedBox(width: 6)],
              txt(label, 12, w: w7, color: fg),
            ]),
          ),
        ),
      );
}

/// `animate-pulse`
class _Pulse extends StatefulWidget {
  const _Pulse({required this.child});
  final Widget child;
  @override
  State<_Pulse> createState() => _PulseState();
}

class _PulseState extends State<_Pulse> with SingleTickerProviderStateMixin {
  late final AnimationController _c = AnimationController(vsync: this, duration: const Duration(seconds: 1))..repeat(reverse: true);
  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => FadeTransition(opacity: Tween<double>(begin: 1, end: 0.5).animate(_c), child: widget.child);
}

// ======================= Profile =======================
class ProfilePage extends StatelessWidget {
  const ProfilePage({super.key, required this.onSwitchCanteen, required this.onReorder, required this.onOpenCustomerCare, required this.onOpenPolicy});
  final VoidCallback onSwitchCanteen;
  final VoidCallback onReorder;
  final VoidCallback onOpenCustomerCare;
  final void Function(String kind) onOpenPolicy;

  Future<void> _reorder(BuildContext context, AppState s, Order order) async {
    if (s.cart.isNotEmpty && s.productById(s.cart.first.productId)?.canteenId != order.canteenId) {
      await showAlert(context, 'Your cart has items from another canteen. Clear it first to reorder from ${order.canteenName}.');
      return;
    }
    if (order.canteenId != s.selectedCanteenId) s.setSelectedCanteenId(order.canteenId);
    var added = 0;
    String problem = '';
    for (final it in order.bills.expand((b) => b.items)) {
      if (it.itemStatus == 'unavailable_refunded') continue;
      final p = s.productById(it.productId);
      if (p == null || !p.isActive || p.approvalStatus != 'published') {
        if (problem.isEmpty) problem = '${it.productName} is no longer on the menu.';
        continue;
      }
      final qty = math.min(it.quantity, p.stock);
      if (qty <= 0) {
        if (problem.isEmpty) problem = '${it.productName} is sold out.';
        continue;
      }
      final reason = s.addToCart(p, qty);
      if (reason == null) {
        added++;
      } else if (problem.isEmpty) {
        problem = reason;
      }
    }
    if (!context.mounted) return;
    if (added > 0) {
      await showAlert(context, problem.isNotEmpty ? 'Items added to your cart. Note: $problem' : 'Items added to your cart!');
      onReorder();
    } else {
      await showAlert(context, problem.isNotEmpty ? problem : 'Items from this order are currently out of stock.');
    }
  }

  @override
  Widget build(BuildContext context) {
    final s = AppScope.of(context);
    final u = s.currentUser;
    final current = s.canteenById(s.selectedCanteenId) ?? s.canteens.first;
    final past = s.orders.where((o) => o.status == 'paid' && o.userId == u.userId).take(5).toList();

    Widget linkRow(String icon, Color iconColor, String label, VoidCallback onTap, {bool divider = true}) => Tap(
          onTap: onTap,
          child: Container(
            padding: const EdgeInsets.symmetric(vertical: 8),
            decoration: BoxDecoration(border: divider ? const Border(bottom: BorderSide(color: C.slate100)) : null),
            child: Row(children: [
              LIcon(icon, size: 16, color: iconColor),
              const SizedBox(width: 10),
              Expanded(child: txt(label, 12, color: C.slate700)),
              const LIcon('ChevronRight', size: 16, color: C.slate400),
            ]),
          ),
        );

    return SingleChildScrollView(
      padding: const EdgeInsets.fromLTRB(16, 12, 16, 112),
      child: Center(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 416),
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            // Profile header card
            Container(
              padding: const EdgeInsets.all(20),
              decoration: card(),
              child: Row(children: [
                Container(
                  width: 56, height: 56,
                  decoration: BoxDecoration(gradient: C.brandGradientDiag, borderRadius: BorderRadius.circular(16),
                      boxShadow: [BoxShadow(color: C.a(C.orange500, 0.2), blurRadius: 6, offset: const Offset(0, 4))]),
                  alignment: Alignment.center,
                  child: txt(u.name.isEmpty ? '' : u.name.substring(0, 1), 18, w: w7, font: F.display, color: Colors.white),
                ),
                const SizedBox(width: 14),
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    txt(u.name, 16, w: w7, font: F.display),
                    const SizedBox(height: 2),
                    // Google sign-in: the "phone" field holds the account's email when there is no phone number.
                    txt(u.phone.contains('@') ? u.phone : '+91 ${u.phone}', 11, color: C.slate500, font: F.mono),
                    if (u.registerNo.isNotEmpty) ...[
                      const SizedBox(height: 4),
                      pill('Reg: ${u.registerNo}', bg: C.amber50, fg: C.amber800, w: w6),
                    ],
                  ]),
                ),
                Tap(
                  onTap: () async {
                    if (await _confirmLogout(context)) s.logoutStudent();
                  },
                  child: const Padding(padding: EdgeInsets.all(8), child: LIcon('LogOut', size: 16, color: C.slate400)),
                ),
              ]),
            ),
            const SizedBox(height: 20),
            // Switch canteen
            Container(
              padding: const EdgeInsets.all(16),
              decoration: card(),
              child: Row(children: [
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    txt('CURRENT ACTIVE CANTEEN:', 10, w: w7, color: C.slate400, spacing: 0.5),
                    txt(current.name, 14, w: w7, font: F.display),
                  ]),
                ),
                Tap(
                  onTap: onSwitchCanteen,
                  child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
                    decoration: BoxDecoration(color: C.orange50, borderRadius: BorderRadius.circular(16), border: Border.all(color: C.a(C.orange200, 0.8))),
                    child: txt('Switch Canteen', 12, w: w7, color: C.brand),
                  ),
                ),
              ]),
            ),
            const SizedBox(height: 20),
            // Past orders & fast reorder
            Container(
              padding: const EdgeInsets.all(20),
              decoration: card(),
              child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                Container(
                  padding: const EdgeInsets.only(bottom: 8),
                  decoration: const BoxDecoration(border: Border(bottom: BorderSide(color: C.slate100))),
                  child: Row(children: [
                    Expanded(child: txt('Past Orders & Fast Reorder', 14, w: w7, font: F.display)),
                    txt('${past.length} previous', 11, color: C.slate400),
                  ]),
                ),
                if (past.isEmpty)
                  Padding(padding: const EdgeInsets.symmetric(vertical: 12), child: txt('No past orders yet.', 12, color: C.slate400, align: TextAlign.center))
                else
                  for (final o in past)
                    Container(
                      margin: const EdgeInsets.only(top: 12),
                      padding: const EdgeInsets.all(12),
                      decoration: BoxDecoration(color: C.a(C.slate50, 0.7), borderRadius: BorderRadius.circular(16), border: Border.all(color: C.a(C.slate200, 0.6))),
                      child: Row(children: [
                        Expanded(
                          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                            txt(o.bills.expand((b) => b.items.map((i) => '${i.quantity}x ${i.productName}')).join(', '), 12, w: w7),
                            txt('${formatShortDate(o.createdAt)} · ₹${fmtNum(o.total)}', 10, color: C.slate400),
                          ]),
                        ),
                        const SizedBox(width: 12),
                        Tap(
                          onTap: () => _reorder(context, s, o),
                          child: Container(
                            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                            decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(12), border: Border.all(color: C.orange200)),
                            child: Row(children: [const LIcon('RotateCcw', size: 12, color: C.brand), const SizedBox(width: 4), txt('Reorder', 12, w: w7, color: C.brand)]),
                          ),
                        ),
                      ]),
                    ),
              ]),
            ),
            const SizedBox(height: 20),
            // Help & legal
            Container(
              padding: const EdgeInsets.all(20),
              decoration: card(),
              child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                txt('Help & Legal Policies', 14, w: w7, font: F.display),
                const SizedBox(height: 12),
                linkRow('HelpCircle', C.orange500, 'Campus Help Desk & Customer Care', onOpenCustomerCare),
                linkRow('RefreshCw', C.emerald500, 'Refund & Cancellation Policy', () => onOpenPolicy('refund')),
                linkRow('FileText', C.blue500, 'Terms of Service', () => onOpenPolicy('terms')),
                linkRow('Shield', C.purple500, 'Privacy Policy (DPDP Act 2023 Compliant)', () => onOpenPolicy('privacy'), divider: false),
              ]),
            ),
            const SizedBox(height: 20),
            // Account deletion (Google Play requires it inside the app).
            Center(
              child: Tap(
                onTap: () async {
                  if (!await _confirmDeleteAccount(context)) return;
                  final error = await s.deleteAccount();
                  if (error != null && context.mounted) {
                    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(error)));
                  }
                },
                child: Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
                  child: Row(mainAxisSize: MainAxisSize.min, children: [
                    const LIcon('Trash2', size: 14, color: C.rose600),
                    const SizedBox(width: 6),
                    txt('Delete my account', 12, w: w7, color: C.rose600),
                  ]),
                ),
              ),
            ),
          ]),
        ),
      ),
    );
  }
}

/// "Log out?" card. Returns true when the student confirms.
Future<bool> _confirmLogout(BuildContext context) => _confirmAction(
      context,
      icon: 'LogOut',
      title: 'Log out of Brunchy?',
      body: 'Your cart on this phone will be cleared. You can sign back in anytime with your Google account.',
      cancel: 'Stay',
      ok: 'Log out',
    );

/// "Delete your account?" card. Returns true when the student confirms.
Future<bool> _confirmDeleteAccount(BuildContext context) => _confirmAction(
      context,
      icon: 'Trash2',
      title: 'Delete your account?',
      body: 'Your name, email and Google sign-in are removed from Brunchy and you are signed out. '
          'Bills you already paid are kept without your details, for accounting. This cannot be undone.',
      cancel: 'Keep account',
      ok: 'Delete',
    );

/// A confirm card that pops in over a blurred backdrop. Returns true when the student confirms.
Future<bool> _confirmAction(BuildContext context,
    {required String icon, required String title, required String body, required String cancel, required String ok}) async {
  final r = await showGeneralDialog<bool>(
    context: context,
    barrierDismissible: true,
    barrierLabel: 'Cancel',
    barrierColor: C.a(C.slate900, 0.35),
    transitionDuration: const Duration(milliseconds: 260),
    pageBuilder: (c, _, __) => Center(
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 32),
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 340),
          child: Material(
            color: Colors.transparent,
            child: Container(
              padding: const EdgeInsets.fromLTRB(24, 28, 24, 20),
              decoration: BoxDecoration(
                color: Colors.white,
                borderRadius: BorderRadius.circular(28),
                boxShadow: [BoxShadow(color: C.a(Colors.black, 0.18), blurRadius: 32, offset: const Offset(0, 14))],
              ),
              child: Column(mainAxisSize: MainAxisSize.min, children: [
                Container(
                  width: 64, height: 64,
                  decoration: BoxDecoration(color: C.rose50, shape: BoxShape.circle, border: Border.all(color: C.rose200, width: 2)),
                  alignment: Alignment.center,
                  child: LIcon(icon, size: 26, color: C.rose600),
                ),
                const SizedBox(height: 16),
                txt(title, 18, w: w7, font: F.display, align: TextAlign.center),
                const SizedBox(height: 8),
                txt(body, 12, color: C.slate500, align: TextAlign.center, height: 1.5),
                const SizedBox(height: 24),
                Row(children: [
                  Expanded(
                    child: Tap(
                      onTap: () => Navigator.pop(c, false),
                      child: Container(
                        padding: const EdgeInsets.symmetric(vertical: 13),
                        decoration: BoxDecoration(color: C.cream, borderRadius: BorderRadius.circular(16), border: Border.all(color: C.amber200)),
                        alignment: Alignment.center,
                        child: txt(cancel, 14, w: w7, color: C.slate700),
                      ),
                    ),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Tap(
                      onTap: () => Navigator.pop(c, true),
                      child: Container(
                        padding: const EdgeInsets.symmetric(vertical: 13),
                        decoration: BoxDecoration(
                          color: C.rose600,
                          borderRadius: BorderRadius.circular(16),
                          boxShadow: [BoxShadow(color: C.a(C.rose600, 0.3), blurRadius: 12, offset: const Offset(0, 6))],
                        ),
                        alignment: Alignment.center,
                        child: txt(ok, 14, w: w7, color: Colors.white),
                      ),
                    ),
                  ),
                ]),
              ]),
            ),
          ),
        ),
      ),
    ),
    transitionBuilder: (c, anim, _, child) {
      final curved = CurvedAnimation(parent: anim, curve: Curves.easeOutBack, reverseCurve: Curves.easeIn);
      return BackdropFilter(
        filter: ImageFilter.blur(sigmaX: 6 * anim.value, sigmaY: 6 * anim.value),
        child: FadeTransition(
          opacity: anim,
          child: ScaleTransition(scale: Tween(begin: 0.88, end: 1.0).animate(curved), child: child),
        ),
      );
    },
  );
  return r ?? false;
}
