import 'dart:async';
import 'dart:convert';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:brunchy_vendor/core/errors/app_exception.dart';
import 'package:brunchy_vendor/data/mock/mock_order_repository.dart';
import 'package:brunchy_vendor/data/models/order.dart';
import 'package:brunchy_vendor/data/models/order_status.dart';
import 'package:brunchy_vendor/data/models/vendor_batch.dart';
import 'package:brunchy_vendor/data/remote/vendor_api.dart';
import 'package:brunchy_vendor/data/remote/vendor_operations.dart';
import 'package:brunchy_vendor/data/remote/remote_order_repository.dart';
import 'package:brunchy_vendor/features/orders/orders_cubit.dart';
import 'package:brunchy_vendor/features/orders/orders_state.dart';
import 'package:brunchy_vendor/features/handover/handover_service.dart';
import 'package:brunchy_vendor/features/handover/handover_result.dart';
import 'package:brunchy_vendor/services/audio_service.dart';
import 'package:brunchy_vendor/services/tts_service.dart';
import 'package:brunchy_vendor/services/local_storage_service.dart';
import 'package:brunchy_vendor/services/offline_handover_store.dart';
import 'package:brunchy_vendor/services/realtime_service.dart';

class OrdersFake extends MockOrderRepository {
  int accepts = 0;
  Object? handoverError;
  final ready = Order(
      id: 'ready',
      billNumber: 'A1',
      counterCode: '123',
      stallId: '1',
      items: [],
      totalAmount: 20,
      status: OrderStatus.ready,
      placedAt: DateTime.now());
  @override
  Future<List<Order>> getOrders(
          {required String stallId,
          String? date,
          String? status,
          int page = 1,
          int limit = 50}) async =>
      [ready];
  @override
  Stream<({String event, Order order})> watchOrders(String stallId) =>
      const Stream.empty();
  @override
  Future<Order> acceptOrder(String orderId) async {
    accepts++;
    return ready.copyWith(id: orderId, status: OrderStatus.accepted);
  }

  @override
  Future<Order> markReady(String orderId) async => ready;
  @override
  Future<Order> handoverOrder(
      {required String stallId, required String orderId}) async {
    throw handoverError!;
  }
}

class ApiFake extends VendorApi {
  ApiFake(super.prefs);
  final calls = <(String, Map<String, dynamic>?)>[];
  Object? error;
  bool offlineSupported = true;
  final bill = <String, dynamic>{
    'id': '1',
    'billNo': 'A1',
    'pickupCode': '123',
    'stallId': '1',
    'items': [
      {
        'productId': '2',
        'name': 'Dosa',
        'price': 20,
        'quantity': 1,
        'note': 'Less spicy'
      }
    ],
    'total': 20,
    'status': 'ready',
    'createdAt': DateTime.now().toUtc().toIso8601String()
  };
  @override
  Future<Map<String, dynamic>> get(String path,
          {Map<String, dynamic>? query}) async =>
      path == '/vendor/stall'
          ? {
              'stall': {
                'capabilities': {'offlineHandover': offlineSupported}
              }
            }
          : {
              'bills': [bill]
            };
  @override
  Future<Map<String, dynamic>> post(String path,
      [Map<String, dynamic>? body]) async {
    calls.add((path, body));
    if (error != null) throw error!;
    return {
      'bill': {...bill, 'status': 'collected'}
    };
  }
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  late SharedPreferences prefs;
  setUp(() async {
    SharedPreferences.setMockInitialValues({
      'auth_token': 'test',
      'vendor_json': jsonEncode({'id': 'staff'})
    });
    prefs = await SharedPreferences.getInstance();
  });

  test('arrivals, ready and collection never auto-accept waiting orders',
      () async {
    final repo = OrdersFake();
    final cubit = OrdersCubit(repo, RealtimeService(repo), AudioService(),
        TtsService(), LocalStorageService(prefs));
    await cubit.loadOrders('1');
    final queued =
        repo.ready.copyWith(id: 'queued', status: OrderStatus.placed);
    cubit.onRealtimeEvent(queued, 'new_order');
    cubit.onRealtimeEvent(queued, 'new_order');
    await cubit.markReady('ready');
    await cubit.markCollected('ready');
    expect(repo.accepts, 0);
    expect(
        (cubit.state as OrdersLoaded).newOrders.map((o) => o.id), ['queued']);
    await cubit.acceptOrder('queued');
    expect(repo.accepts, 1);
    await cubit.close();
  });

