// App state, backed by the Brunchy backend (backend/, contract in docs/api/openapi.yaml).
// The server is the only truth for stock, prices, payment and bill status; this class keeps a copy for the screens,
// plus the cart and choices that only live on the phone. Field and method names match the original demo version,
// so the screens barely changed.
import 'dart:async';
import 'dart:convert';
import 'dart:math';

import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../api/api_client.dart';
import '../api/google_auth.dart';
import '../api/mappers.dart';
import '../api/realtime.dart';
import '../notifications/push_service.dart';
import '../payments/razorpay_checkout.dart';
import '../ui/festive.dart' show christmasThemeLive;
import 'app_update.dart';
import 'menu_data.dart';
import 'models.dart';

const _stateKey = 'brunchy_state_v2'; // cart and choices (v1 was the offline demo)
const _userKey = 'brunchy_user_v2';
const _menuCacheKey = 'brunchy_menu_cache_v1';
const _guidesSeenKey = 'brunchy_guides_seen_v1';
const _forcedFestive = String.fromEnvironment('FESTIVE_THEME');

final _loggedOut = UserProfile(userId: 0, name: '', phone: '', registerNo: '', isLoggedIn: false);

class AppState extends ChangeNotifier {
  AppState._(this._prefs) : api = ApiClient(_prefs) {
    push = PushService(api);
    _realtime = Realtime(api)
      ..onBill = _applyBill
      ..onOrder = _applyOrder
      ..onReconnect = () {
        unawaited(refreshOrders());
        unawaited(refreshInbox());
      };
    api.onSessionExpired = _forgetSession;
  }

  final SharedPreferences _prefs;
  final ApiClient api;
  late final PushService push;
  late final Realtime _realtime;
  List<AppNotification> inboxNotifications = [];
  int inboxUnread = 0;

  List<Canteen> canteens = [];
  List<Stall> stalls = [];
  List<Product> products = [];
  List<Order> orders = [];
  UserProfile currentUser = _loggedOut;
  List<CartLine> cart = [];
  String pickupSlot = 'now';
  int selectedCanteenId = 1;
  /// What the student picked on screen 06: 'canteen' or 'moms_kitchen'. Null until they finish it.
  String? foodChoice;
  int demoClockMultiplier = 1; // kept for the header's demo control; timers now follow the server clock
  double convenienceFee = 0; // the last checkout's convenience fee (₹)
  /// Fee rates (% of the item total) from GET /app-config; the server computes the real amounts at checkout.
  double platformFeePercent = 3;
  double convenienceFeePercent = 3;
  int freeOrdersPerStudent = 2;
  /// Free orders (no platform or convenience fee) this student still has, from GET /me.
  int freeOrdersLeft = 0;
  bool get nextOrderFree => freeOrdersLeft > 0;

  /// Customer Care contacts and the GST number on bills (GET /app-config). Null = not set on the server.
  String? supportEmail;
  String? supportPhone;
  String? supportWhatsapp;
  String? gstin;

  /// Seasonal theme switched on from the admin panel (GET /app-config `festivalTheme`). The server sends it only
  /// between its start and end dates, so it disappears by itself. Only the look changes; its colour is ignored
  /// (the app keeps its own palette). `--dart-define=FESTIVE_THEME=christmas` previews it in a debug build.
  String? festivalThemeName;

  /// Newer app version on the Play Store (banner) or a forced update (GET /app-config).
  late final update = AppUpdate(_prefs);

  bool get christmasTheme =>
      christmasThemeLive(_forcedFestive.isNotEmpty ? _forcedFestive : festivalThemeName, DateTime.now());

  /// True when the last menu refresh failed and the menu shown may be out of date.
  bool menuOffline = false;
  /// True once the menu on screen came from the server (now or a saved copy), not the bundled demo menu.
  bool menuFromServer = false;
  /// True while the menu is being fetched from the server.
  bool menuRefreshing = false;
  /// True once the first orders request after opening the app has finished (success or not).
  bool ordersLoaded = false;

  List<StockShortage> stockShortages = [];
  Order? activePendingOrder;
  /// Checkout `payment` payload from the server (Razorpay key + order id, or mock).
  Map<String, dynamic>? pendingPayment;
  int holdSecondsLeft = 300;
  bool isHoldActive = false;
  int holdExpiredCount = 0;
  Timer? _holdTimer;
  DateTime? _holdExpiresAt;

