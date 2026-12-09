import 'dart:async';
import 'dart:convert';
import '../../services/offline_handover_store.dart';

import 'package:socket_io_client/socket_io_client.dart' as io;

import '../../core/errors/app_exception.dart';
import '../../core/utils/date_formatter.dart';
import '../models/cancel_reason.dart';
import '../models/order.dart';
import '../models/order_item.dart';
import '../models/order_status.dart';
import '../repositories/order_repository.dart';
import 'vendor_api.dart';

/// Orders = the backend's bills for this vendor's stall (one bill per stall per payment).
/// Live updates arrive over Socket.IO: `bill.new` for a newly paid bill, `bill.updated` for any change.
class RemoteOrderRepository implements OrderRepository {
  RemoteOrderRepository(this._api, [this.offlineStore]);
  final OfflineHandoverStore? offlineStore;
  bool _offlineSupported = false, _syncing = false;
  Timer? _syncTimer;
  String? _watchingStall;
  String? get _staffId {
    final raw = offlineStore?.prefs.getString('vendor_json');
    return raw == null ? null : (jsonDecode(raw) as Map)['id']?.toString();
  }
  List<Map<String, dynamic>> get pendingHandovers => _staffId == null || _watchingStall == null ? [] : offlineStore!.entries(_staffId!, _watchingStall!);
  final VendorApi _api;

  /// Last known copy of each order, so handover can send the pickup code the server expects.
  final Map<String, Order> _known = {};
  final _events = StreamController<({String event, Order order})>.broadcast();
  final _batchEvents = StreamController<void>.broadcast();
  Stream<void> get batchChanges => _batchEvents.stream;
  io.Socket? _socket;

  // ---------------------------------------------------------------- mapping

  static OrderStatus _status(String s) => switch (s) {
        'new' => OrderStatus.placed,
        'accepted' || 'preparing' => OrderStatus.accepted,
        'ready' => OrderStatus.ready,
        'collected' => OrderStatus.collected,
        'expired' => OrderStatus.cancelled,
        _ => OrderStatus.refunded, // rejected, cancelled, refunded: the student gets the money back
      };

  Order _order(Map<String, dynamic> b) {
    DateTime? t(String key) => b[key] == null ? null : DateTime.parse(b[key] as String).toLocal();
    final code = (b['pickupCode'] as String?) ?? '';
    final order = Order(
      id: b['id'] as String,
      billNumber: (b['billNo'] as String?) ?? '#${b['id']}',
      counterCode: RegExp(r'^[1-9]\d{2}$').hasMatch(code) ? code : '100',
      orderCode: (b['orderCode'] as String?) ?? '',
      studentFirstName: (b['studentFirstName'] as String?) ?? 'Student',
      stallId: b['stallId'] as String,
      items: (b['items'] as List)
          .cast<Map<String, dynamic>>()
          .map((i) => OrderItem(
                menuItemId: i['productId'] as String,
                name: i['name'] as String,
                price: (i['price'] as num).toDouble(),
                quantity: (i['quantity'] as num).toInt(),
                note: i['note'] as String?,
              ))
          .toList(),
      totalAmount: (b['total'] as num).toDouble(),
      status: _status(b['status'] as String),
      placedAt: t('createdAt') ?? DateTime.now(),
      acceptedAt: t('acceptedAt'),
      readyAt: t('readyAt'),
      collectedAt: t('collectedAt'),
      isPaid: true,
      otpLockedUntil: (b['codeLocked'] as bool? ?? false) ? DateTime.now().add(const Duration(minutes: 5)) : null,
      isCodeUsed: b['status'] == 'collected',
    );
    _known[order.id] = order;
    return order;
  }

  Future<Order> _bill(Future<Map<String, dynamic>> call) async => _order((await call)['bill'] as Map<String, dynamic>);

  // ---------------------------------------------------------------- reads

  @override
  Future<List<Order>> getOrders({required String stallId, String? date, String? status, int page = 1, int limit = 50}) async {
    final query = <String, dynamic>{'status': _statusFilter(status)};
    if (date != null && date != DateFormatter.todayKey()) query['date'] = date;
    final r = await _api.get('/vendor/bills', query: query);
    _watchingStall = stallId;
    if (offlineStore != null) {
      final stall = (await _api.get('/vendor/stall'))['stall'] as Map;
      _offlineSupported = (stall['capabilities'] as Map?)?['offlineHandover'] == true;
    }
    final all = (r['bills'] as List).cast<Map<String, dynamic>>().map(_order).toList()
      ..sort((a, b) => b.placedAt.compareTo(a.placedAt));
    final start = ((page - 1) * limit).clamp(0, all.length);
    return all.sublist(start, (start + limit).clamp(start, all.length));
  }

