class VendorBatch {
  VendorBatch.fromJson(Map<String, dynamic> json)
      : id = json['id'].toString(),
        label = json['label'] as String,
        status = json['status'] as String,
        billCount = (json['billCount'] as num).toInt(),
        delayedUntil = DateTime.tryParse('${json['delayedUntil']}'),
        items = List<Map<String, dynamic>>.from(json['items'] as List),
        notes = List<Map<String, dynamic>>.from(json['notes'] as List? ?? []),
        bills = List<Map<String, dynamic>>.from(json['bills'] as List? ?? []),
        workload = (json['workload'] as Map?)?['level'] as String? ?? 'unknown';

  final String id, label, status, workload;
  final int billCount;
  final DateTime? delayedUntil;
  final List<Map<String, dynamic>> items, notes, bills;

  bool get delayed => delayedUntil?.isAfter(DateTime.now()) ?? false;
  bool get canDecide =>
      !delayed &&
      billCount > 0 &&
      const ['open', 'awaiting_acceptance'].contains(status);
}

class BatchBoard {
  BatchBoard.fromJson(Map<String, dynamic> json)
      : batches = (json['batches'] as List)
            .map((b) => VendorBatch.fromJson(Map<String, dynamic>.from(b)))
            .toList(),
        pendingInKitchen = (json['pendingInKitchen'] as num).toInt(),
        batchSize = ((json['settings'] as Map)['batchSize'] as num).toInt(),
        batchCloseMin =
            ((json['settings'] as Map)['batchCloseMin'] as num).toInt(),
        nextBatchAfter =
            DateTime.tryParse('${(json['settings'] as Map)['nextBatchAfter']}');

  final List<VendorBatch> batches;
  final int pendingInKitchen, batchSize, batchCloseMin;
  final DateTime? nextBatchAfter;
}