  // An order the server created with shortages, waiting for the student's "take available / remove" answers.
  int? _unconfirmedOrderId;
  final Map<int, String> _shortageDecisions = {};
  bool _shortagesAnswered = false;

  static Future<AppState> load() async {
    final prefs = await SharedPreferences.getInstance();
    final s = AppState._(prefs);
    s._init();
    unawaited(s.refresh());
    return s;
  }

  void _init() {
    // Show something straight away: the last menu from the server, or the bundled demo menu on first start.
    menuFromServer = _loadMenuJson(_prefs.getString(_menuCacheKey));
    if (!menuFromServer) _loadBundledMenu();

    final rawUser = _prefs.getString(_userKey);
    if (api.hasSession && rawUser != null) {
      try {
        currentUser = UserProfile.fromJson(jsonDecode(rawUser) as Map<String, dynamic>);
      } catch (_) {}
    }

    final raw = _prefs.getString(_stateKey);
    if (raw != null) {
      try {
        final j = jsonDecode(raw) as Map<String, dynamic>;
        cart = (j['cart'] as List).map((e) => CartLine.fromJson(e as Map<String, dynamic>)).toList();
        cart.removeWhere((l) => productById(l.productId) == null);
        selectedCanteenId = (j['selected_canteen_id'] as int?) ?? 1;
        pickupSlot = (j['pickup_slot'] as String?) ?? 'now';
        foodChoice = j['food_choice'] as String?;
      } catch (_) {}
    }
    if (currentUser.isLoggedIn) {
      _realtime.connect();
      unawaited(refreshInbox());
      unawaited(push.initAfterLogin());
    }
  }

  void _save() {
    _prefs.setString(_stateKey, jsonEncode({
      'cart': cart.map((l) => l.toJson()).toList(),
      'selected_canteen_id': selectedCanteenId,
      'pickup_slot': pickupSlot,
      'food_choice': foodChoice,
    }));
  }

  /// Save and redraw. Every change goes through here.
  void _changed() {
    _save();
    notifyListeners();
  }

  // ---------------- loading from the server ----------------

  /// Menu, profile and orders. Called at start, after login, and after payment.
  Future<void> refresh() async {
    await loadAppConfig();
    await refreshMenu();
    if (!currentUser.isLoggedIn) return;
    try {
      final me = await api.get('/me');
      currentUser = userFromApi(me['user'] as Map<String, dynamic>);
      freeOrdersLeft = (me['freeOrdersLeft'] as num?)?.toInt() ?? 0;
      _prefs.setString(_userKey, jsonEncode(currentUser.toJson()));
      // /me only has the college id: the canteen switch shows the college's name.
      if (currentUser.collegeId != null && college == null) await findColleges();
    } on ApiException catch (_) {
      // offline: keep the saved profile
    }
    await refreshOrders();
  }

  /// Customer Care contacts, GST number and fee rates. Public (no login needed); keeps the defaults when offline.
  Future<void> loadAppConfig() async {
    try {
      final r = await api.get('/app-config');
      final support = (r['support'] as Map?)?.cast<String, dynamic>() ?? const {};
      supportEmail = support['email'] as String?;
      supportPhone = support['phone'] as String?;
      supportWhatsapp = support['whatsapp'] as String?;
      gstin = r['gstin'] as String?;
      final fees = (r['fees'] as Map?)?.cast<String, dynamic>() ?? const {};
      platformFeePercent = (fees['platformPercent'] as num?)?.toDouble() ?? platformFeePercent;
      convenienceFeePercent = (fees['conveniencePercent'] as num?)?.toDouble() ?? convenienceFeePercent;
      freeOrdersPerStudent = (fees['freeOrdersPerStudent'] as num?)?.toInt() ?? freeOrdersPerStudent;
      unawaited(update.applyConfig(r));
      final festival = r['festivalTheme'];
      final name = festival is Map ? festival['name'] as String? : null;
      if (name != festivalThemeName) {
        festivalThemeName = name;
        notifyListeners();
      }
    } on ApiException catch (_) {
      // offline or an older server: keep what we have
    }
  }

