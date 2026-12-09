import '../models/vendor_batch.dart';
import 'vendor_api.dart';

/// V1 integration contract. All mutations and financial calculations belong to the server.
class VendorOperations {
  VendorOperations(this.api);
  final VendorApi api;

  Future<BatchBoard> batches() async =>
      BatchBoard.fromJson(await api.get('/vendor/batches'));
  Future<void> accept(String id) async {
    await api.post('/vendor/batches/${Uri.encodeComponent(id)}/accept');
  }

  Future<void> decline(String id, String reason) async {
    await api.post('/vendor/batches/${Uri.encodeComponent(id)}/decline',
        {'reason': reason});
  }

  Future<void> delay(int minutes) async {
    await api.post('/vendor/batches/delay', {'minutes': minutes});
  }

  Future<void> settings(int size, int minutes) async {
    await api.patch('/vendor/stall/settings',
        {'batchSize': size, 'batchCloseMin': minutes});
  }

  Future<Map<String, dynamic>> closing(String date) =>
      api.get('/vendor/reports/closing', query: {'date': date});
  Future<void> closeDay(String date, {bool confirmPending = false}) async {
    await api.post(
        '/vendor/day/close', {'date': date, 'confirmPending': confirmPending});
  }

  Future<Map<String, dynamic>> history(String id) =>
      api.get('/vendor/bills/${Uri.encodeComponent(id)}/history');
  Future<void> manualCollect(String id, String code, String reason) async {
    await api.post('/vendor/bills/${Uri.encodeComponent(id)}/manual-collect',
        {'code': code, 'reason': reason});
  }
}
