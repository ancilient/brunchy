from pathlib import Path
def edit(path, old, new):
    p=Path(path); s=p.read_text(encoding='utf-8'); assert old in s,(path,old[:70]); p.write_text(s.replace(old,new),encoding='utf-8')
root=Path('frontend/vendor_app/lib')
edit(root/'features/orders/orders_screen.dart',"'Queued - tap FIRE to start. Starts by itself while fewer than your auto-start limit are cooking.'", "'Waiting for review. Open Review batches to accept or decline.'")
edit(root/'features/orders/orders_screen.dart',"'Queue #${widget.queuePosition} • Est. wait ~${(widget.queuePosition! * 2)} min'", "'Queue #${widget.queuePosition} • Awaiting vendor review'")
edit(root/'features/orders/orders_screen.dart',"import 'orders_cubit.dart';", "import 'orders_cubit.dart';\nimport 'order_history_screen.dart';")
edit(root/'features/orders/orders_screen.dart','          // Actions', '''          for (final item in order.items.where((i) => i.note?.isNotEmpty == true))
            Text('${item.name}: ${item.note}'),
          TextButton.icon(onPressed: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => OrderHistoryScreen(billId: order.id))), icon: const Icon(Icons.history), label: const Text('History')),
          // Actions''')
# Ready-all was only reachable through the removed time-batch bar.
p=root/'features/orders/orders_cubit.dart'; s=p.read_text(encoding='utf-8'); a=s.index('  /// Mark all orders'); b=s.index('  void onRealtimeEvent',a); s=s[:a]+s[b:]; p.write_text(s,encoding='utf-8')
edit(root/'data/models/dashboard_stats.dart','  final double totalRevenue;', '  final double totalRevenue;\n  final int? inProgressOrders;\n  final double? inProgressValue;')
edit(root/'data/models/dashboard_stats.dart','    required this.totalRevenue,','    required this.totalRevenue,\n    this.inProgressOrders,\n    this.inProgressValue,')
edit(root/'data/models/dashboard_stats.dart',"        totalRevenue: (json['totalRevenue'] as num).toDouble(),", "        totalRevenue: (json['totalRevenue'] as num).toDouble(),\n        inProgressOrders: ((json['inProgress'] as Map?)?['orders'] as num?)?.toInt(),\n        inProgressValue: ((json['inProgress'] as Map?)?['value'] as num?)?.toDouble(),")
edit(root/'features/dashboard/dashboard_screen.dart', '            _buildHero(stats, period),', '''            _buildHero(stats, period),
            if (stats.inProgressOrders != null)
              Card(child: ListTile(title: const Text('In kitchen / awaiting pickup'), subtitle: const Text('Not completed sales'), trailing: Text('${stats.inProgressOrders} orders\\n${stats.inProgressValue == null ? 'Value unavailable' : CurrencyFormatter.format(stats.inProgressValue!)}'))),''')
# Logout retains durable handover records under their original account/stall keys.
edit(root/'features/home/home_screen.dart', "import '../dashboard/closing_screen.dart';", "import '../dashboard/closing_screen.dart';\nimport '../../data/remote/remote_order_repository.dart';\nimport '../../data/repositories/order_repository.dart';")
edit(root/'features/home/home_screen.dart','    final hasOffline = storage.hasPendingOfflineActions;\n    final queueCount = storage.getOfflineQueue().length;', '''    final repo = sl<OrderRepository>();
    final pendingHandovers = repo is RemoteOrderRepository ? repo.pendingHandovers.length : 0;
    final hasOffline = pendingHandovers > 0 || storage.hasPendingOfflineActions;
    final queueCount = pendingHandovers + storage.getOfflineQueue().length;''')
edit(root/'features/home/home_screen.dart', "'You have $queueCount pending action(s) waiting to sync with the server. Logging out now will discard these actions.\\n\\nAre you sure you want to log out?'", "'$queueCount action(s) still need reconciliation. Reconcile offline handovers before logging out. Saved handovers remain on this device for the same account and stall.'")
edit(root/'features/home/home_screen.dart','      await storage.clearSession();','      await sl<OrdersCubit>().stopSession();\n      await storage.clearSession();')
edit(root/'features/orders/orders_cubit.dart','  @override\n  Future<void> close() {', '''  Future<void> stopSession() async {
    _burstDebounceTimer?.cancel();
    _stallStateTimer?.cancel();
    await _orderSub?.cancel();
    await _connectionSub?.cancel();
    await _realtimeService.disconnect();
    _currentStallId = null;
    emit(const OrdersInitial());
  }

  @override
  Future<void> close() {''')
