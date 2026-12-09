import 'package:flutter/material.dart';
import '../../core/errors/app_exception.dart';
import '../../data/remote/vendor_operations.dart';
import '../../injection_container.dart';

class ClosingScreen extends StatefulWidget {
  const ClosingScreen({super.key, this.operations});
  final VendorOperations? operations;
  @override
  State<ClosingScreen> createState() => _ClosingScreenState();
}

class _ClosingScreenState extends State<ClosingScreen> {
  late String _date;
  Map<String, dynamic>? _statement;
  String? _error;
  bool _busy = false;
  VendorOperations? get _api =>
      widget.operations ??
      (sl.isRegistered<VendorOperations>() ? sl<VendorOperations>() : null);

  @override
  void initState() {
    super.initState();
    _date = DateTime.now()
        .toUtc()
        .add(const Duration(hours: 5, minutes: 30))
        .toIso8601String()
        .substring(0, 10);
    _load();
  }

  Future<void> _load() async {
    if (_busy) return;
    setState(() {
      _busy = true;
      _error = null;
      _statement = null;
    });
    try {
      if (_api == null)
        throw const AppException(
            message: 'Sign in to view the closing statement.');
      final result = await _api!.closing(_date);
      if (mounted) setState(() => _statement = result);
    } catch (e) {
      if (mounted)
        setState(() => _error = e is AppException
            ? e.message
            : 'Could not load the statement. Retry.');
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _chooseDate() async {
    final now =
        DateTime.now().toUtc().add(const Duration(hours: 5, minutes: 30));
    final picked = await showDatePicker(
        context: context,
        initialDate: DateTime.parse(_date),
        firstDate: DateTime(2024),
        lastDate: DateTime(now.year, now.month, now.day));
    if (picked == null || !mounted) return;
    setState(() => _date = picked.toIso8601String().substring(0, 10));
    await _load();
  }

  Future<void> _close({bool confirmPending = false}) async {
    final confirmed = await showDialog<bool>(
        context: context,
        builder: (ctx) => AlertDialog(
              title: Text(
                  confirmPending ? 'Pending orders remain' : 'Close $_date?'),
              content: Text(confirmPending
                  ? 'The server reports unfinished orders. Close using the canteen’s approved policy? Review pending orders first if unsure.'
                  : 'Save the daily statement. Only the admin can reopen a closed day. Uncollected orders follow the canteen’s approved policy.'),
              actions: [
                TextButton(
                    onPressed: () => Navigator.pop(ctx, false),
                    child: const Text('Keep working')),
                FilledButton(
                    onPressed: () => Navigator.pop(ctx, true),
                    child: const Text('Close day'))
              ],
            ));
    if (confirmed != true || !mounted || _busy) return;
    setState(() => _busy = true);
    bool pending = false;
    try {
      await _api!.closeDay(_date, confirmPending: confirmPending);
    } on AppException catch (e) {
      pending = e.code == 'BILLS_PENDING' && !confirmPending;
      if (!pending && mounted)
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text(e.message)));
    } catch (_) {
      if (mounted)
        ScaffoldMessenger.of(context).showSnackBar(const SnackBar(
            content: Text(
                'Close not confirmed. Refresh the statement before retrying.')));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
    if (!mounted) return;
    await _load();
    if (pending && mounted && _statement != null)
      await _close(confirmPending: true);
  }

  String _money(dynamic value) =>
      value is num ? '₹${value.toStringAsFixed(2)}' : 'Not supplied';
  Widget _row(String label, dynamic value, {bool money = false}) => ListTile(
      dense: true,
      contentPadding: EdgeInsets.zero,
      title: Text(label),
      trailing: Text(money ? _money(value) : '${value ?? 'Not supplied'}'));
  Widget _section(String title, List<Widget> children) => Card(
      child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(title, style: Theme.of(context).textTheme.titleMedium),
                ...children
              ])));

  @override
  Widget build(BuildContext context) {
    final s = _statement;
    final orders = s?['orders'] as Map? ?? {};
    final sales = s?['sales'] as Map? ?? {};
    final fees = s?['fees'] as Map? ?? {};
    final settlement = s?['settlement'] as Map? ?? {};
    return Scaffold(
        appBar: AppBar(title: const Text('Daily closing'), actions: [
          IconButton(
              tooltip: 'Refresh',
              onPressed: _busy ? null : _load,
              icon: const Icon(Icons.refresh))
        ]),
        body: ListView(padding: const EdgeInsets.all(16), children: [
          OutlinedButton.icon(
              onPressed: _busy ? null : _chooseDate,
              icon: const Icon(Icons.calendar_today),
              label: Text('$_date • IST')),
          if (_busy) const LinearProgressIndicator(),
          if (_error != null) ...[
            Text(_error!),
            TextButton(onPressed: _load, child: const Text('Retry'))
          ],
          if (s != null) ...[
            Text(
                s['closed'] == null
                    ? 'Open day • Live statement'
                    : 'Day closed • Saved statement',
                style: Theme.of(context).textTheme.titleLarge),
            _section('Orders', [
              for (final entry in const {
                'placed': 'Placed',
                'accepted': 'Accepted',
                'collected': 'Collected',
                'cancelled': 'Cancelled',
                'declined': 'Declined',
                'refunded': 'Refunded',
                'expired': 'Expired / not collected',
                'pending': 'Pending'
              }.entries)
                _row(entry.value, orders[entry.key])
            ]),
            _section('Completed food sales', [
              _row('Food value', sales['food'], money: true),
              _row('Discounts', sales['discounts'], money: true),
              _row('Adjustments', sales['adjustments'], money: true),
              _row('GST', sales['gst'], money: true),
              _row('Total', sales['total'], money: true),
              const Text(
                  'Accepted, preparing and ready orders are not completed sales.')
            ]),
            _section('Payments', [
              for (final p in s['payments'] as List? ?? [])
                _row('${p['method']} • ${p['status']}', p['amount'],
                    money: true)
            ]),
            _section('Refunds', [
              for (final r in s['refunds'] as List? ?? [])
                _row(
                    '${r['orderCode'] ?? r['billNo']} • ${r['reason']} • ${r['status']}',
                    r['amount'],
                    money: true)
            ]),
            _section('Fees and taxes', [
              for (final e in const {
                'platformFee': 'Student platform fees',
                'convenienceFee': 'Student convenience fees',
                'commission': 'Commission',
                'commissionGst': 'Commission GST'
              }.entries)
                _row(e.value, fees[e.key], money: true)
            ]),
            _section('Settlement', [
              _row('Expected payout', settlement['expected'], money: true),
              _row('Net payout', settlement['netPayout'], money: true),
              _row('Pending amount', settlement['pendingAmount'], money: true),
              _row('Status', settlement['status']),
              _row('Due date', settlement['dueDate']),
              _row('Bank reference', settlement['bankRef'])
            ]),
            _section('Exceptions', [
              for (final e in s['exceptions'] as List? ?? [])
                ListTile(
                    contentPadding: EdgeInsets.zero,
                    title: Text(
                        '${e['type']} • ${e['orderCode'] ?? e['billId'] ?? ''}'),
                    subtitle:
                        Text('${e['message'] ?? ''}\n${e['createdAt'] ?? ''}')),
              if ((s['exceptions'] as List? ?? []).isEmpty)
                const Text('No exceptions reported.')
            ]),
            FilledButton(
                onPressed: _busy || s['closed'] != null ? null : _close,
                child: const Text('Close day')),
          ],
        ]));
  }
}
