import 'dart:convert';
import 'package:shared_preferences/shared_preferences.dart';
import '../core/errors/app_exception.dart';

/// Entries stay scoped to the staff account and stall that recorded the handover.
/// Failed reconciliation is retained for review, never presented as collected.
class OfflineHandoverStore {
  OfflineHandoverStore(this.prefs);
  final SharedPreferences prefs;
  Future<void> _tail = Future.value();

  String key(String staffId, String stallId) =>
      'handover_queue_${staffId}_$stallId';
  List<Map<String, dynamic>> entries(String staffId, String stallId) =>
      (jsonDecode(prefs.getString(key(staffId, stallId)) ?? '[]') as List)
          .map((e) => Map<String, dynamic>.from(e))
          .toList();

  Future<void> _change(String staffId, String stallId,
      void Function(List<Map<String, dynamic>>) mutate) {
    final work = _tail.then((_) async {
      final list = entries(staffId, stallId);
      mutate(list);
      if (!await prefs.setString(key(staffId, stallId), jsonEncode(list))) {
        throw const AppException(
            message:
                'Could not save the handover on this device. Keep a manual record and contact the manager.',
            code: 'LOCAL_SAVE_FAILED');
      }
    });
    _tail = work.catchError((Object _) {});
    return work;
  }

  Future<void> enqueue(
          String staffId, String stallId, String billId, String code) =>
      _change(staffId, stallId, (list) {
        if (list.any((e) => e['billId'] == billId)) return;
        list.add({
          'billId': billId,
          'code': code,
          'offlineAt': DateTime.now().toUtc().toIso8601String(),
          'error': null
        });
      });
  Future<void> remove(String staffId, String stallId, String billId) => _change(
      staffId,
      stallId,
      (list) => list.removeWhere((e) => e['billId'] == billId));
  Future<void> fail(
          String staffId, String stallId, String billId, String message) =>
      _change(staffId, stallId, (list) {
        for (final e in list) {
          if (e['billId'] == billId) e['error'] = message;
        }
      });
}
