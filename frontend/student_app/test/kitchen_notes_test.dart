import 'package:flutter_test/flutter_test.dart';
import 'package:brunchy/state/models.dart';
import 'package:brunchy/api/mappers.dart';

import 'payments_test.dart' show billJson;

void main() {
  test('cart notes survive persistence; old carts remain compatible', () {
    final line = CartLine(productId: 1, quantity: 2, note: 'Less spicy');
    expect(CartLine.fromJson(line.toJson()).note, 'Less spicy');
    expect(CartLine.fromJson({'product_id': 1, 'quantity': 2}).note, '');
  });
  test('kitchen note survives API and receipt persistence', () {
    final json = billJson();
    (json['items'] as List).first['note'] = 'No onion';
    final item = billFromApi(json).items.single;
    expect(item.note, 'No onion');
    expect(BillItem.fromJson(item.toJson()).note, 'No onion');
  });
}
