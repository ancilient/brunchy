import 'dart:async';
import 'package:flutter/material.dart';
import '../../data/remote/remote_order_repository.dart';
import '../../data/repositories/order_repository.dart';
import '../../injection_container.dart';

class OfflineHandoversScreen extends StatefulWidget {
  const OfflineHandoversScreen({super.key});
  @override
  State<OfflineHandoversScreen> createState() => _OfflineHandoversScreenState();
}

class _OfflineHandoversScreenState extends State<OfflineHandoversScreen> {
  Timer? _timer;
  bool _busy = false;
  RemoteOrderRepository? get _repo {
    final repo = sl<OrderRepository>();
    return repo is RemoteOrderRepository ? repo : null;
  }

  @override
  void initState() {
    super.initState();
    _timer = Timer.periodic(const Duration(seconds: 3), (_) {
      if (mounted) setState(() {});
    });
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  Future<void> _sync() async {
    setState(() => _busy = true);
    try {
      await _repo?.syncHandovers(retryFailed: true);
    } catch (_) {
      if (mounted)
        ScaffoldMessenger.of(context).showSnackBar(const SnackBar(
            content:
                Text('Could not reconcile. Records remain on this device.')));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final entries = _repo?.pendingHandovers ?? [];
    return Scaffold(
        appBar: AppBar(title: const Text('Offline handovers')),
        body: ListView(padding: const EdgeInsets.all(16), children: [
          const Text(
              'These records are not confirmed collections. Do not hand over the same order again. Failed records need manager review.'),
          FilledButton(
              onPressed: _busy ? null : _sync,
              child: Text(_busy ? 'Reconciling…' : 'Retry reconciliation')),
          if (entries.isEmpty)
            const Text('No pending handovers for this account and stall.'),
          for (final e in entries)
            Card(
                child: ListTile(
                    title: Text('Bill ${e['billId']}'),
                    subtitle: Text(
                        '${e['offlineAt']}\n${e['error'] ?? 'Saved locally • Awaiting reconciliation'}'))),
        ]));
  }
}