  test('handover maps raw and normalized errors without fake offline success',
      () async {
    final repo = OrdersFake();
    final service = HandoverService(repo);
    for (final pair in <(String, HandoverOutcome)>[
      ('ALREADY_COLLECTED', HandoverOutcome.alreadyCollected),
      ('ORDER_ALREADY_COLLECTED', HandoverOutcome.alreadyCollected),
      ('BILL_NOT_ACTIVE', HandoverOutcome.cancelled),
      ('CODE_WRONG', HandoverOutcome.wrongCode),
      ('OTP_WRONG', HandoverOutcome.wrongCode),
      ('CODE_LOCKED', HandoverOutcome.error),
      ('NETWORK_ERROR', HandoverOutcome.error),
    ]) {
      repo.handoverError =
          AppException(message: 'Not confirmed', code: pair.$1);
      final result =
          await service.handOver(stallId: '1', order: repo.ready, code: '123');
      expect(result.outcome, pair.$2);
      expect(result.isSuccess, isFalse);
    }
    repo.handoverError = StateError('unexpected');
    expect(
        (await service.handOver(stallId: '1', order: repo.ready, code: '123'))
            .outcome,
        HandoverOutcome.error);
  });

  test('batch accept makes one call and propagates an atomic failure',
      () async {
    final api = ApiFake(prefs)
      ..error =
          const AppException(message: 'Kitchen full', code: 'KITCHEN_FULL');
    await expectLater(
        VendorOperations(api).accept('17'), throwsA(isA<AppException>()));
    expect(api.calls.map((c) => c.$1), ['/vendor/batches/17/accept']);
  });

  test('server delay disables batch decisions', () {
    final batch = VendorBatch.fromJson({
      'id': 7,
      'label': 'AA',
      'status': 'awaiting_acceptance',
      'billCount': 20,
      'items': [],
      'delayedUntil':
          DateTime.now().add(const Duration(minutes: 10)).toIso8601String()
    });
    expect(batch.id, '7');
    expect(batch.canDecide, isFalse);
  });

  test('offline persistence deduplicates concurrent writes and survives logout',
      () async {
    final store = OfflineHandoverStore(prefs);
    await Future.wait([
      store.enqueue('staff', '1', '1', '123'),
      store.enqueue('staff', '1', '1', '123'),
      store.enqueue('staff', '1', '2', '124')
    ]);
    await LocalStorageService(prefs).clearSession();
    expect(OfflineHandoverStore(prefs).entries('staff', '1'), hasLength(2));
    expect(store.entries('other', '1'), isEmpty);
    expect(store.entries('staff', '2'), isEmpty);
  });

  test(
      'offline queue replays timestamp, keeps conflicts, removes confirmed duplicates',
      () async {
    final api = ApiFake(prefs);
    final store = OfflineHandoverStore(prefs);
    final repo = RemoteOrderRepository(api, store);
    await repo.getOrders(stallId: '1');
    api.error = AppException.network();
    await expectLater(
        repo.collectOrder(orderId: '1', otp: '123'),
        throwsA(isA<AppException>()
            .having((e) => e.code, 'code', 'OFFLINE_QUEUED')));
    final saved = store.entries('staff', '1').single;
    api.error =
        const AppException(message: 'Cancelled', code: 'BILL_NOT_ACTIVE');
    await repo.syncHandovers();
    expect(store.entries('staff', '1').single['error'], 'Cancelled');
    expect(api.calls.last.$2?['offlineAt'], saved['offlineAt']);
    api.error = const AppException(
        message: 'Already collected', code: 'ALREADY_COLLECTED');
    await repo.syncHandovers(retryFailed: true);
    expect(store.entries('staff', '1'), isEmpty);
    repo.disconnect();
  });

  test('old backend never receives untracked offline reconciliation', () async {
    final api = ApiFake(prefs)..offlineSupported = false;
    final store = OfflineHandoverStore(prefs);
    final repo = RemoteOrderRepository(api, store);
    await repo.getOrders(stallId: '1');
    api.error = AppException.network();
    await expectLater(
        repo.collectOrder(orderId: '1', otp: '123'),
        throwsA(isA<AppException>()
            .having((e) => e.code, 'code', 'NETWORK_ERROR')));
    expect(store.entries('staff', '1'), isEmpty);
    repo.disconnect();
  });
}
