import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:brunchy_vendor/data/models/vendor_batch.dart';
import 'package:brunchy_vendor/data/remote/vendor_operations.dart';
import 'package:brunchy_vendor/features/batches/batches_screen.dart';
import 'package:brunchy_vendor/features/dashboard/closing_screen.dart';
import 'package:brunchy_vendor/features/orders/order_history_screen.dart';
import '../unit/client_operations_test.dart' show ApiFake;

class OperationsFake extends VendorOperations {
  OperationsFake(super.api);
  bool accepted = false;
  bool canCorrect = false;
  @override
  Future<BatchBoard> batches() async => BatchBoard.fromJson({
        'batches': accepted
            ? []
            : [
                {
                  'id': '1',
                  'label': 'A',
                  'status': 'awaiting_acceptance',
                  'billCount': 2,
                  'items': [
                    {'productId': '1', 'name': 'Dosa', 'quantity': 3}
                  ],
                  'notes': [
                    {
                      'billId': '1',
                      'orderCode': 'ORD-1',
                      'productName': 'Dosa',
                      'note': 'Less spicy'
                    }
                  ],
                  'bills': [],
                  'workload': {'level': 'normal'}
                }
              ],
        'pendingInKitchen': 12,
        'settings': {'batchSize': 20, 'batchCloseMin': 3},
      });
  @override
  Future<void> accept(String id) async {
    accepted = true;
  }

  @override
  Future<Map<String, dynamic>> history(String id) async => {
        'history': [
          {
            'action': 'handover',
            'name': 'Vendor',
            'createdAt': '2026-12-09T07:00:00Z',
            'oldValue': {'status': 'ready'},
            'newValue': {'status': 'collected'}
          }
        ],
        'permissions': {'correctOrders': canCorrect}
      };
  @override
  Future<Map<String, dynamic>> closing(String date) async => {
        'date': date,
        'closed': {'closedAt': '2026-12-09T07:00:00Z'},
        'orders': {'placed': 186, 'collected': 179, 'cancelled': 7},
        'sales': {'food': 12450, 'total': 12450},
        'payments': [],
        'refunds': [],
        'fees': {},
        'settlement': {},
        'exceptions': [],
      };
}

void main() {
  late OperationsFake operations;
  setUp(() async {
    SharedPreferences.setMockInitialValues({});
    operations = OperationsFake(ApiFake(await SharedPreferences.getInstance()));
  });
  testWidgets('review shows totals and notes before accepting entire batch',
      (tester) async {
    tester.view.physicalSize = const Size(390, 844);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    await tester
        .pumpWidget(MaterialApp(home: BatchesScreen(operations: operations)));
    await tester.pumpAndSettle();
    expect(operations.accepted, isFalse);
    await tester.tap(find.text('Batch A • 2 orders'));
    await tester.pumpAndSettle();
    expect(find.text('Dosa: Less spicy'), findsOneWidget);
    expect(
        find.text('Already in kitchen / awaiting pickup: 12'), findsOneWidget);
    await tester.ensureVisible(find.text('Accept All Orders'));
    await tester.tap(find.text('Accept All Orders'));
    await tester.pumpAndSettle();
    expect(operations.accepted, isTrue);
    expect(find.text('No batches waiting for review.'), findsOneWidget);
    expect(tester.takeException(), isNull);
    await tester.pumpWidget(const SizedBox());
  });
  testWidgets('history hides unauthorized correction', (tester) async {
    await tester.pumpWidget(MaterialApp(
        home: OrderHistoryScreen(billId: '1', operations: operations)));
    await tester.pumpAndSettle();
    expect(find.text('Manual collection correction'), findsNothing);
    expect(find.text('handover'), findsOneWidget);
    operations.canCorrect = true;
    await tester.tap(find.byTooltip('Refresh'));
    await tester.pumpAndSettle();
    expect(find.text('Manual collection correction'), findsOneWidget);
  });
  testWidgets('closed statement shows completed sales and disables close',
      (tester) async {
    tester.view.physicalSize = const Size(320, 700);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    await tester
        .pumpWidget(MaterialApp(home: ClosingScreen(operations: operations)));
    await tester.pumpAndSettle();
    expect(find.text('Day closed • Saved statement'), findsOneWidget);
    await tester.scrollUntilVisible(find.text('Close day'), 500);
    expect(
        tester
            .widget<FilledButton>(
                find.widgetWithText(FilledButton, 'Close day'))
            .onPressed,
        isNull);
    expect(tester.takeException(), isNull);
  });
}
