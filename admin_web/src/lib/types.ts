// Entity and response shapes the /admin/* endpoints must return.
// When the backend publishes an OpenAPI spec, replace this file with openapi-typescript output.
// Field names are camelCase versions of the database columns (PRD Appendix A).

export interface Paged<T> { items: T[]; page: number; pageSize: number; total: number }

export type BillStatus =
  | 'awaiting_payment' | 'new' | 'accepted' | 'preparing' | 'ready' | 'collected'
  | 'rejected' | 'cancelled' | 'expired' | 'refunded'
export type OrderStatus = 'pending' | 'paid' | 'cancelled' | 'expired'
export type ReasonCode =
  | 'OUT_OF_STOCK' | 'ITEM_UNAVAILABLE' | 'KITCHEN_ISSUE' | 'STALL_EMERGENCY' | 'STALL_REJECTED'
  | 'CANCELLED_BY_USER' | 'PAYMENT_TIMEOUT' | 'LATE_PAYMENT' | 'DUPLICATE_PAYMENT' | 'AMOUNT_MISMATCH'
export type UserRole = 'student' | 'vendor' | 'manager' | 'admin'

export interface College { id: number; name: string }

export interface Canteen {
  id: number; name: string; openingTime: string; closingTime: string; lastOrderMinutes: number
  status: 'open' | 'closed'; requiresApproval: boolean; location: string
  collegeId: number; photoUrl: string | null; avgPrepMinutes: number; minOrder: number; hidden: boolean
}

export interface Stall {
  id: number; canteenId: number; name: string; billPrefix: string; gstRate: number; category: string
  colour: string; icon: string; avgPrepMinutes: number
  status: 'open' | 'paused' | 'closed'; pausedUntil: string | null; pausedAt: string | null
  photoUrl: string | null
}

export interface Product {
  id: number; stallId: number; name: string; category: string; price: number; veg: boolean
  stock: number; dailyDefaultQty: number; prepMinutes: number; imageUrl: string | null
  description: string; tags: string[]; available: boolean; sortOrder: number
  approvalStatus: 'pending' | 'published' | 'rejected'; active: boolean
  approvedBy: number | null; approvedAt: string | null; rejectionReason: string | null
  /** Vendor-requested changes to a published product, waiting for approval. */
  pendingChange: Partial<Pick<Product, 'name' | 'description' | 'category' | 'price' | 'veg' | 'tags' | 'imageUrl'>> | null
}
export type ProductRow = Product & { stallName: string; canteenId: number }
export interface Category { id: number; name: string; sortOrder: number; products: number }

export type AccountStatus = 'active' | 'blocked' | 'suspended'
export interface VendorPermissions { acceptOrders: boolean; editMenu: boolean; changePrices: boolean; uploadPhotos: boolean; viewEarnings: boolean }

export interface User {
  id: number; name: string; email: string | null; registerNo: string | null; role: UserRole
  canteenId: number | null; stallId: number | null; active: boolean; createdAt: string
  orderingPausedUntil: string | null; noShowCount: number; sessionsRevokedAt: string | null
  phone: string | null; signInMethod: 'google' | 'email_otp'; status: AccountStatus; statusReason: string | null
  lastLoginAt: string | null
}
export type StudentRow = User & { orders: number; totalSpent: number; failedLogins: number }
export type StaffRow = User & {
  stallName: string | null; canteenName: string | null; failedLogins: number
  permissions?: VendorPermissions; lastActiveAt?: string | null
}
export interface LoginEntry { id: number; userId: number; at: string; device: string; appVersion: string; success: boolean; failureReason: string | null }

/** Panel sections an account can be given (PDF 1). */
export type Section = 'orders' | 'payments' | 'users' | 'vendors' | 'ads' | 'content' | 'settings'
export type Level = 'off' | 'view' | 'edit'
export type Permissions = Record<Section, Level>
export interface TeamMember {
  id: number; name: string; email: string; role: 'admin' | 'manager'; canteenId: number | null; canteenName: string | null
  active: boolean; permissions: Permissions; contactAccess: boolean; twoFactor: boolean; lastLoginAt: string | null; createdAt: string
}

export interface Order {
  id: number; userId: number; canteenId: number; subtotal: number; tax: number; convenienceFee: number; canteenFee: number
  total: number; status: OrderStatus; createdAt: string; paidAt: string | null
  offer: string | null; test: boolean
}

