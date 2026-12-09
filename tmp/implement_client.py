from pathlib import Path
root = Path('frontend/vendor_app/lib')
def edit(path, old, new):
    p=Path(path); s=p.read_text(encoding='utf-8'); assert old in s, (path,old[:70]); p.write_text(s.replace(old,new),encoding='utf-8')
p=root/'features/orders/orders_cubit.dart'
s=p.read_text(encoding='utf-8')
import re
s=re.sub(r'^.*(?:await|unawaited)\(_autoPromoteQueueIfNeeded.*\n','',s,flags=re.M)
s=re.sub(r'^.*await _autoPromoteQueueIfNeeded.*\n','',s,flags=re.M)
s=s.replace('      // Capacity gate auto-promotion: promote oldest queued order into Preparing\n','')
a=s.index('  Future<void> _autoPromoteQueueIfNeeded'); b=s.index('  OrdersLoaded? get _currentLoaded',a); s=s[:a]+s[b:]
a=s.index('  /// Fire a batch'); b=s.index('  /// Mark all orders',a); s=s[:a]+s[b:]
s=s.replace('  bool _isFiringBatch = false;','  bool _pausingForOverload = false;')
# Remove local capacity: batching settings now come from the server.
a=s.index('  Future<void> setMaxCapacity'); b=s.index('  Future<void> setAcceptingOrders',a); s=s[:a]+s[b:]
s=s.replace('      } catch (_) {\n        // Keep showing what the server says; refreshStallState below re-reads it.\n      }', '''      } on AppException catch (e) {
        final base = _currentLoaded;
        if (base != null) emit(OrderActionError(orderId: '', message: e.message, base: base));
      }''')
s=s.replace('        date: DateFormatter.todayKey(),','        date: DateFormatter.todayKey(),\n        limit: 10000,')
s=s.replace('      final allOrders = [updatedOrder, ...base.allOrders];', '      final allOrders = [updatedOrder, ...base.allOrders.where((o) => o.id != updatedOrder.id)];')
s=s.replace('    emit(OrdersLoaded(','    final loaded = OrdersLoaded(')
s=s.replace('      canteenClosingTime: _canteenClosingTime,\n    ));','''      canteenClosingTime: _canteenClosingTime,
    );
    emit(loaded);
    if (loaded.overloadLevel == 3 && loaded.acceptingOrders && !_pausingForOverload && _stallControl != null) {
      unawaited(_pauseForOverload());
    }''')
marker='  @override\n  Future<void> close()'
s=s.replace(marker,'''  Future<void> _pauseForOverload() async {
    _pausingForOverload = true;
    try {
      await _stallControl!.pause(stallId: _currentStallId!, staffId: 'overload', duration: const Duration(minutes: 10));
      await refreshStallState();
    } on AppException catch (e) {
      final base = _currentLoaded;
      if (base != null) emit(OrderActionError(orderId: '', message: 'Could not pause: ${e.message}', base: base));
    } finally {
      _pausingForOverload = false;
    }
  }

'''+marker)
p.write_text(s,encoding='utf-8')
p=root/'features/orders/orders_state.dart'; s=p.read_text(encoding='utf-8'); a=s.index('  /// Groups queued orders'); b=s.index('  OrdersLoaded copyWith',a); s=s[:a]+s[b:]; s=s.replace("'THROTTLED • Est. wait ~${newOrders.length * 2} min'","'THROTTLED • Review kitchen workload'").replace("'OVERLOAD: MENU TRIM • Complex items hidden'","'OVERLOAD • Review menu availability'").replace("'GRIDLOCK • Stall paused to clear rush'","acceptingOrders ? 'GRIDLOCK • Pause requested; check stall status' : 'GRIDLOCK • New orders stopped'"); p.write_text(s,encoding='utf-8')
p=root/'features/orders/orders_screen.dart'; s=p.read_text(encoding='utf-8'); s="import '../batches/batches_screen.dart';\n"+s; s=s.replace('            _CapacityGateBar(loaded: loaded),','''            ListTile(
              leading: const Icon(Icons.view_module_outlined),
              title: const Text('Review batches'),
              subtitle: const Text('Review items before accepting orders'),
              trailing: const Icon(Icons.chevron_right),
              onTap: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => const BatchesScreen())),
            ),'''); a=s.index('            // Batch Actions Bar'); b=s.index('            Expanded(child: _OrderList',a); s=s[:a]+s[b:]; a=s.index('class _CapacityGateBar'); b=s.index('class _OverloadBanner',a); s=s[:a]+s[b:]; a=s.index('class _BatchActionBar'); b=s.index('class _ReconnectingBanner',a); s=s[:a]+s[b:]; p.write_text(s,encoding='utf-8')
