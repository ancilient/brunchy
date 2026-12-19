// Screen 06c: "Choose your college". Search by name or city, or let the phone's position put the nearest first.
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import '../api/api_client.dart';
import '../places/location.dart';
import '../state/app_scope.dart';
import '../state/models.dart';
import '../ui/icons.dart';
import '../ui/theme.dart';

/// Opens the sheet; resolves to the college the student picked, or null if they closed it.
/// [useLocation] starts with the nearest-first list (the "Use my location" button on the screen behind).
Future<College?> showCollegeSheet(BuildContext context, {bool useLocation = false}) => showModalBottomSheet<College>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.white,
      barrierColor: C.a(C.espresso, 0.4),
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(28))),
      builder: (_) => _CollegeSheet(useLocation: useLocation),
    );

class _CollegeSheet extends StatefulWidget {
  const _CollegeSheet({required this.useLocation});
  final bool useLocation;
  @override
  State<_CollegeSheet> createState() => _CollegeSheetState();
}

class _CollegeSheetState extends State<_CollegeSheet> {
  final _search = TextEditingController();
  Timer? _debounce;
  List<College> _colleges = const [];
  GeoPoint? _here;
  bool _loading = true;
  bool _locating = false;
  String? _error;
  int _request = 0; // answers to older searches are dropped

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => widget.useLocation ? _locate() : _load());
  }

  @override
  void dispose() {
    _debounce?.cancel();
    _search.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    final ticket = ++_request;
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final list = await AppScope.read(context).findColleges(query: _search.text, lat: _here?.lat, lng: _here?.lng);
      if (mounted && ticket == _request) setState(() => _colleges = list);
    } on ApiException catch (e) {
      if (mounted && ticket == _request) setState(() => _error = e.message);
    } finally {
      if (mounted && ticket == _request) setState(() => _loading = false);
    }
  }

  void _onSearch(String _) {
    _debounce?.cancel();
    _debounce = Timer(const Duration(milliseconds: 300), _load);
  }

  Future<void> _locate() async {
    setState(() => _locating = true);
    try {
      _here = await currentPosition();
    } on LocationUnavailable catch (e) {
      if (mounted) _showLocationProblem(e);
    } catch (_) {
      if (mounted) _showLocationProblem(const LocationUnavailable('Could not find your location. Search instead.'));
    } finally {
      if (mounted) setState(() => _locating = false);
    }
    if (mounted) await _load();
  }

  void _showLocationProblem(LocationUnavailable e) {
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(
      content: Text(e.message),
      action: e.openSettings ? SnackBarAction(label: 'Settings', onPressed: openLocationSettings) : null,
    ));
  }

  Future<void> _askToAdd() async {
    final email = AppScope.read(context).supportEmail;
    if (email == null) return;
    final uri = Uri(scheme: 'mailto', path: email, queryParameters: {'subject': 'Please add my college to Brunchy'});
    await launchUrl(uri);
  }

  @override
  Widget build(BuildContext context) {
    final mine = AppScope.of(context).currentUser.collegeId;
    final inset = MediaQuery.of(context).viewInsets.bottom;
    return Padding(
      padding: EdgeInsets.only(bottom: inset),
      child: ConstrainedBox(
        constraints: BoxConstraints(maxHeight: MediaQuery.of(context).size.height * 0.8),
        child: Padding(
          padding: const EdgeInsets.fromLTRB(20, 12, 20, 24),
          child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Center(child: Container(width: 40, height: 4, decoration: BoxDecoration(color: C.slate200, borderRadius: BorderRadius.circular(2)))),
            const SizedBox(height: 14),
            txt('Choose your college', 17, w: w7, font: F.display),
            const SizedBox(height: 14),
            TextField(
              controller: _search,
              onChanged: _onSearch,
              textInputAction: TextInputAction.search,
              style: ts(13),
              decoration: InputDecoration(
                hintText: 'Search college or city',
                hintStyle: ts(12, color: C.slate500),
                prefixIcon: const Padding(padding: EdgeInsets.all(12), child: LIcon('Search', size: 18, color: C.slate500)),
                filled: true,
                fillColor: C.slate100,
                contentPadding: const EdgeInsets.symmetric(vertical: 12),
                border: OutlineInputBorder(borderRadius: BorderRadius.circular(14), borderSide: BorderSide.none),
              ),
            ),
            const SizedBox(height: 6),
            Tap(
              onTap: _locating ? null : _locate,
              child: Padding(
                padding: const EdgeInsets.symmetric(vertical: 8),
                child: Row(children: [
                  _iconBox(_locating ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2, color: C.espresso)) : const LIcon('LocateFixed', size: 18, color: C.espresso)),
                  const SizedBox(width: 12),
                  Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    txt('Use my current location', 13, w: w6),
                    txt(_here == null ? 'Finds the nearest college' : 'Showing the nearest first', 10, color: C.slate500),
                  ]),
                ]),
              ),
            ),
            const SizedBox(height: 8),
            txt(_here == null ? 'COLLEGES ON BRUNCHY' : 'SUGGESTED NEAR YOU', 9, w: w6, color: C.slate500, spacing: 0.6),
            const SizedBox(height: 6),
            Flexible(child: _list(mine)),
            if (AppScope.of(context).supportEmail != null) ...[
              const SizedBox(height: 12),
              Tap(
                onTap: _askToAdd,
                child: Text.rich(
                  TextSpan(style: ts(11, color: C.slate500), children: [
                    const TextSpan(text: "Don't see your college? "),
                    TextSpan(text: 'Ask us to add it', style: ts(11, w: w6, color: C.espresso)),
                  ]),
                  textAlign: TextAlign.center,
                ),
              ),
            ],
          ]),
        ),
      ),
    );
  }

  Widget _list(int? mine) {
    if (_loading && _colleges.isEmpty) {
      return const Padding(padding: EdgeInsets.all(24), child: Center(child: CircularProgressIndicator(color: C.honey)));
    }
    if (_error != null) return Padding(padding: const EdgeInsets.all(16), child: txt(_error!, 12, color: C.rose600, align: TextAlign.center));
    if (_colleges.isEmpty) {
      return Padding(padding: const EdgeInsets.all(16), child: txt('No college matches "${_search.text.trim()}".', 12, color: C.slate500, align: TextAlign.center));
    }
    return ListView.separated(
      shrinkWrap: true,
      itemCount: _colleges.length,
      separatorBuilder: (_, __) => const SizedBox(height: 6),
      itemBuilder: (_, i) => _collegeRow(_colleges[i], _colleges[i].id == mine),
    );
  }

  Widget _collegeRow(College c, bool selected) {
    final details = [
      if (c.city.isNotEmpty) c.city,
      if (c.distanceMeters != null) _distance(c.distanceMeters!),
      '${c.canteenCount} ${c.canteenCount == 1 ? 'canteen' : 'canteens'}',
    ].join(' · ');
    return Tap(
      onTap: () => Navigator.pop(context, c),
      child: Container(
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(color: selected ? C.honeyLight : Colors.white, borderRadius: BorderRadius.circular(16)),
        child: Row(children: [
          _iconBox(const LIcon('GraduationCap', size: 18, color: C.espresso), bg: selected ? Colors.white : C.slate100),
          const SizedBox(width: 12),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              txt(c.name, 13, w: w6, maxLines: 1),
              txt(details, 10, color: C.slate500, maxLines: 1),
            ]),
          ),
          Container(
            width: 20,
            height: 20,
            decoration: BoxDecoration(
              shape: BoxShape.circle,
              color: Colors.white,
              border: Border.all(color: selected ? C.espresso : C.slate300, width: selected ? 6 : 2),
            ),
          ),
        ]),
      ),
    );
  }
}

String _distance(int m) => m < 1000 ? '$m m' : '${(m / 1000).toStringAsFixed(m < 10000 ? 1 : 0)} km';

Widget _iconBox(Widget child, {Color bg = C.honeyLight}) => Container(
      width: 38,
      height: 38,
      decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(12)),
      alignment: Alignment.center,
      child: child,
    );