  Future<void> refreshMenu() async {
    if (!currentUser.isLoggedIn) return; // the menu needs a login
    menuRefreshing = true;
    notifyListeners();
    try {
      final list = await api.get('/canteens');
      final ids = (list['canteens'] as List).map((c) => (c as Map<String, dynamic>)['id'] as String).toList();
      final menus = await Future.wait(ids.map((id) => api.get('/canteens/$id/menu')));
      final cache = jsonEncode({'canteens': list['canteens'], 'menus': menus});
      _loadMenuJson(cache);
      _prefs.setString(_menuCacheKey, cache);
      menuOffline = false;
      menuFromServer = true;
      cart.removeWhere((l) => productById(l.productId) == null);
    } on ApiException catch (_) {
      menuOffline = true;
    }
    menuRefreshing = false;
    _changed();
  }

  bool _loadMenuJson(String? raw) {
    if (raw == null) return false;
    try {
      final j = jsonDecode(raw) as Map<String, dynamic>;
      final distances = {for (final c in _bundled().canteens) c.id: c.distanceMeters};
      final newCanteens = <Canteen>[];
      final newStalls = <Stall>[];
      final newProducts = <Product>[];
      for (final c in (j['canteens'] as List).cast<Map<String, dynamic>>()) {
        final id = int.parse(c['id'] as String);
        newCanteens.add(canteenFromApi(c, distanceMeters: distances[id] ?? 0));
      }
      for (final m in (j['menus'] as List).cast<Map<String, dynamic>>()) {
        final canteenId = int.parse((m['canteen'] as Map<String, dynamic>)['id'] as String);
        for (final st in (m['stalls'] as List).cast<Map<String, dynamic>>()) {
          newStalls.add(stallFromApi(st, canteenId));
          for (final p in (st['products'] as List).cast<Map<String, dynamic>>()) {
            newProducts.add(productFromApi(p, canteenId));
          }
        }
      }
      if (newCanteens.isEmpty) return false;
      canteens = newCanteens;
      stalls = newStalls;
      products = newProducts;
      if (canteenById(selectedCanteenId) == null) selectedCanteenId = canteens.first.id;
      return true;
    } catch (_) {
      return false;
    }
  }

  ({List<Canteen> canteens, List<Stall> stalls, List<Product> products}) _bundled() {
    final menu = jsonDecode(kMenuJson) as Map<String, dynamic>;
    return (
      canteens: (menu['canteens'] as List).map((e) => Canteen.fromJson(e as Map<String, dynamic>)).toList(),
      stalls: (menu['stalls'] as List).map((e) => Stall.fromJson(e as Map<String, dynamic>)).toList(),
      products: (menu['products'] as List).map((e) => Product.fromJson(e as Map<String, dynamic>)).toList(),
    );
  }

  void _loadBundledMenu() {
    final b = _bundled();
    canteens = b.canteens;
    stalls = b.stalls;
    products = b.products;
  }

  Future<void> refreshOrders() async {
    if (!currentUser.isLoggedIn) return;
    try {
      final r = await api.get('/orders?limit=30');
      orders = (r['orders'] as List).map((o) => orderFromApi(o as Map<String, dynamic>)).toList();
    } on ApiException catch (_) {}
    ordersLoaded = true;
    notifyListeners();
  }

  /// A bill changed on the server (vendor accepted, ready, handed over…): update it in place.
  void _applyBill(Map<String, dynamic> json) {
    final bill = billFromApi(json);
    for (final o in orders) {
      final i = o.bills.indexWhere((b) => b.stallOrderId == bill.stallOrderId);
      if (i > -1) {
        final prev = o.bills[i].status;
        o.bills[i] = bill;
        notifyListeners();
        if (bill.status == 'ready' && prev != 'ready') unawaited(refreshInbox());
        return;
      }
    }
    unawaited(refreshOrders()); // a bill we have not seen yet
  }

  void _applyOrder(Map<String, dynamic> json) {
    final order = orderFromApi(json);
    final i = orders.indexWhere((o) => o.orderId == order.orderId);
    if (i > -1) {
      orders[i] = order;
    } else {
      orders.insert(0, order);
    }
    notifyListeners();
  }

  // ---------------- lookups ----------------
  Product? productById(int id) {
    for (final p in products) {
      if (p.id == id) return p;
    }
    return null;
  }

  Stall? stallById(int id) {
    for (final s in stalls) {
      if (s.id == id) return s;
    }
    return null;
  }

  Canteen? canteenById(int id) {
    for (final c in canteens) {
      if (c.id == id) return c;
    }
    return null;
  }

  Canteen? get cartCanteen => canteenById(selectedCanteenId);
  int get cartItemCount => cart.fold(0, (s, l) => s + l.quantity);

