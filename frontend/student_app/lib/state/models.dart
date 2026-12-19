// Data types, same fields and status names as the React app (src/types/canteen.ts).

/// "18:00" or "18:00:00" -> "6:00 PM". Anything unreadable is returned unchanged.
String clock12(String hhmm) {
  final m = RegExp(r'^(\d{1,2}):(\d{2})').firstMatch(hhmm);
  if (m == null) return hhmm;
  final h = int.parse(m.group(1)!) % 24;
  final h12 = h % 12 == 0 ? 12 : h % 12;
  return '$h12:${m.group(2)} ${h < 12 ? 'AM' : 'PM'}';
}

class Canteen {
  Canteen({
    required this.id,
    required this.name,
    required this.openingTime,
    required this.closingTime,
    required this.status,
    required this.distanceMeters,
    this.collegeId,
    this.location = '',
  });
  final int id;
  final String name;
  /// null for the bundled offline menu, which belongs to no college in particular.
  final int? collegeId;
  final String location;
  final String openingTime;
  final String closingTime;
  String status; // 'open' | 'closed'
  final int distanceMeters;

  /// Opening hours in 12-hour time, e.g. "7:30 AM - 10:00 PM".
  String get hours => '${clock12(openingTime)} - ${clock12(closingTime)}';

  factory Canteen.fromJson(Map<String, dynamic> j) => Canteen(
        id: j['canteen_id'] as int,
        name: j['canteen_name'] as String,
        openingTime: j['opening_time'] as String,
        closingTime: j['closing_time'] as String,
        status: j['status'] as String,
        distanceMeters: j['distance_meters'] as int,
      );
}

class Stall {
  Stall({required this.id, required this.canteenId, required this.name, required this.billPrefix, required this.gstRate, required this.status, required this.accentColor, required this.avgPrepMins});
  final int id;
  final int canteenId;
  final String name;
  final String billPrefix;
  final double gstRate;
  String status; // 'open' | 'paused' | 'closed'
  final String accentColor; // '#RRGGBB'
  final int avgPrepMins;

  factory Stall.fromJson(Map<String, dynamic> j) => Stall(
        id: j['stall_id'] as int,
        canteenId: j['canteen_id'] as int,
        name: j['stall_name'] as String,
        billPrefix: j['bill_prefix'] as String,
        gstRate: (j['gst_rate'] as num).toDouble(),
        status: j['status'] as String,
        accentColor: j['accent_color'] as String,
        avgPrepMins: (j['avg_prep_time_mins'] as num?)?.toInt() ?? 5,
      );
}

class Product {
  Product({required this.id, required this.stallId, required this.canteenId, required this.name, required this.category, required this.price, required this.stock, required this.approvalStatus, required this.isActive, this.imageUrl, this.description = '', this.isVeg});
  final int id;
  final int stallId;
  final int canteenId;
  final String name;
  final String category;
  final double price;
  int stock;
  final String approvalStatus;
  final bool isActive;
  /// Food photo (https URL) when one is set on the server; otherwise the app shows an emoji.
  final String? imageUrl;
  final String description; // short line under the name on the menu ('' when the server has none)
  final bool? isVeg; // veg / non-veg mark on the menu; null when unknown

  factory Product.fromJson(Map<String, dynamic> j) => Product(
        id: j['product_id'] as int,
        stallId: j['stall_id'] as int,
        canteenId: j['canteen_id'] as int,
        name: j['product_name'] as String,
        category: j['category'] as String,
        price: (j['price'] as num).toDouble(),
        stock: (j['stock_quantity'] as num).toInt(),
        approvalStatus: j['approval_status'] as String,
        isActive: j['is_active'] as bool,
      );
}

class CartLine {
  CartLine({required this.productId, required this.quantity, this.note = ''});
  final int productId;
  int quantity;
  String note;
  Map<String, dynamic> toJson() => {'product_id': productId, 'quantity': quantity, 'note': note};
  factory CartLine.fromJson(Map<String, dynamic> j) => CartLine(productId: j['product_id'] as int, quantity: j['quantity'] as int, note: j['note'] as String? ?? '');
}