# Notes travel through both APIs and local persistence.
edit(root/'data/models/order_item.dart','  final int quantity;','  final int quantity;\n  final String? note;')
edit(root/'data/models/order_item.dart','    required this.quantity,','    required this.quantity,\n    this.note,')
edit(root/'data/models/order_item.dart',"        quantity: json['quantity'] as int,","        quantity: json['quantity'] as int,\n        note: json['note'] as String?,")
edit(root/'data/models/order_item.dart',"        'quantity': quantity,","        'quantity': quantity,\n        if (note != null) 'note': note,")
edit(root/'data/remote/remote_order_repository.dart',"                quantity: (i['quantity'] as num).toInt(),","                quantity: (i['quantity'] as num).toInt(),\n                note: i['note'] as String?,")
edit(root/'features/handover/handover_service.dart',"if (e.code == 'ORDER_ALREADY_COLLECTED')", "if (e.code == 'ORDER_ALREADY_COLLECTED' || e.code == 'ALREADY_COLLECTED')")
edit(root/'features/handover/handover_service.dart',"      return HandoverResult(HandoverOutcome.error, order: order, message: e.message);", """      if (e.code == 'BILL_NOT_ACTIVE' || e.code == 'ORDER_ALREADY_CANCELLED') return HandoverResult(HandoverOutcome.cancelled, order: order, message: e.message);
      if (e.code == 'CODE_WRONG' || e.code == 'OTP_WRONG') return HandoverResult(HandoverOutcome.wrongCode, order: order, message: e.message);
      if (e.code == 'OFFLINE_QUEUED') return HandoverResult(HandoverOutcome.offlineQueued, order: order, message: e.message);
      return HandoverResult(HandoverOutcome.error, order: order, message: e.code == 'NETWORK_ERROR' ? 'Handover not confirmed. Reconnect and check this order before retrying.' : e.message);""")
edit(root/'features/handover/handover_service.dart',"return const HandoverResult(HandoverOutcome.offlineQueued, message: 'Offline. Handover will sync when connected.');","return const HandoverResult(HandoverOutcome.error, message: 'Handover not confirmed. Reconnect and check this order before retrying.');")
edit(root/'features/handover/handover_service.dart',"    if (code != order.counterCode)","    if (!order.isPaid) return const HandoverResult(HandoverOutcome.error, message: 'Payment is not confirmed. Do not hand over.');\n    if (code != order.counterCode)")
p=Path('frontend/student_app/lib/state/models.dart'); s=p.read_text(encoding='utf-8'); s=s.replace('CartLine({required this.productId, required this.quantity});',"CartLine({required this.productId, required this.quantity, this.note = ''});"); s=s.replace('  int quantity;\n  Map', '  int quantity;\n  String note;\n  Map'); s=s.replace("{'product_id': productId, 'quantity': quantity}","{'product_id': productId, 'quantity': quantity, 'note': note}"); s=s.replace("quantity: j['quantity'] as int);","quantity: j['quantity'] as int, note: j['note'] as String? ?? '');"); s=s.replace("this.itemStatus = 'active'});","this.itemStatus = 'active', this.note});"); s=s.replace("  final String itemStatus;", "  final String? note;\n  final String itemStatus;"); s=s.replace("'gst_rate': gstRate, 'quantity': quantity, 'item_status': itemStatus,","'gst_rate': gstRate, 'quantity': quantity, 'item_status': itemStatus, 'note': note,"); s=s.replace("itemStatus: (j['item_status'] as String?) ?? 'active',","itemStatus: (j['item_status'] as String?) ?? 'active',\n        note: j['note'] as String?,"); p.write_text(s,encoding='utf-8')
edit('frontend/student_app/lib/state/app_state.dart',"'qty': l.quantity}","'qty': l.quantity, if (l.note.trim().isNotEmpty) 'note': l.note.trim()}")
edit('frontend/student_app/lib/state/app_state.dart','  void clearCart() {', '''  void updateCartNote(int productId, String note) {
    if (note.length > 200) throw ArgumentError('Kitchen notes must be at most 200 characters.');
    final index = cart.indexWhere((line) => line.productId == productId);
    if (index < 0) return;
    cart[index].note = note;
    _changed();
  }

  void clearCart() {''')
edit('frontend/student_app/lib/api/mappers.dart',"itemStatus: (i['status'] as String?) ?? 'active',","itemStatus: (i['status'] as String?) ?? 'active',\n              note: i['note'] as String?,")
edit('frontend/student_app/lib/screens/cart.dart',"for (var i = 0; i < rows.length; i++) _itemRow(s, rows[i].$1, rows[i].$2, divider: i < rows.length - 1),",'''for (var i = 0; i < rows.length; i++) ...[
          _itemRow(s, rows[i].$1, rows[i].$2, divider: false),
          TextFormField(
            key: ValueKey('kitchen-note-${rows[i].$2.productId}'),
            initialValue: rows[i].$2.note,
            maxLength: 200,
            maxLines: 2,
            decoration: const InputDecoration(labelText: 'Note for the kitchen', hintText: 'For example: less spicy', isDense: true),
            onChanged: (value) => s.updateCartNote(rows[i].$2.productId, value),
          ),
          if (i < rows.length - 1) const Divider(),
        ],''')
edit('frontend/student_app/lib/screens/orders_profile.dart',"TextSpan(text: '${it.quantity}x ${it.productName}'),","TextSpan(text: '${it.quantity}x ${it.productName}'),\n                    if (it.note?.isNotEmpty == true) TextSpan(text: '\\nKitchen note: ${it.note}'),")