  static const _openBillStatuses = ['waiting_for_acceptance', 'accepted', 'preparing', 'ready'];

  bool get hasActiveOrder => orders.any((o) => o.status == 'paid' && o.bills.any((b) => _openBillStatuses.contains(b.status)));

  List<StallBill> getStudentBills() {
    final bills = orders.where((o) => o.status == 'paid').expand((o) => o.bills).toList();
    bills.sort((a, b) => b.createdAt.compareTo(a.createdAt));
    return bills;
  }

  /// Rough busy level from the student's own view of open bills (the server's busy level comes later).
  String getLiveBusyLevel(int canteenId) {
    final open = stalls.where((s) => s.canteenId == canteenId && s.status == 'open').length;
    if (open == 0) return 'Low';
    final active = orders
        .where((o) => o.status == 'paid' && o.canteenId == canteenId)
        .expand((o) => o.bills)
        .where((b) => _openBillStatuses.contains(b.status))
        .length;
    final ratio = active / open;
    if (ratio < 4) return 'Low';
    if (ratio < 12) return 'Medium';
    return 'High';
  }

  // ---------------- login (Sign in with Google) ----------------
  final GoogleAuth _google = GoogleAuth();

  /// Which sign-in buttons to show: { google, googleClientId, devLogin } from GET /auth/options.
  Future<({bool google, String? googleClientId, bool devLogin})> loginOptions() async {
    final r = await api.get('/auth/options');
    return (
      google: r['google'] == true,
      googleClientId: r['googleClientId'] as String?,
      devLogin: r['devLogin'] == true,
    );
  }

  /// Opens Google's account picker, then signs in to Brunchy with the Google ID token.
  /// A Google account seen for the first time becomes a student account. Throws ApiException or GoogleAuthCancelled.
  Future<void> signInWithGoogle(String serverClientId) async {
    final idToken = await _google.signIn(serverClientId);
    final r = await api.post('/auth/google', {'idToken': idToken, 'app': 'student'});
    await _startSession(r);
  }

  /// Development only (backend DEV_LOGIN=true): sign in as the demo student without Google.
  Future<void> devLogin() async {
    final r = await api.post('/auth/dev-login', {'app': 'student'});
    await _startSession(r);
  }

  Future<void> _startSession(Map<String, dynamic> r) async {
    final user = userFromApi(r['user'] as Map<String, dynamic>);
    await api.saveSession(r['accessToken'] as String, r['refreshToken'] as String);
    currentUser = user;
    _prefs.setString(_userKey, jsonEncode(currentUser.toJson()));
    _realtime.connect();
    _changed();
    unawaited(refresh());
    unawaited(refreshInbox());
    unawaited(push.initAfterLogin());
  }

  Future<void> refreshInbox() async {
    if (!currentUser.isLoggedIn) return;
    try {
      final r = await api.get('/notifications/inbox');
      inboxNotifications = (r['items'] as List).map((e) => AppNotification.fromJson(e as Map<String, dynamic>)).toList();
      inboxUnread = (r['unread'] as num?)?.toInt() ?? 0;
      _changed();
    } catch (_) {}
  }

  Future<void> markInboxRead(String id) async {
    await api.post('/notifications/inbox/read', {'id': int.tryParse(id)});
    await refreshInbox();
  }

  Future<void> markAllInboxRead() async {
    await api.post('/notifications/inbox/read', {});
    await refreshInbox();
  }

  Future<void> setPromoNotifications(bool enabled) async {
    await api.put('/notifications/preferences/promo', {'enabled': enabled});
    currentUser = currentUser.copyWith(promoNotificationsEnabled: enabled);
    _prefs.setString(_userKey, jsonEncode(currentUser.toJson()));
    _changed();
  }

  void logoutStudent() {
    final rt = api.refreshToken;
    unawaited(push.unregisterOnLogout());
    if (rt != null) {
      unawaited(api.post('/auth/logout', {'refreshToken': rt}).then((_) {}, onError: (_) {}));
    }
    _forgetSession();
  }

  /// Deletes the student's account on the server, then forgets the session on this phone.
  /// Returns an error message (e.g. an order still waiting to be collected), or null when done.
  Future<String?> deleteAccount() async {
    try {
      await api.delete('/me');
    } on ApiException catch (e) {
      return e.message;
    }
    _forgetSession();
    return null;
  }