class BillItem {
  BillItem({required this.itemId, required this.productId, required this.productName, required this.price, required this.gstRate, required this.quantity, this.itemStatus = 'active', this.note});
  final int itemId;
  final int productId;
  final String productName;
  final double price;
  final double gstRate;
  final int quantity;
  final String? note;
  final String itemStatus; // 'active' | 'unavailable_refunded'

  Map<String, dynamic> toJson() => {
        'item_id': itemId, 'product_id': productId, 'product_name': productName, 'price': price,
        'gst_rate': gstRate, 'quantity': quantity, 'item_status': itemStatus, 'note': note,
      };
  factory BillItem.fromJson(Map<String, dynamic> j) => BillItem(
        itemId: j['item_id'] as int,
        productId: j['product_id'] as int,
        productName: j['product_name'] as String,
        price: (j['price'] as num).toDouble(),
        gstRate: (j['gst_rate'] as num).toDouble(),
        quantity: j['quantity'] as int,
        itemStatus: (j['item_status'] as String?) ?? 'active',
        note: j['note'] as String?,
      );
}

class StallBill {
  StallBill({
    required this.stallOrderId, required this.orderId, required this.stallId, required this.canteenId,
    required this.stallName, required this.billPrefix, this.billNo = '', this.pickupCode = '',
    required this.subtotal, required this.tax, required this.total, required this.status,
    required this.estimatedTimeMins, this.estimatedReadyTime, this.estimatedReadyAt, required this.createdAt,
    this.cancelReason, this.isBlurredSealed = false, required this.items,
    this.platformFee = 0, this.convenienceFee = 0, this.refundedAmount = 0, this.orderCode = '',
  });
  final int stallOrderId;
  final int orderId;
  final int stallId;
  final int canteenId;
  final String stallName;
  final String billPrefix;
  String billNo;
  String pickupCode;
  final double subtotal;
  final double tax;
  /// Item total for this stall (what the stall earns).
  final double total;
  /// This bill's share of the order's platform fee.
  final double platformFee;
  /// This bill's share of the order's convenience fee.
  final double convenienceFee;
  /// The Order ID (ORD-00014): what students quote to Customer Care. Not the pickup code.
  final String orderCode;
  /// What has been refunded for this bill (from the server; includes the fee share only if the stall rejected it).
  final double refundedAmount;
  /// What the student actually paid for this bill.
  double get amountPaid => ((total + platformFee + convenienceFee) * 100).round() / 100;
  double get feesPaid => ((platformFee + convenienceFee) * 100).round() / 100;
  /// 'awaiting_payment' | 'waiting_for_acceptance' | 'accepted' | 'preparing' | 'ready' | 'completed' | 'collected' | 'refunded' | 'rejected' | 'expired'
  String status;
  int estimatedTimeMins;
  String? estimatedReadyTime;
  /// When the stall expects it to be ready (drives the live countdown). Null until accepted.
  DateTime? estimatedReadyAt;
  DateTime createdAt;
  String? cancelReason;
  bool isBlurredSealed;
  final List<BillItem> items;