  static String _statusFilter(String? s) => switch (s) {
        'placed' => 'new',
        'accepted' => 'accepted',
        'ready' => 'ready',
        'collected' => 'collected',
        'cancelled' || 'refunded' => 'closed',
        _ => 'all',
      };

  @override
  Stream<({String event, Order order})> watchOrders(String stallId) {
    _watchingStall = stallId;
    if (_socket == null) _connect();
    return _events.stream;
  }

  void _connect() {
    final token = _api.accessToken;
    if (token == null) return;
    final socket = io.io(
      _api.origin,
      io.OptionBuilder().setTransports(['websocket']).setAuth({'token': token}).disableAutoConnect().enableReconnection().build(),
    );
    socket.on('batch.ready', (_) => _batchEvents.add(null));
    socket.on('batch.updated', (_) => _batchEvents.add(null));
    socket.onConnect((_) { _batchEvents.add(null); unawaited(syncHandovers().catchError((Object _) {})); });
    _syncTimer?.cancel();
    _syncTimer = Timer.periodic(const Duration(seconds: 30), (_) => syncHandovers().catchError((Object _) {}));
    socket.on('bill.new', (data) {
      if (data is Map) _events.add((event: 'new_order', order: _order(Map<String, dynamic>.from(data))));
    });
    socket.on('bill.updated', (data) {
      if (data is! Map) return;
      final order = _order(Map<String, dynamic>.from(data));
      final cancelled = order.status == OrderStatus.refunded || order.status == OrderStatus.cancelled;
      _events.add((event: cancelled ? 'order_cancelled' : 'order_updated', order: order));
    });
    // Access tokens last 15 minutes: refresh and reconnect when the server refuses the old one.
    socket.onConnectError((err) async {
      if ('$err'.contains('UNAUTHORIZED') && await _api.refreshSession()) {
        socket.auth = {'token': _api.accessToken};
        socket.connect();
      }
    });
    socket.connect();
    _socket = socket;
  }

  void disconnect() {
    _syncTimer?.cancel();
    _socket?.dispose();
    _known.clear();
    _watchingStall = null;
    _offlineSupported = false;
    _socket = null;
  }

  @override
  Future<Order?> findOrderByCounterCode({required String stallId, required String code}) async {
    try {
      return await _bill(_api.get('/vendor/bills/lookup', query: {'code': code.trim()}));
    } on AppException catch (e) {
      if (e.code == 'NETWORK_ERROR' && _offlineSupported) {
        final matches = _known.values.where((o) => o.stallId == stallId && o.counterCode == code && DateTime.now().difference(o.placedAt) < const Duration(hours: 24)).toList();
        if (matches.length == 1) return matches.single;
      }
      if (e.statusCode == 404 || e.statusCode == 400) return null;
      rethrow;
    }
  }

  // ---------------------------------------------------------------- actions

  Future<Order> _setStatus(String orderId, Map<String, dynamic> body) => _bill(_api.patch('/vendor/bills/$orderId/status', body));

  @override
  Future<Order> acceptOrder(String orderId) => _setStatus(orderId, {'status': 'accepted'});

  @override
  Future<Order> rejectOrder(String orderId, {CancelReason? reason}) =>
      _setStatus(orderId, {'status': 'rejected', 'reason': reason?.apiValue ?? 'STALL_REJECTED'});

  @override
  Future<Order> cancelOrder({required String orderId, required CancelReason reason}) =>
      _setStatus(orderId, {'status': 'rejected', 'reason': reason.apiValue});

  @override
  Future<Order> markReady(String orderId) => _setStatus(orderId, {'status': 'ready'});

  @override
  Future<Order> unreadyOrder(String orderId) => _setStatus(orderId, {'status': 'preparing'});

  @override
  Future<Order> collectOrder({required String orderId, required String otp}) async {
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
          if (_staffId == staffId && _watchingStall == stallId) _events.add((event: 'order_updated', order: order));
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
  }

  @override
  Future<Order> handoverOrder({required String stallId, required String orderId}) async {
    final code = _known[orderId]?.counterCode;
    if (code == null) throw const AppException(message: 'Refresh the orders and try again.', code: 'ORDER_UNKNOWN');
    return collectOrder(orderId: orderId, otp: code);
  }
}