  /// The app went to the background: close the live connection. The server treats a connected student
  /// as "in the app" and sends only in-app inbox entries; closing it lets order alerts reach the phone at once.
  void onAppHidden() => _realtime.disconnect();

  /// Back in the foreground: reconnect. On connect the catch-up reloads orders and the inbox, so an order
  /// accepted or marked Ready meanwhile shows its new status straight away.
  void onAppResumed() {
    unawaited(loadAppConfig()); // picks up a force update while the app was left open
    if (!currentUser.isLoggedIn) return;
    _realtime.connect();
    unawaited(refreshOrders());
  }

  void _forgetSession() {
    unawaited(_google.signOut());
    _realtime.disconnect();
    unawaited(api.clearSession());
    _prefs.remove(_userKey);
    currentUser = _loggedOut;
    college = null;
    foodChoice = null;
    addresses = [];
    cart = [];
    orders = [];
    _stopHold();
    activePendingOrder = null;
    _changed();
  }

  void setSelectedCanteenId(int id) {
    selectedCanteenId = id;
    _changed();
  }

  /// Screen 06 is done. Canteen food also picks the first open canteen of the student's college.
  void finishSetup(String choice) {
    foodChoice = choice;
    final mine = collegeCanteens;
    if (mine.isNotEmpty && !mine.any((c) => c.id == selectedCanteenId)) {
      selectedCanteenId = mine.firstWhere((c) => c.status == 'open', orElse: () => mine.first).id;
    }
    _changed();
  }

  // ---------------------------------------------------------------- college and Mom's Kitchen address (screen 06)

  /// The student's college, once its name is known (after [findColleges] or [chooseCollege]).
  College? college;
  List<DeliveryAddress> addresses = [];

  /// Canteens of the student's college. The bundled offline menu has no college, so it always shows.
  List<Canteen> get collegeCanteens {
    final id = currentUser.collegeId;
    if (id == null) return const [];
    return canteens.where((c) => c.collegeId == null || c.collegeId == id).toList();
  }

  /// Colleges on Brunchy, nearest first when [lat]/[lng] are given. Also fills in [college] if it is in the list.
  Future<List<College>> findColleges({String? query, double? lat, double? lng}) async {
    final params = {
      if (query != null && query.trim().isNotEmpty) 'q': query.trim(),
      if (lat != null && lng != null) ...{'lat': '$lat', 'lng': '$lng'},
    };
    final r = await api.get(Uri(path: '/colleges', queryParameters: params.isEmpty ? null : params).toString());
    final list = (r['colleges'] as List).map((c) => collegeFromApi(c as Map<String, dynamic>)).toList();
    final mine = list.where((c) => c.id == currentUser.collegeId);
    if (college == null && mine.isNotEmpty) {
      college = mine.first;
      _changed();
    }
    return list;
  }

  Future<void> chooseCollege(College c) async {
    await api.put('/me/college', {'collegeId': c.id});
    college = c;
    currentUser = currentUser.copyWith(collegeId: c.id);
    _prefs.setString(_userKey, jsonEncode(currentUser.toJson()));
    final first = collegeCanteens;
    if (first.isNotEmpty && !first.any((k) => k.id == selectedCanteenId)) selectedCanteenId = first.first.id;
    _changed();
  }

  Future<void> loadAddresses() async {
    final r = await api.get('/me/addresses');
    addresses = (r['addresses'] as List).map((a) => addressFromApi(a as Map<String, dynamic>)).toList();
    _changed();
  }

  Future<DeliveryAddress> saveAddress(DeliveryAddress a) async {
    final r = a.id == null ? await api.post('/me/addresses', a.toApi()) : await api.patch('/me/addresses/${a.id}', a.toApi());
    final saved = addressFromApi(r['address'] as Map<String, dynamic>);
    addresses = [saved, ...addresses.where((x) => x.id != saved.id)];
    _changed();
    return saved;
  }

  /// "How it works" guides already shown on this phone, so each one pops up only once.
  bool hasSeenGuide(String name) => _prefs.getStringList(_guidesSeenKey)?.contains(name) ?? false;

  void markGuideSeen(String name) {
    final seen = _prefs.getStringList(_guidesSeenKey) ?? [];
    if (!seen.contains(name)) _prefs.setStringList(_guidesSeenKey, [...seen, name]);
  }

  void setPickupSlot(String slot) {
    pickupSlot = slot;
    _changed();
  }