  Map<String, dynamic> toJson() => {
        'stall_order_id': stallOrderId, 'order_id': orderId, 'stall_id': stallId, 'canteen_id': canteenId,
        'stall_name': stallName, 'bill_prefix': billPrefix, 'bill_no': billNo, 'pickup_code': pickupCode,
        'subtotal': subtotal, 'tax': tax, 'total': total, 'platform_fee': platformFee, 'convenience_fee': convenienceFee, 'refunded_amount': refundedAmount, 'order_code': orderCode, 'status': status,
        'estimated_time_mins': estimatedTimeMins, 'estimated_ready_time': estimatedReadyTime,
        'created_at': createdAt.toIso8601String(), 'cancel_reason': cancelReason,
        'is_blurred_sealed': isBlurredSealed, 'items': items.map((i) => i.toJson()).toList(),
      };
  factory StallBill.fromJson(Map<String, dynamic> j) => StallBill(
        stallOrderId: j['stall_order_id'] as int,
        orderId: j['order_id'] as int,
        stallId: j['stall_id'] as int,
        canteenId: j['canteen_id'] as int,
        stallName: j['stall_name'] as String,
        billPrefix: j['bill_prefix'] as String,
        billNo: (j['bill_no'] as String?) ?? '',
        pickupCode: (j['pickup_code'] as String?) ?? '',
        subtotal: (j['subtotal'] as num).toDouble(),
        tax: (j['tax'] as num).toDouble(),
        total: (j['total'] as num).toDouble(),
        platformFee: (j['platform_fee'] as num?)?.toDouble() ?? 0,
        convenienceFee: (j['convenience_fee'] as num?)?.toDouble() ?? 0,
        orderCode: (j['order_code'] as String?) ?? '',
        refundedAmount: (j['refunded_amount'] as num?)?.toDouble() ?? 0,
        status: j['status'] as String,
        estimatedTimeMins: (j['estimated_time_mins'] as num?)?.toInt() ?? 5,
        estimatedReadyTime: j['estimated_ready_time'] as String?,
        createdAt: DateTime.parse(j['created_at'] as String),
        cancelReason: j['cancel_reason'] as String?,
        isBlurredSealed: (j['is_blurred_sealed'] as bool?) ?? false,
        items: (j['items'] as List).map((e) => BillItem.fromJson(e as Map<String, dynamic>)).toList(),
      );
}

class Order {
  Order({
    required this.orderId, required this.userId, required this.canteenId, required this.canteenName,
    required this.subtotal, required this.tax, required this.convenienceFee, required this.additionalFee,
    this.platformFeePercent = 3, this.convenienceFeePercent = 3, this.feesWaived = false, this.orderCode = '',
    required this.total, required this.pickupSlot, required this.status, required this.createdAt, required this.bills,
  });
  final int orderId;
  final int userId;
  final int canteenId;
  final String canteenName;
  final double subtotal;
  final double tax;
  final double convenienceFee;
  /// Platform fee in ₹ for this order (percent of items+GST, GST-inclusive).
  final double additionalFee;
  final double platformFeePercent;
  final double convenienceFeePercent;
  /// One of the student's free first orders: no platform or convenience fee.
  final bool feesWaived;
  /// The Order ID shown on bills and quoted to Customer Care (ORD-00014).
  final String orderCode;
  final double total;
  final String pickupSlot;
  String status; // 'pending' | 'paid' | 'expired' | 'cancelled'
  final DateTime createdAt;
  List<StallBill> bills;

  Map<String, dynamic> toJson() => {
        'order_id': orderId, 'user_id': userId, 'canteen_id': canteenId, 'canteen_name': canteenName,
        'subtotal': subtotal, 'tax': tax, 'convenience_fee': convenienceFee, 'additional_fee': additionalFee,
        'platform_fee_percent': platformFeePercent,
        'total': total, 'pickup_slot': pickupSlot, 'status': status, 'created_at': createdAt.toIso8601String(),
        'bills': bills.map((b) => b.toJson()).toList(),
      };
  factory Order.fromJson(Map<String, dynamic> j) => Order(
        orderId: j['order_id'] as int,
        userId: j['user_id'] as int,
        canteenId: j['canteen_id'] as int,
        canteenName: j['canteen_name'] as String,
        subtotal: (j['subtotal'] as num).toDouble(),
        tax: (j['tax'] as num).toDouble(),
        convenienceFee: (j['convenience_fee'] as num).toDouble(),
        additionalFee: (j['additional_fee'] as num?)?.toDouble() ?? 0,
        platformFeePercent: (j['platform_fee_percent'] as num?)?.toDouble() ?? 2.36,
        total: (j['total'] as num).toDouble(),
        pickupSlot: j['pickup_slot'] as String,
        status: j['status'] as String,
        createdAt: DateTime.parse(j['created_at'] as String),
        bills: (j['bills'] as List).map((e) => StallBill.fromJson(e as Map<String, dynamic>)).toList(),
      );
}