export interface Bill {
  id: number; orderId: number; stallId: number; canteenId: number; billNo: string | null
  pickupCode: string | null; status: BillStatus; subtotal: number; tax: number; billDate: string
  createdAt: string; acceptedAt: string | null; preparingAt: string | null; readyAt: string | null
  collectedAt: string | null; cancelReason: ReasonCode | null; pickupAt: string | null; test: boolean
}
export type PaymentStatus = 'paid' | 'pending' | 'failed' | 'refunded'
export type BillRow = Bill & {
  stallName: string; canteenName: string; studentName: string; studentEmail: string | null
  registerNo: string | null; itemCount: number; total: number; paidAt: string | null
  prepSec: number | null; waitSec: number | null; paymentStatus: PaymentStatus; offer: string | null
}

export interface OrderItem {
  id: number; billId: number; productId: number; name: string; price: number; gstRate: number
  qtyRequested: number; quantity: number; status: 'ok' | 'unavailable'
}

export interface Payment {
  id: number; orderId: number; gatewayRef: string; upiApp: string; amount: number
  method: 'upi' | 'card' | 'netbanking' | 'wallet'
  status: 'success' | 'failed' | 'pending' | 'refunded'; failureReason: string | null; createdAt: string
}
export type PaymentRow = Payment & { canteenId: number; studentName: string; billId: number | null; razorpayFee: number }

export interface Refund {
  id: number; orderId: number; billId: number | null; amount: number; reasonCode: ReasonCode
  requestedBy: number | null; approvedBy?: number | null; status: 'requested' | 'approved' | 'rejected' | 'completed' | 'failed'
  gatewayRefundRef: string | null; note: string | null; createdAt: string; completedAt: string | null
}
export type RefundRow = Refund & { billNo: string | null; stallName: string | null; requestedByName: string; approvedByName: string | null; canteenId: number }

export interface AuditEntry {
  id: number; at: string; actorId: number | null; action: string; table: string
  recordId: number | null; old: unknown; new: unknown
}
export type AuditRow = AuditEntry & { actorName: string; actorRole: UserRole | null }

export interface FestivalTheme { enabled: boolean; name: string; primaryColor: string; bannerUrl: string | null; startAt: string | null; endAt: string | null }
export type AdSlot = 'featured' | 'square1' | 'square2'

export interface Settings {
  convenienceFeePct: number; canteenFeePerOrder: number; vendorCommissionPct: number; commissionGstPct: number; minOrderValue: number
  freeFeeOrders: number; instagramFreeOrder: number; holdMinutes: number
  alertNewBillMinutes: number; alertReadyBillMinutes: number
  alertPausedStallMinutes: number; alertPaymentFailurePct: number; alertVendorOfflineMinutes: number
  allowedEmailDomains: string[]
  maintenanceMode: boolean; orderingPaused: boolean; forceUpdate: boolean; minAppVersion: string
  latestAppVersion: string; updateMessage: string
  festivalTheme: FestivalTheme; adFallback: Record<AdSlot, 'admob' | 'default'>
  adminIdleMinutes: number; rateLimitPerMinute: number; testMode: boolean
}

/** Money split of one stall bill (PDF 5). */
export interface Breakdown {
  itemTotal: number; convenienceFee: number; canteenFee: number; vendorCommission: number; vendorCommissionPct: number; gst: number
  /** GST charged on the commission; netToVendor = itemTotal + gst − vendorCommission − vendorCommissionGst (same rule as settlements). */
  vendorCommissionGst: number
  razorpayFee: number; netToVendor: number; brunchyEarnings: number; orderTotal: number
}

export interface BillDetail {
  bill: BillRow
  breakdown: Breakdown
  notes: { at: string; by: number; byName: string; text: string }[]
  items: OrderItem[]
  order: Order
  payments: Payment[]
  refunds: Refund[]
  timeline: { at: string; label: string; actor: string | null }[]
}

export type SettlementStatus = 'pending' | 'approved' | 'paid'
export interface Settlement {
  id: number; stallId: number; stallName: string; canteenName: string; vendorName: string | null; periodDate: string; dueDate: string
  orders: number; gross: number; commission: number; commissionGst: number; gst: number; refunds: number; adjustments: number; netPayout: number
  status: SettlementStatus; preparedByName: string | null; approvedByName: string | null; preparedAt: string; approvedAt: string | null
  paidAt: string | null; bankRef: string | null
}
export interface SettlementDetail {
  settlement: Settlement; commissionPct: number; commissionGstPct: number
  bills: { billNo: string; createdAt: string; subtotal: number; gst: number; commission: number; net: number }[]
  adjustments: { id: number; at: string; amount: number; note: string }[]
}
export interface LedgerEntry { at: string; kind: 'payout' | 'adjustment'; description: string; amount: number; reference: string | null; status: string }

export interface Ad {
  id: number; slot: AdSlot; imageUrl: string; linkType: 'url' | 'canteen' | 'product'; linkTarget: string
  startAt: string; endAt: string; advertiser: string; amountPaid: number; contractFrom: string | null; contractTo: string | null
  status: 'draft' | 'published'; state: 'draft' | 'scheduled' | 'live' | 'ended'; impressions: number; clicks: number; ctr: number
}