  void setDemoClockMultiplier(int m) {
    demoClockMultiplier = m;
    notifyListeners();
  }

  // ---------------- cart (on the phone until checkout) ----------------
  /// Returns null on success, or the reason it could not be added. The server checks everything again at checkout.
  String? addToCart(Product product, [int quantity = 1]) {
    final canteen = canteenById(product.canteenId);
    if (canteen == null || canteen.status != 'open') return 'This canteen is not taking orders right now.';
    final stall = stallById(product.stallId);
    if (stall == null || stall.status != 'open') return '${stall?.name ?? 'Stall'} is currently ${stall?.status ?? 'closed'}.';
    if (cart.isNotEmpty && productById(cart.first.productId)?.canteenId != product.canteenId) {
      return 'One cart equals one canteen. Please clear your current cart to order from another canteen.';
    }
    if (product.stock <= 0) return 'This item is sold out.';
    final idx = cart.indexWhere((l) => l.productId == product.id);
    if (idx > -1) {
      final current = cart[idx].quantity;
      if (current + quantity > product.stock) return 'Only ${product.stock} available in stock.';
      cart[idx].quantity = current + quantity;
    } else {
      cart.add(CartLine(productId: product.id, quantity: quantity));
    }
    _changed();
    return null;
  }

  void updateCartQuantity(int productId, int delta) {
    final idx = cart.indexWhere((l) => l.productId == productId);
    if (idx == -1) return;
    final newQty = cart[idx].quantity + delta;
    if (newQty <= 0) {
      cart.removeAt(idx);
    } else {
      final live = productById(productId);
      if (live != null && newQty > live.stock) return;
      cart[idx].quantity = newQty;
    }
    _changed();
  }

  /// Takes one item out of the cart completely, whatever its quantity.
  void removeFromCart(int productId) {
    cart.removeWhere((l) => l.productId == productId);
    _changed();
  }

  void updateCartNote(int productId, String note) {
    if (note.length > 200) throw ArgumentError('Kitchen notes must be at most 200 characters.');
    final index = cart.indexWhere((line) => line.productId == productId);
    if (index < 0) return;
    cart[index].note = note;
    _changed();
  }

  void clearCart() {
    cart = [];
    _changed();
  }

  // ---------------- checkout & payment ----------------
  bool _checkoutBusy = false;

  /// Reserves the cart on the server (5-minute hold). Shortages open the "Only N left" sheet;
  /// once all are answered, calling this again confirms that order instead of starting a new one.
  Future<CheckoutResult> startCheckout() async {
    if (cart.isEmpty) return const CheckoutResult(success: false, message: 'Cart is empty');
    if (_checkoutBusy) return const CheckoutResult(success: false);
    _checkoutBusy = true;
    try {
      Map<String, dynamic> r;
      final pendingConfirm = _unconfirmedOrderId;
      if (pendingConfirm != null && _shortagesAnswered) {
        r = await api.post('/checkout/$pendingConfirm/confirm-partial', {
          'lines': [for (final e in _shortageDecisions.entries) {'productId': '${e.key}', 'action': e.value}],
        });
      } else {
        if (pendingConfirm != null) unawaited(_cancelOnServer(pendingConfirm)); // an abandoned shortage prompt
        final canteenId = productById(cart.first.productId)?.canteenId ?? selectedCanteenId;
        r = await api.post('/checkout', {
          'canteenId': '$canteenId',
          'items': [for (final l in cart) {'productId': '${l.productId}', 'qty': l.quantity, if (l.note.trim().isNotEmpty) 'note': l.note.trim()}],
          'idempotencyKey': _newKey(),
        });
      }
      _unconfirmedOrderId = null;
      _shortageDecisions.clear();
      _shortagesAnswered = false;

      final order = orderFromApi(r['order'] as Map<String, dynamic>, pickupSlot: pickupSlot);
      convenienceFee = order.convenienceFee;
      if (order.platformFeePercent > 0) platformFeePercent = order.platformFeePercent;
      if (order.convenienceFeePercent > 0) convenienceFeePercent = order.convenienceFeePercent;
      if (order.status == 'cancelled') {
        cart = [];
        _changed();
        return const CheckoutResult(success: false, message: 'Nothing left in the cart to order.');
      }
      if (r['needsConfirmation'] == true) {
        _unconfirmedOrderId = order.orderId;
        stockShortages = [
          for (final sh in (r['shortages'] as List).cast<Map<String, dynamic>>())
            if (productById(int.parse(sh['productId'] as String)) case final p?)
              StockShortage(product: p, requested: (sh['requested'] as num).toInt(), available: (sh['available'] as num).toInt()),
        ];
        notifyListeners();
        return const CheckoutResult(success: false, shortage: true);
      }
      final payment = r['payment'] as Map<String, dynamic>?;
      if (payment == null) {
        unawaited(_cancelOnServer(order.orderId));
        return const CheckoutResult(
          success: false,
          message: 'Could not start payment (Razorpay did not respond). Check your internet and try again.',
        );
      }
      _startHold(order, payment);
      _changed();
      return const CheckoutResult(success: true);
    } on ApiException catch (e) {
      unawaited(refreshMenu()); // stock or stall status changed: show the latest
      return CheckoutResult(success: false, message: e.message);
    } finally {
      _checkoutBusy = false;
    }
  }