class UserProfile {
  UserProfile({
    required this.userId,
    required this.name,
    required this.phone,
    required this.registerNo,
    required this.isLoggedIn,
    this.promoNotificationsEnabled = true,
    this.collegeId,
  });
  final int userId;
  final String name;
  final String phone;
  final String registerNo;
  final bool isLoggedIn;
  final bool promoNotificationsEnabled;
  /// Picked from the login email when the server knows the domain, otherwise chosen on the canteen screen.
  final int? collegeId;

  UserProfile copyWith({bool? isLoggedIn, bool? promoNotificationsEnabled, int? collegeId}) => UserProfile(
        userId: userId,
        name: name,
        phone: phone,
        registerNo: registerNo,
        isLoggedIn: isLoggedIn ?? this.isLoggedIn,
        promoNotificationsEnabled: promoNotificationsEnabled ?? this.promoNotificationsEnabled,
        collegeId: collegeId ?? this.collegeId,
      );
  Map<String, dynamic> toJson() => {
        'user_id': userId,
        'name': name,
        'phone': phone,
        'register_no': registerNo,
        'is_logged_in': isLoggedIn,
        'promo_notifications_enabled': promoNotificationsEnabled,
        'college_id': collegeId,
      };
  factory UserProfile.fromJson(Map<String, dynamic> j) => UserProfile(
        userId: j['user_id'] as int,
        name: j['name'] as String,
        phone: j['phone'] as String,
        registerNo: (j['register_no'] as String?) ?? '',
        isLoggedIn: (j['is_logged_in'] as bool?) ?? false,
        promoNotificationsEnabled: (j['promo_notifications_enabled'] as bool?) ?? true,
        collegeId: j['college_id'] as int?,
      );
}

class College {
  const College({required this.id, required this.name, required this.city, required this.canteenCount, this.latitude, this.longitude, this.distanceMeters});
  final int id;
  final String name;
  final String city;
  final int canteenCount;
  final double? latitude;
  final double? longitude;
  /// Only when the list was asked for near the phone's position.
  final int? distanceMeters;
}

/// A Mom's Kitchen delivery address. Canteen orders are pickup and never use one.
class DeliveryAddress {
  const DeliveryAddress({
    this.id,
    required this.label,
    required this.house,
    required this.street,
    this.landmark,
    required this.city,
    required this.pincode,
    required this.latitude,
    required this.longitude,
  });
  final int? id; // null until saved
  final String label; // home | hostel | work | other
  final String house;
  final String street;
  final String? landmark;
  final String city;
  final String pincode;
  final double latitude;
  final double longitude;

  String get oneLine => [house, street, if (landmark != null && landmark!.isNotEmpty) landmark!, '$city $pincode'].join(', ');

  Map<String, dynamic> toApi() => {
        'label': label,
        'house': house,
        'street': street,
        'landmark': landmark,
        'city': city,
        'pincode': pincode,
        'latitude': latitude,
        'longitude': longitude,
      };
}

class AppNotification {
  AppNotification({
    required this.id,
    required this.eventKey,
    required this.title,
    required this.body,
    required this.deepLink,
    required this.payload,
    required this.createdAt,
    this.readAt,
  });
  final String id;
  final String eventKey;
  final String title;
  final String body;
  final String deepLink;
  final Map<String, dynamic> payload;
  final DateTime createdAt;
  final DateTime? readAt;

  factory AppNotification.fromJson(Map<String, dynamic> j) => AppNotification(
        id: j['id'] as String,
        eventKey: j['eventKey'] as String,
        title: j['title'] as String,
        body: j['body'] as String,
        deepLink: j['deepLink'] as String,
        payload: (j['payload'] as Map<String, dynamic>?) ?? const {},
        createdAt: DateTime.parse(j['createdAt'] as String),
        readAt: j['readAt'] == null ? null : DateTime.parse(j['readAt'] as String),
      );
}

class StockShortage {
  StockShortage({required this.product, required this.requested, required this.available});
  final Product product;
  final int requested;
  final int available;
}

class CheckoutResult {
  const CheckoutResult({required this.success, this.shortage = false, this.message});
  final bool success;
  final bool shortage;
  final String? message;
}