export interface Coupon {
  id: number; code: string; discountType: 'pct' | 'flat'; value: number; maxDiscount: number | null; minOrder: number
  maxUses: number; perUserLimit: number; usedCount: number; expiresAt: string; active: boolean; state: string
}

export interface PushNotification {
  id: number; title: string; body: string; audience: 'all' | 'college' | 'canteen'; targetId: number | null; targetName: string | null
  sentAt: string; sentByName: string | null; recipients: number
}
export interface NotificationTemplate { id: number; key: string; title: string; body: string }
export interface Announcement { id: number; text: string; active: boolean; startAt: string | null; endAt: string | null; createdAt: string }

export interface Ticket {
  id: number; orderId: number; billId: number | null; billNo: string | null; userId: number; userName: string | null; subject: string
  message: string; status: 'open' | 'resolved'; assigneeId: number | null; assigneeName: string | null; createdAt: string; resolvedAt: string | null
}
export interface Review { id: number; userName: string | null; stallName: string; rating: number; text: string; hidden: boolean; createdAt: string }

export interface Health {
  status: 'ok' | 'degraded'; uptimeSec: number; startedAt: string; avgResponseMs: number; p95ResponseMs: number; requests: number; errors5xx: number
  queue: { pending: number; failedWebhooks: number; workers: number }
  backups: { id: number; at: string; status: 'success' | 'failed'; sizeMb: number; kind: string }[]
  testMode: boolean; testOrders: number
}
export interface Webhook { id: number; event: string; paymentRef: string; receivedAt: string; status: 'processed' | 'failed'; attempts: number; lastError: string | null }
export interface ErrorEntry { id: number; at: string; level: 'error' | 'warn'; route: string; message: string }
export interface Block { id: number; kind: 'ip' | 'device'; value: string; reason: string; createdAt: string; createdByName: string | null }

export interface Analytics {
  from: string; to: string; totalUsers: number; newUsers: number; dau: number; mau: number; repeatRate: number; orders: number
  averageOrderValue: number; aovTarget: number
  perCanteen: { canteen: string; orders: number }[]; perHour: { hour: number; orders: number }[]; dailyActive: { day: string; active: number }[]
  offerPerformance: {
    freeFeeOrders: number; freeFeeUsers: number; convertedToPaying: number; conversionRate: number
    offers: { offer: string; orders: number; feeWaived: number }[]
  }
}

/** Value today and on the same weekday last week. */
export interface Kpi { today: number; lastWeek: number }
export type LiveStatus = 'new' | 'accepted' | 'preparing' | 'ready'

export interface StallLive {
  id: number; name: string; status: Stall['status']; pausedUntil: string | null
  queue: number; oldestWaitingSec: number | null
}

export interface Alert {
  id: string
  kind: 'bill_new_stuck' | 'bill_ready_stuck' | 'stall_paused_long' | 'payment_failures' | 'payment_audit' | 'payment_failed' | 'vendor_offline' | 'server_error'
  message: string
  at: string
}

export interface Overview {
  date: string
  canteenId: number | null
  kpis: {
    grossSales: Kpi; paidOrders: Kpi; bills: Kpi; averageOrderValue: Kpi; collectedPct: Kpi
    refundsCount: Kpi; refundsAmount: Kpi; activeStudents: Kpi; brunchyEarnings: Kpi
  }
  activeUsers: number
  live: { billsByStatus: Record<LiveStatus | 'collected' | 'cancelled', number>; stalls: StallLive[] }
  alerts: Alert[]
  salesByHour: { hour: number; today: number; lastWeek: number }[]
  billsPerStall: { stall: string; bills: number }[]
  ordersByHour: { hour: number; orders: number }[]
  dailyTrend: { day: string; orders: number; gmv: number }[]
  weeklyTrend: { week: string; orders: number; gmv: number }[]
  topItems: { item: string; quantity: number; revenue: number }[]
  topCanteens: { canteen: string; orders: number; gmv: number }[]
  canteenSnapshot: {
    id: number; name: string; status: 'open' | 'closed'; hidden: boolean; orders: number; gmv: number; earnings: number
    live: number; stallsOpen: number; stalls: number
  }[]
}

/** Column description shared by exports and report tables. */
export interface ColumnSpec { key: string; label: string; type?: 'text' | 'number' | 'money' | 'pct' | 'datetime' | 'date' | 'duration' }
export interface ReportData { rows: Record<string, unknown>[]; breakdown?: { label: string; value: number }[] }
export interface ReconRow { kind: 'no_order' | 'no_payment' | 'amount_mismatch'; gatewayRef: string | null; orderId: number | null; paymentAmount: number | null; gatewayAmount: number | null; at: string }
