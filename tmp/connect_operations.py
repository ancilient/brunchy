exec(Path('tmp/implement_client.py').read_text().split("p=root/'features/orders/orders_cubit.dart'")[0]) if False else None
from pathlib import Path
def edit(path, old, new):
    p=Path(path); s=p.read_text(encoding='utf-8'); assert old in s,(path,old[:70]); p.write_text(s.replace(old,new),encoding='utf-8')
root=Path('frontend/vendor_app/lib')
edit(root/'features/home/home_screen.dart',"import '../../data/repositories/inventory_repository.dart';", "import '../dashboard/closing_screen.dart';")
p=root/'features/home/home_screen.dart'; s=p.read_text(encoding='utf-8'); a=s.index('  Future<void> _showEndDayDialog'); b=s.index('  Future<void> _confirmLogout',a); s=s[:a]+'''  Future<void> _showEndDayDialog(BuildContext context) async {
    await Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => const ClosingScreen()));
  }

'''+s[b:]; p.write_text(s,encoding='utf-8')
edit(root/'features/orders/order_detail_screen.dart',"import 'package:flutter/material.dart';", "import 'package:flutter/material.dart';\nimport 'order_history_screen.dart';")
edit(root/'features/orders/order_detail_screen.dart',"          _StatusChip(order.status),", """          _StatusChip(order.status),
          TextButton.icon(onPressed: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => OrderHistoryScreen(billId: order.id))), icon: const Icon(Icons.history), label: const Text('History and corrections')),""")
edit(root/'features/orders/order_detail_screen.dart',"          const SizedBox(height: AppSpacing.md),\n          Card(", """          for (final item in order.items.where((i) => i.note?.isNotEmpty == true))
            Padding(padding: const EdgeInsets.symmetric(vertical: 4), child: Text('${item.name}: ${item.note}')),
          const SizedBox(height: AppSpacing.md),
          Card(""")
edit(root/'features/handover/handover_screen.dart',"            const Divider(height: AppSpacing.lg),", """            for (final item in order.items.where((i) => i.note?.isNotEmpty == true))
              Padding(padding: const EdgeInsets.symmetric(vertical: 4), child: Text('${item.name}: ${item.note}')),
            const Divider(height: AppSpacing.lg),""")
edit(root/'data/remote/remote_order_repository.dart',"import 'dart:async';", "import 'dart:async';\nimport 'dart:convert';\nimport '../../services/offline_handover_store.dart';")
edit(root/'data/remote/remote_order_repository.dart','  RemoteOrderRepository(this._api);', '  RemoteOrderRepository(this._api, [this.offlineStore]);\n  final OfflineHandoverStore? offlineStore;\n  bool _offlineSupported = false, _syncing = false;\n  Timer? _syncTimer;\n  String? _watchingStall;\n  String? get _staffId {\n    final raw = offlineStore?.prefs.getString(\'vendor_json\');\n    return raw == null ? null : (jsonDecode(raw) as Map)[\'id\']?.toString();\n  }\n  List<Map<String, dynamic>> get pendingHandovers => _staffId == null || _watchingStall == null ? [] : offlineStore!.entries(_staffId!, _watchingStall!);')
edit(root/'data/remote/remote_order_repository.dart',"    final r = await _api.get('/vendor/bills', query: query);", """    final r = await _api.get('/vendor/bills', query: query);
    _watchingStall = stallId;
    if (offlineStore != null) {
      final stall = (await _api.get('/vendor/stall'))['stall'] as Map;
      _offlineSupported = (stall['capabilities'] as Map?)?['offlineHandover'] == true;
    }""")
edit(root/'data/remote/remote_order_repository.dart', '    if (_socket == null) _connect();', '    _watchingStall = stallId;\n    if (_socket == null) _connect();')
edit(root/'data/remote/remote_order_repository.dart',"    socket.onConnect((_) => _batchEvents.add(null));", """    socket.onConnect((_) { _batchEvents.add(null); unawaited(syncHandovers()); });
    _syncTimer?.cancel();
    _syncTimer = Timer.periodic(const Duration(seconds: 30), (_) => syncHandovers());""")
