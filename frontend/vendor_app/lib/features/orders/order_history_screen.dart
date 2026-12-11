import 'package:flutter/material.dart';
import '../../core/errors/app_exception.dart';
import '../../data/remote/vendor_operations.dart';
import '../../injection_container.dart';

class OrderHistoryScreen extends StatefulWidget {
  const OrderHistoryScreen({super.key, required this.billId, this.operations});
  final String billId;
  final VendorOperations? operations;
  @override
  State<OrderHistoryScreen> createState() => _OrderHistoryScreenState();
}

class _OrderHistoryScreenState extends State<OrderHistoryScreen> {
  Map<String, dynamic>? _data;
  String? _error;
  bool _busy = false;
  VendorOperations? get _api =>
      widget.operations ??
      (sl.isRegistered<VendorOperations>() ? sl<VendorOperations>() : null);
  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    if (_busy) return;
    setState(() {
      _busy = true;
      _data = null;
      _error = null;
    });
    try {
      if (_api == null) {
        throw const AppException(message: 'Sign in to view order history.');
      }
      final data = await _api!.history(widget.billId);
      if (mounted) setState(() => _data = data);
    } catch (e) {
      if (mounted) {
        setState(() =>
            _error = e is AppException ? e.message : 'Could not load history.');
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _correct() async {
    final code = TextEditingController(), reason = TextEditingController();
    final form = GlobalKey<FormState>();
    final result = await showDialog<(String, String)>(
        context: context,
        builder: (ctx) => AlertDialog(
              title: const Text('Record manual collection'),
              content: SingleChildScrollView(
                  child: Form(
                      key: form,
                      child: Column(mainAxisSize: MainAxisSize.min, children: [
                        const Text(
                            'Only record food already handed over. This correction is audited.'),
                        TextFormField(
                            controller: code,
                            keyboardType: TextInputType.number,
                            maxLength: 3,
                            decoration: const InputDecoration(
                                labelText: 'Student pickup code'),
                            validator: (v) =>
                                RegExp(r'^[1-9]\d{2}$').hasMatch(v ?? '')
                                    ? null
                                    : 'Enter the 3-digit pickup code'),
                        TextFormField(
                            controller: reason,
                            maxLength: 200,
                            maxLines: 3,
                            decoration: const InputDecoration(
                                labelText: 'Reason for correction'),
                            validator: (v) => (v?.trim().length ?? 0) >= 3
                                ? null
                                : 'Explain the correction'),
                      ]))),
              actions: [
                TextButton(
                    onPressed: () => Navigator.pop(ctx),
                    child: const Text('Cancel')),
                FilledButton(
                    onPressed: () {
                      if (form.currentState!.validate()) {
                        Navigator.pop(ctx, (code.text, reason.text.trim()));
                      }
                    },
                    child: const Text('Record collection'))
              ],
            ));
    await Future<void>.delayed(const Duration(milliseconds: 300));
    code.dispose();
    reason.dispose();
    if (result == null || !mounted) return;
    setState(() => _busy = true);
    try {
      await _api!.manualCollect(widget.billId, result.$1, result.$2);
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(
            content: Text(e is AppException
                ? e.message
                : 'Correction not confirmed. Refresh before retrying.')));
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
    if (mounted) await _load();
  }

  @override
  Widget build(BuildContext context) => Scaffold(
      appBar: AppBar(title: const Text('Order history'), actions: [
        IconButton(
            tooltip: 'Refresh',
            onPressed: _busy ? null : _load,
            icon: const Icon(Icons.refresh))
      ]),
      body: ListView(padding: const EdgeInsets.all(16), children: [
        if (_busy) const LinearProgressIndicator(),
        if (_error != null) ...[
          Text(_error!),
          TextButton(onPressed: _load, child: const Text('Retry'))
        ],
        for (final entry in _data?['history'] as List? ?? [])
          Card(
              child: ListTile(
            title: Text('${entry['action']}'.replaceAll('_', ' ')),
            subtitle: Text(
                '${entry['name'] ?? entry['actorUserId'] ?? 'System'} • ${entry['role'] ?? ''}\n${DateTime.tryParse('${entry['createdAt']}')?.toLocal() ?? entry['createdAt']}\n${entry['oldValue'] ?? ''} → ${entry['newValue'] ?? ''}'),
          )),
        if (_data != null && (_data!['history'] as List? ?? []).isEmpty)
          const Text('No history reported.'),
        if (_data?['permissions'] is Map &&
            (_data!['permissions'] as Map)['correctOrders'] == true)
          OutlinedButton(
              onPressed: _busy ? null : _correct,
              child: const Text('Manual collection correction')),
      ]));
}
