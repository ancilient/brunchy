// Screen 06e: confirm a Mom's Kitchen delivery address. Drag the map under the pin, add the flat or room, save.
import 'package:flutter/material.dart';
import 'package:google_maps_flutter/google_maps_flutter.dart';

import '../api/api_client.dart';
import '../places/location.dart';
import '../state/app_scope.dart';
import '../state/models.dart';
import '../ui/icons.dart';
import '../ui/theme.dart';

/// Used when neither the phone nor the college gives a starting point: the whole of India.
const _india = LatLng(20.5937, 78.9629);

class AddressMapScreen extends StatefulWidget {
  const AddressMapScreen({super.key, this.start});
  /// Where the pin starts: the phone's position, or the college. Null starts zoomed out over India.
  final GeoPoint? start;
  @override
  State<AddressMapScreen> createState() => _AddressMapScreenState();
}

class _AddressMapScreenState extends State<AddressMapScreen> {
  late LatLng _pin = widget.start == null ? _india : LatLng(widget.start!.lat, widget.start!.lng);
  final _house = TextEditingController();
  final _landmark = TextEditingController();
  final _street = TextEditingController();
  final _city = TextEditingController();
  final _pincode = TextEditingController();
  String _label = 'hostel';
  bool _looking = false;
  /// Street, city and pincode stay as one line until the geocoder misses or the student taps Change.
  bool _editingAddress = false;
  bool _saving = false;

  @override
  void initState() {
    super.initState();
    if (widget.start == null) {
      _editingAddress = true;
    } else {
      _lookUp();
    }
  }