edit(root/'data/remote/remote_order_repository.dart', '    _socket?.dispose();', '    _syncTimer?.cancel();\n    _socket?.dispose();\n    _known.clear();\n    _watchingStall = null;\n    _offlineSupported = false;')
edit(root/'data/remote/remote_order_repository.dart',"      if (e.statusCode == 404 || e.statusCode == 400) return null;", """      if (e.code == 'NETWORK_ERROR' && _offlineSupported) {
        final matches = _known.values.where((o) => o.stallId == stallId && o.counterCode == code && DateTime.now().difference(o.placedAt) < const Duration(hours: 24)).toList();
        if (matches.length == 1) return matches.single;
      }
      if (e.statusCode == 404 || e.statusCode == 400) return null;""")
edit(root/'data/remote/remote_order_repository.dart',"  Future<Order> collectOrder({required String orderId, required String otp}) =>\n      _bill(_api.post('/vendor/bills/$orderId/handover', {'code': otp.trim()}));", """  Future<Order> collectOrder({required String orderId, required String otp}) async {
    final order = _known[orderId];
    final staffId = _staffId;
    if (staffId != null && order != null && offlineStore!.entries(staffId, order.stallId).any((e) => e['billId'] == orderId)) {
      throw const AppException(message: 'Handover already saved on this device. Awaiting reconciliation; do not hand over again.', code: 'OFFLINE_QUEUED');
    }
    try {
      return await _bill(_api.post('/vendor/bills/$orderId/handover', {'code': otp.trim()}));
    } on AppException catch (e) {
      if (e.code != 'NETWORK_ERROR' || !_offlineSupported || staffId == null || order == null || order.status != OrderStatus.ready || !order.isPaid || order.counterCode != otp.trim()) rethrow;
      await offlineStore!.enqueue(staffId, order.stallId, orderId, otp.trim());
      throw const AppException(message: 'Saved on this device. Awaiting server reconciliation; do not hand over again. Check Offline handovers for progress.', code: 'OFFLINE_QUEUED');
    }
  }

  Future<void> syncHandovers({bool retryFailed = false}) async {
    final staffId = _staffId, stallId = _watchingStall;
    if (_syncing || !_offlineSupported || staffId == null || stallId == null || _api.accessToken == null) return;
    _syncing = true;
    try {
      for (final entry in offlineStore!.entries(staffId, stallId)) {
        if (_staffId != staffId || _watchingStall != stallId || _api.accessToken == null) break;
        if (!retryFailed && entry['error'] != null) continue;
        final id = entry['billId'] as String;
        try {
          final order = await _bill(_api.post('/vendor/bills/$id/handover', {'code': entry['code'], 'offlineAt': entry['offlineAt']}));
          await offlineStore!.remove(staffId, stallId, id);
          _events.add((event: 'order_updated', order: order));
        } on AppException catch (e) {
          if (e.code == 'ALREADY_COLLECTED' || e.code == 'ORDER_ALREADY_COLLECTED') {
            await offlineStore!.remove(staffId, stallId, id);
          } else if (e.code == 'NETWORK_ERROR' || e.statusCode == 401) {
            break;
          } else {
            await offlineStore!.fail(staffId, stallId, id, e.message);
          }
        }
      }
    } finally { _syncing = false; }
  }""")
edit(root/'injection_container.dart',"import 'services/local_storage_service.dart';", "import 'services/local_storage_service.dart';\nimport 'services/offline_handover_store.dart';")
edit(root/'injection_container.dart','  final orders = RemoteOrderRepository(api);', '  final orders = RemoteOrderRepository(api, OfflineHandoverStore(prefs));')
