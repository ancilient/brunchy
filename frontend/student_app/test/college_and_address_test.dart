import 'package:brunchy/api/mappers.dart';
import 'package:brunchy/state/models.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('a canteen keeps its college and location from the server', () {
    final c = canteenFromApi({
      'id': '2',
      'collegeId': '1',
      'name': 'Advance Block Canteen',
      'location': 'Block 3',
      'openingTime': '08:00',
      'closingTime': '17:30',
      'takingOrders': true,
    });
    expect(c.collegeId, 1);
    expect(c.location, 'Block 3');
    expect(c.status, 'open');
  });

  test('older servers without colleges still give a usable canteen', () {
    final c = canteenFromApi({'id': '1', 'name': 'Main Canteen', 'openingTime': '07:30', 'closingTime': '18:00'});
    expect(c.collegeId, isNull);
    expect(c.location, '');
  });

  test('the college list reads distance only when the server sent one', () {
    final near = collegeFromApi({'id': '1', 'name': 'Sathyabama Institute', 'city': 'Chennai', 'canteenCount': 2, 'distanceMeters': 312});
    final listed = collegeFromApi({'id': '3', 'name': 'Far College', 'city': 'Delhi', 'canteenCount': 1, 'distanceMeters': null});
    expect(near.distanceMeters, 312);
    expect(near.canteenCount, 2);
    expect(listed.distanceMeters, isNull);
  });

  test('the student keeps their college across app restarts', () {
    final u = userFromApi({'id': '7', 'name': 'Ravi', 'email': 'ravi@sathyabama.ac.in', 'collegeId': '1'});
    expect(u.collegeId, 1);
    expect(UserProfile.fromJson(u.toJson()).collegeId, 1);
    expect(userFromApi({'id': '8', 'name': 'Meena', 'collegeId': null}).collegeId, isNull);
  });

  test('a saved address reads as one line and goes back to the server unchanged', () {
    final a = addressFromApi({
      'id': '4',
      'label': 'hostel',
      'house': 'Room 214, Hostel B',
      'street': 'Rajiv Gandhi Salai',
      'landmark': 'Near the main gate',
      'city': 'Chennai',
      'pincode': '600119',
      'latitude': 12.873,
      'longitude': 80.2219,
    });
    expect(a.oneLine, 'Room 214, Hostel B, Rajiv Gandhi Salai, Near the main gate, Chennai 600119');
    expect(a.toApi(), containsPair('pincode', '600119'));
    expect(a.toApi().containsKey('id'), isFalse);
  });
}