  void _startHold(Order order, Map<String, dynamic>? payment) {
    activePendingOrder = order;
    pendingPayment = payment;
    final expires = payment?['expiresAt'] as String?;
    _holdExpiresAt = expires == null ? api.serverNow().add(const Duration(minutes: 5)) : DateTime.parse(expires);
    isHoldActive = true;
    _tickHold();
    _holdTimer?.cancel();
    _holdTimer = Timer.periodic(const Duration(seconds: 1), (_) => _tickHold());
  }

  /// Counts down with the server's clock, so changing the phone's time changes nothing.
  void _tickHold() {
    final end = _holdExpiresAt;
    if (!isHoldActive || end == null) return;
    final left = end.difference(api.serverNow()).inSeconds;
    if (left <= 0) {
      holdSecondsLeft = 0;
      _stopHold();
      holdExpiredCount++;
      activePendingOrder?.status = 'expired';
      activePendingOrder = null;
      pendingPayment = null;
      _changed();
      unawaited(refreshMenu());
    } else {
      holdSecondsLeft = left;
      notifyListeners();
    }
  }

  void _stopHold() {
    isHoldActive = false;
    _holdTimer?.cancel();
    _holdTimer = null;
  }

  void handleShortageChoice(int productId, bool takeAvailable) {
    StockShortage? s;
    for (final x in stockShortages) {
      if (x.product.id == productId) s = x;
    }
    if (s == null) return;
    final keep = takeAvailable && s.available > 0;
    _shortageDecisions[productId] = keep ? 'take_available' : 'remove';
    if (keep) {
      for (final l in cart) {
        if (l.productId == productId) l.quantity = s.available;
      }
    } else {
      cart.removeWhere((l) => l.productId == productId);
    }
    stockShortages = stockShortages.where((x) => x.product.id != productId).toList();
    if (stockShortages.isEmpty) _shortagesAnswered = true;
    _changed();
  }

  void clearShortages() {
    stockShortages = [];
    notifyListeners();
  }

  /// The payment sheet was closed: release the held stock on the server straight away.
  void cancelCheckoutHold() {
    final pending = activePendingOrder;
    if (pending != null) {
      pending.status = 'cancelled';
      unawaited(_cancelOnServer(pending.orderId));
    }
    _stopHold();
    activePendingOrder = null;
    pendingPayment = null;
    _changed();
  }

  Future<void> _cancelOnServer(int orderId) async {
    try {
      await api.post('/checkout/$orderId/cancel');
    } on ApiException catch (_) {
      // already paid/expired, or offline: the server's 5-minute expiry releases it anyway
    }
    unawaited(refreshMenu());
  }