  @override
  void dispose() {
    for (final c in [_house, _landmark, _street, _city, _pincode]) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> _lookUp() async {
    setState(() => _looking = true);
    final found = await addressAt((lat: _pin.latitude, lng: _pin.longitude));
    if (!mounted) return;
    setState(() {
      _looking = false;
      if (found == null) {
        _editingAddress = true;
        return;
      }
      _street.text = found.street;
      _city.text = found.city;
      _pincode.text = found.pincode;
      if (found.street.isEmpty || found.pincode.length != 6) _editingAddress = true;
    });
  }

  String? _problem() {
    if (_house.text.trim().isEmpty) return 'Add your flat, room or hostel block.';
    if (_street.text.trim().length < 3) return 'Add the street or area.';
    if (_city.text.trim().length < 2) return 'Add the city.';
    if (!RegExp(r'^[1-9]\d{5}$').hasMatch(_pincode.text.trim())) return 'Pincode is 6 digits.';
    if (_pin == _india) return 'Move the map so the pin sits on your building.';
    return null;
  }

  Future<void> _save() async {
    final problem = _problem();
    if (problem != null) {
      await showAlert(context, problem);
      return;
    }
    setState(() => _saving = true);
    try {
      await AppScope.read(context).saveAddress(DeliveryAddress(
        label: _label,
        house: _house.text.trim(),
        street: _street.text.trim(),
        landmark: _landmark.text.trim().isEmpty ? null : _landmark.text.trim(),
        city: _city.text.trim(),
        pincode: _pincode.text.trim(),
        latitude: _pin.latitude,
        longitude: _pin.longitude,
      ));
      if (mounted) Navigator.pop(context, true);
    } on ApiException catch (e) {
      if (mounted) await showAlert(context, e.message);
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final pad = MediaQuery.of(context).padding;
    return Scaffold(
      backgroundColor: Colors.white,
      body: Column(children: [
        SizedBox(height: 360 + pad.top, child: _map(pad.top)),
        Expanded(
          child: SingleChildScrollView(
            padding: EdgeInsets.fromLTRB(20, 20, 20, 20 + pad.bottom),
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              txt('Confirm delivery address', 17, w: w7, font: F.display),
              const SizedBox(height: 14),
              if (_editingAddress) ...[
                _field('Street or area *', _street, hint: 'e.g. Rajiv Gandhi Salai'),
                Row(children: [
                  Expanded(child: _field('City *', _city, hint: 'e.g. Chennai')),
                  const SizedBox(width: 12),
                  Expanded(child: _field('Pincode *', _pincode, hint: '600119', number: true)),
                ]),
              ] else
                _detectedAddress(),
              _field('Flat / room / hostel block *', _house, hint: 'e.g. Room 214, Hostel B'),
              _field('Landmark (optional)', _landmark, hint: 'e.g. Near the main gate'),
              txt('Save as', 10, w: w5, color: C.slate600),
              const SizedBox(height: 8),
              Row(children: [
                for (final l in const ['home', 'hostel', 'work']) ...[_labelChip(l), const SizedBox(width: 8)],
              ]),
              const SizedBox(height: 20),
              GradientButton(
                onTap: _saving ? null : _save,
                padding: const EdgeInsets.symmetric(vertical: 15),
                child: _saving
                    ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2, color: C.espresso))
                    : txt('Save address', 14, w: w6, color: C.espresso),
              ),
            ]),
          ),
        ),
      ]),
    );
  }

  Widget _map(double top) => Stack(children: [
        GoogleMap(
          initialCameraPosition: CameraPosition(target: _pin, zoom: widget.start == null ? 4 : 17),
          onCameraMove: (p) => _pin = p.target,
          onCameraIdle: _lookUp,
          myLocationEnabled: false,
          zoomControlsEnabled: false,
          mapToolbarEnabled: false,
        ),
        // The pin stays in the middle; the map moves under it.
        IgnorePointer(
          child: Center(
            child: Padding(
              padding: const EdgeInsets.only(bottom: 56),
              child: Column(mainAxisSize: MainAxisSize.min, children: [
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                  decoration: BoxDecoration(color: C.espresso, borderRadius: BorderRadius.circular(12)),
                  child: txt(_looking ? 'Finding address…' : 'Deliver here', 11, w: w6, color: Colors.white),
                ),
                const SizedBox(height: 6),
                Container(
                  width: 44,
                  height: 44,
                  decoration: BoxDecoration(color: C.honey, borderRadius: BorderRadius.circular(14), boxShadow: C.softShadow(0.2)),
                  alignment: Alignment.center,
                  child: const LIcon('MapPin', size: 22, color: C.espresso),
                ),
              ]),
            ),
          ),
        ),
        Positioned(
          left: 16,
          top: top + 12,
          child: Tap(
            onTap: () => Navigator.pop(context),
            child: Container(
              width: 40,
              height: 40,
              decoration: BoxDecoration(color: Colors.white, shape: BoxShape.circle, boxShadow: C.softShadow(0.15)),
              alignment: Alignment.center,
              child: const LIcon('ArrowLeft', size: 20, color: C.espresso),
            ),
          ),
        ),
      ]);

  Widget _detectedAddress() => Padding(
        padding: const EdgeInsets.only(bottom: 14),
        child: Row(children: [
          Container(
            width: 36,
            height: 36,
            decoration: BoxDecoration(color: C.honeyLight, borderRadius: BorderRadius.circular(11)),
            alignment: Alignment.center,
            child: const LIcon('MapPin', size: 18, color: C.espresso),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              txt(_looking ? 'Finding address…' : _street.text, 13, w: w6, maxLines: 1),
              txt('${_city.text} ${_pincode.text}', 10, color: C.slate500),
            ]),
          ),
          Tap(onTap: () => setState(() => _editingAddress = true), child: txt('Change', 12, w: w6, color: C.espresso)),
        ]),
      );

  Widget _field(String label, TextEditingController c, {required String hint, bool number = false}) => Padding(
        padding: const EdgeInsets.only(bottom: 14),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          txt(label, 10, w: w5, color: C.slate600),
          const SizedBox(height: 6),
          TextField(
            controller: c,
            keyboardType: number ? TextInputType.number : TextInputType.streetAddress,
            maxLength: number ? 6 : null,
            style: ts(13),
            decoration: InputDecoration(
              hintText: hint,
              hintStyle: ts(12, color: C.slate400),
              counterText: '',
              isDense: true,
              contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 13),
              enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(14), borderSide: const BorderSide(color: C.slate200, width: 1.5)),
              focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(14), borderSide: const BorderSide(color: C.honey, width: 1.5)),
            ),
          ),
        ]),
      );

  Widget _labelChip(String l) {
    final on = _label == l;
    return Tap(
      onTap: () => setState(() => _label = l),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
        decoration: BoxDecoration(
          color: on ? C.espresso : Colors.white,
          borderRadius: BorderRadius.circular(20),
          border: on ? null : Border.all(color: C.slate200, width: 1.5),
        ),
        child: txt('${l[0].toUpperCase()}${l.substring(1)}', 12, w: w6, color: on ? Colors.white : C.slate700),
      ),
    );
  }
}
