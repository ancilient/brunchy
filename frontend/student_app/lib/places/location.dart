// The phone's position and the street address under a map pin. Permission is asked only when the student taps
// "Use my location"; nothing here runs at app start.
import 'package:geocoding/geocoding.dart';
import 'package:geolocator/geolocator.dart';

/// Why the position could not be read, worded for the student.
class LocationUnavailable implements Exception {
  const LocationUnavailable(this.message, {this.openSettings = false});
  final String message;
  /// The student said "never ask again": only the phone's Settings can turn it back on.
  final bool openSettings;
}

typedef GeoPoint = ({double lat, double lng});

Future<GeoPoint> currentPosition() async {
  if (!await Geolocator.isLocationServiceEnabled()) {
    throw const LocationUnavailable('Location is off on this phone. Turn it on, or search instead.');
  }
  var permission = await Geolocator.checkPermission();
  if (permission == LocationPermission.denied) permission = await Geolocator.requestPermission();
  if (permission == LocationPermission.deniedForever) {
    throw const LocationUnavailable('Brunchy is not allowed to use your location. You can allow it in Settings.', openSettings: true);
  }
  if (permission == LocationPermission.denied) {
    throw const LocationUnavailable('No problem, you can search instead.');
  }
  final p = await Geolocator.getCurrentPosition(locationSettings: const LocationSettings(accuracy: LocationAccuracy.high, timeLimit: Duration(seconds: 15)));
  return (lat: p.latitude, lng: p.longitude);
}

Future<void> openLocationSettings() => Geolocator.openAppSettings();

/// Street, city and pincode at a point, from the phone's own geocoder (free, no API key). Null when it finds nothing.
Future<({String street, String city, String pincode})?> addressAt(GeoPoint at) async {
  try {
    final places = await Geocoding().placemarkFromCoordinates(at.lat, at.lng);
    if (places.isEmpty) return null;
    final p = places.first;
    final street = [p.subLocality, p.thoroughfare, p.street].whereType<String>().where((s) => s.isNotEmpty).toSet().take(2).join(', ');
    return (street: street, city: p.locality ?? p.subAdministrativeArea ?? '', pincode: p.postalCode ?? '');
  } catch (_) {
    return null; // no network or no geocoder on this phone: the student types it in
  }
}