  /// Opens Razorpay Checkout (test or live). Server confirms via signature check (no public webhook needed).
  Future<int?> completeRazorpayPayment() async {
    final pending = activePendingOrder;
    final payment = pendingPayment;
    if (pending == null || payment == null) return null;

    final gateway = payment['gateway'] as String? ?? 'mock';
    if (gateway == 'mock') {
      return _finishPaid(pending, await api.post('/payments/mock/${pending.orderId}/pay', {'upiApp': 'razorpay'}));
    }

    final keyId = payment['keyId'] as String?;
    final gatewayOrderRef = payment['gatewayOrderRef'] as String?;
    final amountPaise = (payment['amountPaise'] as num?)?.toInt();
    if (keyId == null || gatewayOrderRef == null || amountPaise == null) {
      throw ApiException(500, 'PAYMENT_CONFIG', 'Payment details missing from checkout. Please try again.');
    }

    final checkout = await openRazorpayCheckout({
      'key': keyId,
      'amount': amountPaise,
      'currency': payment['currency'] ?? 'INR',
      'name': payment['name'] ?? 'Brunchy',
      'description': payment['description'] ?? 'Order #${pending.orderId}',
      'order_id': gatewayOrderRef,
      'prefill': {
        if (currentUser.phone.isNotEmpty) 'contact': currentUser.phone,
        if (currentUser.name.isNotEmpty) 'name': currentUser.name,
      },
      'theme': {'color': '#E63E11'},
    });

    if (!checkout.isSuccessful) {
      if (checkout.errorCode == 'MODAL_DISMISSED') return null;
      throw ApiException(402, checkout.errorCode ?? 'PAYMENT_FAILED', checkout.errorDescription ?? 'Payment failed');
    }

    final r = await api.post('/payments/razorpay/confirm', {
      'orderId': pending.orderId,
      'razorpayOrderId': checkout.orderId,
      'razorpayPaymentId': checkout.paymentId,
      'razorpaySignature': checkout.signature,
    });
    return _finishPaid(pending, r);
  }

  Future<int?> _finishPaid(Order pending, Map<String, dynamic> r) async {
    if (r['result'] != 'paid' && r['result'] != 'replay') {
      throw ApiException(402, 'PAYMENT_NOT_COMPLETED', 'Payment was not completed. Please try again.');
    }
    if (activePendingOrder == pending) activePendingOrder = null;
    pendingPayment = null;
    _stopHold();
    cart = [];
    _changed();
    await refreshOrders();
    unawaited(refreshMenu());
    unawaited(_refreshFreeOrders()); // this order may have used up a free order
    unawaited(push.requestPermissionAfterFirstOrder());
    return pending.orderId;
  }

  /// Re-reads how many fee-free orders the student has left, so the cart stops showing FREE once they are used.
  Future<void> _refreshFreeOrders() async {
    try {
      final me = await api.get('/me');
      freeOrdersLeft = (me['freeOrdersLeft'] as num?)?.toInt() ?? 0;
      notifyListeners();
    } on ApiException catch (_) {}
  }

  // ---------------- after payment ----------------

  /// Cancels one bill before the kitchen starts it. Returns an error message, or null when done.
  Future<String?> cancelStudentBill(int stallOrderId) async {
    try {
      final r = await api.post('/bills/$stallOrderId/cancel');
      _applyBill(r['bill'] as Map<String, dynamic>);
      unawaited(refreshMenu());
      return null;
    } on ApiException catch (e) {
      unawaited(refreshOrders());
      return e.message;
    }
  }

  String _newKey() {
    final r = Random.secure();
    return List.generate(24, (_) => r.nextInt(16).toRadixString(16)).join();
  }

  @override
  void dispose() {
    _holdTimer?.cancel();
    _realtime.disconnect();
    super.dispose();
  }
}

double _round2(double v) => (v * 100).roundToDouble() / 100;

// ---------------- formatting, matching what the browser shows ----------------
/// Like JavaScript's number printing: 84 -> "84", 89.25 -> "89.25", 4.5 -> "4.5".
/// Rupee amounts: whole rupees without decimals (₹40), anything with paise always with two (₹42.40, ₹1.20).
String fmtNum(double v) {
  final r = _round2(v);
  if (r == r.roundToDouble()) return r.toInt().toString();
  return r.toStringAsFixed(2);
}

const _months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/// "09:35 PM" (toLocaleTimeString with hour: '2-digit', minute: '2-digit')
String formatTime2Digit(DateTime t) {
  final h = t.hour % 12 == 0 ? 12 : t.hour % 12;
  return '${h.toString().padLeft(2, '0')}:${t.minute.toString().padLeft(2, '0')} ${t.hour < 12 ? 'AM' : 'PM'}';
}

/// "9:43 pm" (en-IN, hour numeric)
String formatClock(DateTime t) {
  final h = t.hour % 12 == 0 ? 12 : t.hour % 12;
  return '$h:${t.minute.toString().padLeft(2, '0')} ${t.hour < 12 ? 'am' : 'pm'}';
}

/// "Nov 4"
String formatShortDate(DateTime t) => '${_months[t.month - 1]} ${t.day}';
