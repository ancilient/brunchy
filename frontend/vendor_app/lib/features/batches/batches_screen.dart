import 'dart:async';
import 'package:flutter/material.dart';
import '../../core/errors/app_exception.dart';
import '../../data/models/vendor_batch.dart';
import '../../data/models/cancel_reason.dart';
import '../../data/remote/vendor_operations.dart';
import '../../data/remote/remote_order_repository.dart';
import '../../data/repositories/order_repository.dart';
import '../../injection_container.dart';
import '../orders/orders_cubit.dart';

class BatchesScreen extends StatefulWidget {
  const BatchesScreen({super.key, this.operations});
  final VendorOperations? operations;
  @override
  State<BatchesScreen> createState() => _BatchesScreenState();
}

class _BatchesScreenState extends State<BatchesScreen> {
  VendorOperations? _api;
  BatchBoard? _board;
  String? _error;
  bool _busy = false, _loading = false;
  Timer? _timer;
  StreamSubscription<void>? _events;

  @override
  void initState() {
    super.initState();
    _api = widget.operations ??
        (sl.isRegistered<VendorOperations>() ? sl<VendorOperations>() : null);
    if (sl.isRegistered<OrderRepository>() &&
        sl<OrderRepository>() is RemoteOrderRepository) {
      _events = (sl<OrderRepository>() as RemoteOrderRepository)
          .batchChanges
          .listen((_) => _load());
    }
    _load();
    _timer = Timer.periodic(const Duration(seconds: 30), (_) => _load());
  }

  @override
  void dispose() {
    _timer?.cancel();
    _events?.cancel();
    super.dispose();
  }

  Future<void> _load() async {
    if (_loading || _busy) return;
    if (_api == null) {
      setState(() => _error = 'Batches require a connected vendor account.');
      return;
    }
    _loading = true;
    try {
      final board = await _api!.batches();
      if (mounted)
        setState(() {
          _board = board;
          _error = null;
        });
    } catch (e) {
      if (mounted)
        setState(() => _error =
            e is AppException ? e.message : 'Could not load batches. Retry.');
    } finally {
      _loading = false;
    }
  }

