import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'injection_container.dart';
import 'app.dart';
import 'core/router/app_router.dart';
import 'data/remote/vendor_api.dart';
import 'features/orders/orders_cubit.dart';
import 'services/local_storage_service.dart';

void main() async {
  WidgetsFlutterBinding.ensureInitialized();
  SystemChrome.setPreferredOrientations([DeviceOrientation.portraitUp]);
  await initDependencies();
  if (!kUseMock) sl<VendorApi>().onSessionExpired = _onSessionExpired;
  runApp(const BrunchyVendorApp());
}

bool _handlingExpiry = false;

/// The server no longer accepts this sign-in (refresh token expired or revoked):
/// do what the Log Out button does and open the login screen, instead of
/// leaving the vendor on a "Please log in again" error with a Retry that cannot work.
Future<void> _onSessionExpired() async {
  if (_handlingExpiry) return;
  _handlingExpiry = true;
  try {
    await sl<OrdersCubit>().stopSession();
    await sl<LocalStorageService>().clearSession();
    appRouter.go('/login');
  } finally {
    _handlingExpiry = false;
  }
}