  Future<void> _action(Future<void> Function() action) async {
    if (_busy) return;
    setState(() => _busy = true);
    try {
      await action();
      if (!mounted) return;
      ScaffoldMessenger.of(context)
          .showSnackBar(const SnackBar(content: Text('Saved.')));
      if (sl.isRegistered<OrdersCubit>()) {
        final orders = sl<OrdersCubit>();
        if (orders.currentStallId != null)
          await orders.loadOrders(orders.currentStallId!);
      }
    } catch (e) {
      if (mounted)
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(
            content: Text(e is AppException
                ? e.message
                : 'Action not confirmed. Refresh before retrying.')));
    } finally {
      if (mounted) {
        setState(() => _busy = false);
        await _load();
      }
    }
  }

  Future<void> _settings() async {
    final board = _board!;
    final size = TextEditingController(text: '${board.batchSize}');
    final minutes = TextEditingController(text: '${board.batchCloseMin}');
    final form = GlobalKey<FormState>();
    final result = await showDialog<(int, int)>(
        context: context,
        builder: (ctx) => AlertDialog(
              title: const Text('Batch settings'),
              content: Form(
                  key: form,
                  child: Column(mainAxisSize: MainAxisSize.min, children: [
                    TextFormField(
                        controller: size,
                        keyboardType: TextInputType.number,
                        decoration: const InputDecoration(
                            labelText: 'Orders per batch (1–100)'),
                        validator: (v) => switch (int.tryParse(v ?? '')) {
                              final n? when n >= 1 && n <= 100 => null,
                              _ => 'Enter 1 to 100'
                            }),
                    TextFormField(
                        controller: minutes,
                        keyboardType: TextInputType.number,
                        decoration: const InputDecoration(
                            labelText: 'Close after minutes (1–30)'),
                        validator: (v) => switch (int.tryParse(v ?? '')) {
                              final n? when n >= 1 && n <= 30 => null,
                              _ => 'Enter 1 to 30'
                            }),
                  ])),
              actions: [
                TextButton(
                    onPressed: () => Navigator.pop(ctx),
                    child: const Text('Cancel')),
                FilledButton(
                    onPressed: () {
                      if (form.currentState!.validate())
                        Navigator.pop(ctx,
                            (int.parse(size.text), int.parse(minutes.text)));
                    },
                    child: const Text('Save for this stall'))
              ],
            ));
    // Controllers remain alive until the dialog's reverse transition finishes.
    await Future<void>.delayed(const Duration(milliseconds: 300));
    size.dispose();
    minutes.dispose();
    if (result != null && mounted)
      await _action(() => _api!.settings(result.$1, result.$2));
  }

  Future<void> _review(VendorBatch batch) async {
    final decision = await showModalBottomSheet<String>(
        context: context,
        isScrollControlled: true,
        useSafeArea: true,
        builder: (ctx) => DraggableScrollableSheet(
            expand: false,
            initialChildSize: .75,
            builder: (_, scroll) => ListView(
                    controller: scroll,
                    padding: const EdgeInsets.all(20),
                    children: [
                      Text('Batch ${batch.label}',
                          style: Theme.of(ctx).textTheme.headlineSmall),
                      Text(
                          '${_orders(batch.billCount)} • ${batch.workload} workload'),
                      Text(
                          'Already in kitchen / awaiting pickup: ${_board!.pendingInKitchen}'),
                      if (batch.delayed)
                        Text('Delayed until ${batch.delayedUntil!.toLocal()}'),
                      const Divider(),
                      ...batch.items.map((i) => ListTile(
                          contentPadding: EdgeInsets.zero,
                          title: Text('${i['name']}'),
                          trailing: Text('× ${i['quantity']}'))),
                      if (batch.notes.isNotEmpty)
                        Text('Kitchen notes',
                            style: Theme.of(ctx).textTheme.titleMedium),
                      ...batch.notes.map((n) => ListTile(
                          contentPadding: EdgeInsets.zero,
                          title: Text('${n['productName']}: ${n['note']}'),
                          subtitle:
                              Text('Order ${n['orderCode'] ?? n['billId']}'))),
                      ExpansionTile(
                          title: const Text('Individual orders'),
                          children: batch.bills
                              .map((b) => ListTile(
                                  title: Text(
                                      '${b['orderCode'] ?? b['billNo'] ?? b['id']}'),
                                  subtitle: Text((b['items'] as List? ?? [])
                                      .map((i) =>
                                          '${i['quantity']} × ${i['name']}')
                                      .join(', '))))
                              .toList()),
                      const SizedBox(height: 16),
                      FilledButton(
                          onPressed: batch.canDecide
                              ? () => Navigator.pop(ctx, 'accept')
                              : null,
                          child: const Text('Accept All Orders')),
                      OutlinedButton(
                          onPressed: batch.canDecide
                              ? () => Navigator.pop(ctx, 'decline')
                              : null,
                          child: const Text('Decline All Orders')),
                      TextButton(
                          onPressed: () => Navigator.pop(ctx),
                          child: const Text('Wait')),
                    ])));
    if (!mounted || decision == null) return;
    if (decision == 'accept') {
      await _action(() => _api!.accept(batch.id));
      return;
    }
    final reason = await showDialog<CancelReason>(
        context: context,
        builder: (ctx) => SimpleDialog(
              title: const Text(
                  'Decline entire batch? Students will be refunded.'),
              children: [
                for (final reason in CancelReason.values)
                  SimpleDialogOption(
                      onPressed: () => Navigator.pop(ctx, reason),
                      child: Text(reason.label)),
                SimpleDialogOption(
                    onPressed: () => Navigator.pop(ctx),
                    child: const Text('Keep waiting'))
              ],
            ));
    if (reason != null && mounted)
      await _action(() => _api!.decline(batch.id, reason.apiValue));
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('Batch review'), actions: [
          IconButton(
              tooltip: 'Refresh',
              onPressed: _busy ? null : _load,
              icon: const Icon(Icons.refresh)),
          IconButton(
              tooltip: 'Batch settings',
              onPressed:
                  _busy || _board == null || _error != null ? null : _settings,
              icon: const Icon(Icons.tune))
        ]),
        body: RefreshIndicator(
            onRefresh: _load,
            child: ListView(padding: const EdgeInsets.all(16), children: [
              if (_busy) const LinearProgressIndicator(),
              if (_error != null) ...[
                Text(_error!,
                    style:
                        TextStyle(color: Theme.of(context).colorScheme.error)),
                TextButton(onPressed: _load, child: const Text('Retry'))
              ],
              if (_board == null && _error == null)
                const Center(child: CircularProgressIndicator()),
              if (_board case final board?) ...[
                Text(
                    'Batch size: ${board.batchSize} • Close after ${board.batchCloseMin} min'),
                Text(
                    '${_orders(board.pendingInKitchen)} in kitchen / awaiting pickup'),
                if (board.nextBatchAfter?.isAfter(DateTime.now()) == true)
                  Text(
                      'Next batch delayed until ${board.nextBatchAfter!.toLocal()}'),
                Wrap(spacing: 8, children: [
                  for (final minutes in [5, 10, 15])
                    ActionChip(
                        label: Text('Delay $minutes min'),
                        onPressed: _busy || _error != null
                            ? null
                            : () => _action(() => _api!.delay(minutes)))
                ]),
                if (board.batches.isEmpty)
                  const Padding(
                      padding: EdgeInsets.all(24),
                      child: Text('No batches waiting for review.')),
                ...board.batches.map((batch) => Card(
                        child: ListTile(
                      title: Text(
                          'Batch ${batch.label} • ${_orders(batch.billCount)}'),
                      subtitle: Text(
                          '${batch.delayed ? 'Delayed' : batch.status == 'open' ? 'Filling' : 'Awaiting acceptance'} • ${batch.workload} workload'),
                      trailing: const Icon(Icons.chevron_right),
                      onTap:
                          _busy || _error != null ? null : () => _review(batch),
                    ))),
              ],
            ])),
      );
}

/// "1 order", "2 orders".
String _orders(int n) => '$n ${n == 1 ? 'order' : 'orders'}';
