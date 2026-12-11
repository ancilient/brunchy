import { config } from '../config.js';
import { exec, one, pool, rows } from '../db/pool.js';
import { logger } from '../logger.js';
import { copyByKey } from './copy.js';
import { eventEnabled } from './phases.js';
import { isUserPresent, markUserPresent } from './presence.js';
import {
  firstItemLabel,
  firstQty,
  formatInr,
  formatIstTime,
  interpolate,
  itemsSummary,
  missingPlaceholders,
} from './format.js';
import type { BillView } from '../services/orders.js';
import { sendFcm } from './fcm.js';

export { markUserPresent };

export interface NotifyRequest {
  eventKey: string;
  userId: number;
  dedupeKey: string;
  vars?: Record<string, string | number | undefined>;
  payload?: Record<string, string>;
  /** Skip "app is open" rule (promos never skip) */
  force?: boolean;
}

async function pickVariant(userId: number, eventKey: string, count: number) {
  if (count <= 1) return 0;
  const prev = await one<{ variant_index: number }>(
    pool,
    'SELECT variant_index FROM notification_last_variant WHERE user_id = ? AND event_key = ?',
    [userId, eventKey],
  );
  let idx = Math.floor(Math.random() * count);
  if (prev && count > 1 && idx === prev.variant_index) idx = (idx + 1) % count;
  await exec(
    pool,
    `INSERT INTO notification_last_variant (user_id, event_key, variant_index) VALUES (?, ?, ?)
     ON DUPLICATE KEY UPDATE variant_index = VALUES(variant_index)`,
    [userId, eventKey, idx],
  );
  return idx;
}

async function istToday() {
  const r = await one<{ d: string }>(pool, "SELECT DATE(CONVERT_TZ(UTC_TIMESTAMP(), '+00:00', '+05:30')) AS d");
  return r!.d;
}

async function promoAllowed(userId: number) {
  const u = await one<{ promo_notifications_enabled: number; promo_paused_until: Date | null }>(
    pool,
    'SELECT promo_notifications_enabled, promo_paused_until FROM users WHERE user_id = ?',
    [userId],
  );
  if (!u?.promo_notifications_enabled) return false;
  if (u.promo_paused_until && u.promo_paused_until.getTime() > Date.now()) return false;
  const day = await istToday();
  const c = await one<{ promo_day: number; promo_week: number; total_day: number }>(
    pool,
    'SELECT promo_day, promo_week, total_day FROM notification_counters WHERE user_id = ? AND counter_date = ?',
    [userId, day],
  );
  if (c && c.promo_day >= 1) return false;
  if (c && c.promo_week >= 3) return false;
  const orderedToday = await one<{ n: number }>(
    pool,
    "SELECT COUNT(*) AS n FROM orders WHERE user_id = ? AND status = 'paid' AND DATE(CONVERT_TZ(paid_at, '+00:00', '+05:30')) = ?",
    [userId, day],
  );
  if (Number(orderedToday?.n ?? 0) > 0) return false;
  return true;
}

/**
 * Student events that never count toward, or get blocked by, the 4-a-day cap: refunds, and the
 * "placed" / "accepted" confirmations (one order already sends up to three, so counting them
 * would silence "ready" on a student's second order of the day).
 */
export function isCapExempt(eventKey: string) {
  return (
    eventKey === 'order.refund_done' ||
    eventKey === 'order.placed' ||
    eventKey === 'order.accepted' ||
    eventKey.startsWith('order.item_unavailable')
  );
}

async function bumpCounters(userId: number, kind: 'order' | 'vendor' | 'admin' | 'promo', eventKey: string) {
  const day = await istToday();
  await exec(
    pool,
    `INSERT INTO notification_counters (user_id, counter_date, promo_day, promo_week, total_day)
     VALUES (?, ?, 0, 0, 0)
     ON DUPLICATE KEY UPDATE user_id = user_id`,
    [userId, day],
  );
  if (kind === 'promo') {
    await exec(
      pool,
      `UPDATE notification_counters SET promo_day = promo_day + 1, promo_week = promo_week + 1, total_day = total_day + 1
       WHERE user_id = ? AND counter_date = ?`,
      [userId, day],
    );
    return;
  }
  if (!isCapExempt(eventKey)) {
    await exec(pool, `UPDATE notification_counters SET total_day = total_day + 1 WHERE user_id = ? AND counter_date = ?`, [userId, day]);
  }
}

async function withinDailyCap(userId: number, eventKey: string) {
  if (isCapExempt(eventKey)) return true;
  const day = await istToday();
  const c = await one<{ total_day: number }>(pool, 'SELECT total_day FROM notification_counters WHERE user_id = ? AND counter_date = ?', [userId, day]);
  return (c?.total_day ?? 0) < 4;
}

function quietHoursPromo() {
  const now = new Date();
  const ist = new Date(now.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));
  const h = ist.getHours();
  return h >= 22 || h < 8;
}

async function tokensForUser(userId: number, app: 'student' | 'vendor') {
  return rows<{ fcm_token: string }>(pool, 'SELECT fcm_token FROM device_tokens WHERE user_id = ? AND app = ?', [userId, app]);
}

async function vendorUserIdsForStall(stallId: number) {
  return rows<{ user_id: number }>(pool, "SELECT user_id FROM users WHERE role = 'vendor' AND stall_id = ? AND is_active = 1", [stallId]);
}

async function managerUserIds(canteenId?: number) {
  if (canteenId) {
    return rows<{ user_id: number }>(
      pool,
      "SELECT user_id FROM users WHERE role IN ('manager','admin') AND (canteen_id = ? OR role = 'admin') AND is_active = 1",
      [canteenId],
    );
  }
  return rows<{ user_id: number }>(pool, "SELECT user_id FROM users WHERE role IN ('manager','admin') AND is_active = 1");
}

/** Core send: pick copy, rules, inbox, FCM. */
export async function notifyUser(req: NotifyRequest) {
  const copy = copyByKey.get(req.eventKey);
  if (!copy) {
    logger.warn({ eventKey: req.eventKey }, 'unknown notification event');
    return;
  }
  if (!eventEnabled(config.NOTIFICATION_PHASE, req.eventKey)) return;

  const vars = req.vars ?? {};
  const variantIdx = await pickVariant(req.userId, req.eventKey, copy.variants.length);
  const variant = copy.variants[variantIdx]!;
  const missing = [...missingPlaceholders(variant.title, vars), ...missingPlaceholders(variant.body, vars)];
  if (missing.length) {
    logger.info({ eventKey: req.eventKey, missing }, 'notification skipped (missing vars)');
    return;
  }

  const title = interpolate(variant.title, vars).trim();
  const body = interpolate(variant.body, vars).trim();

  if (copy.kind === 'promo') {
    if (quietHoursPromo()) return;
    if (!(await promoAllowed(req.userId))) return;
  }

  if (copy.audience === 'student' && !(await withinDailyCap(req.userId, req.eventKey))) return;

  const exists = await one(pool, 'SELECT inbox_id FROM notification_inbox WHERE dedupe_key = ?', [req.dedupeKey]);
  if (exists) return;

  const app = copy.audience === 'vendor' ? 'vendor' : 'student';
  const deepLink = req.payload?.screen ?? copy.deepLink;
  const data = { eventKey: req.eventKey, screen: deepLink, ...req.payload };

  await exec(
    pool,
    `INSERT INTO notification_inbox (user_id, event_key, title, body, dedupe_key, deep_link, payload_json)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [req.userId, req.eventKey, title, body, req.dedupeKey, deepLink, JSON.stringify(data)],
  );

  await bumpCounters(req.userId, copy.kind, req.eventKey);

  // In-app inbox always; system push only when the app is not in the foreground (spec).
  const skipPush =
    !req.force &&
    copy.kind !== 'promo' &&
    copy.audience === 'student' &&
    (await isUserPresent(req.userId));
  if (skipPush) return;

  const tokenRows = await tokensForUser(req.userId, app);
  const tokens = tokenRows.map((t) => t.fcm_token);
  const invalid = await sendFcm(tokens, { title, body, channel: copy.channel, data });
  for (const bad of invalid) await removeDeviceToken(bad);
}

export async function notifyStallVendors(stallId: number, req: Omit<NotifyRequest, 'userId'>) {
  const vendors = await vendorUserIdsForStall(stallId);
  for (const v of vendors) {
    await notifyUser({ ...req, userId: v.user_id });
  }
}

export async function notifyManagers(canteenId: number, req: Omit<NotifyRequest, 'userId'>) {
  const managers = await managerUserIds(canteenId);
  for (const m of managers) {
    await notifyUser({ ...req, userId: m.user_id });
  }
}

// --- High-level hooks (called from realtime / bills / payments) ---

export function billNotifyVars(bill: BillView, extra: Record<string, string | number | undefined> = {}) {
  return {
    item: firstItemLabel(bill),
    qty: firstQty(bill),
    stall: bill.stallName,
    bill_no: bill.billNo ?? bill.id,
    items_summary: itemsSummary(bill),
    order_id: bill.orderId,
    bill_id: bill.id,
    ...extra,
  };
}

export async function onBillNew(bill: BillView) {
  await notifyStallVendors(Number(bill.stallId), {
    eventKey: 'vendor.new_order',
    dedupeKey: `bill:${bill.id}:new`,
    vars: billNotifyVars(bill),
    payload: { billId: bill.id, orderId: bill.orderId },
  });
  const { scheduleVendorOrderWaiting, scheduleAdminBillStuck } = await import('./jobs.js');
  await scheduleVendorOrderWaiting(Number(bill.id), Number(bill.stallId));
  await scheduleAdminBillStuck(Number(bill.id), Number(bill.stallId), Number(bill.canteenId));
}

export async function onBillUpdated(bill: BillView, prevStatus?: string) {
  const userId = Number(bill.userId);
  const stallId = Number(bill.stallId);

  if (bill.status === 'ready' && prevStatus !== 'ready') {
    const { cancelBillNotificationJobs, scheduleNotCollectedReminders } = await import('./jobs.js');
    await cancelBillNotificationJobs(Number(bill.id));
    await notifyUser({
      eventKey: 'order.ready',
      userId,
      dedupeKey: `bill:${bill.id}:ready`,
      vars: billNotifyVars(bill),
      payload: { orderId: bill.orderId, billId: bill.id },
    });
    await scheduleNotCollectedReminders(Number(bill.id), userId);
  }

  if (bill.status === 'collected' && prevStatus === 'ready') {
    const { cancelBillNotificationJobs, scheduleFeedback } = await import('./jobs.js');
    await cancelBillNotificationJobs(Number(bill.id));
    await scheduleFeedback(Number(bill.id), userId);
  }

  if (bill.status === 'rejected' && prevStatus !== 'rejected') {
    const amount = bill.refundedAmount || bill.total;
    await notifyUser({
      eventKey: 'order.item_unavailable',
      userId,
      dedupeKey: `bill:${bill.id}:unavailable`,
      vars: billNotifyVars(bill, { amount: formatInr(amount) }),
      payload: { orderId: bill.orderId, billId: bill.id },
      force: true,
    });
    const { scheduleRefundDone } = await import('./jobs.js');
    await scheduleRefundDone(userId, amount, Number(bill.orderId), Number(bill.id));
    await maybeRejectSpike(stallId, Number(bill.canteenId), bill.stallName);
  }

  if (bill.status === 'cancelled' && prevStatus !== 'cancelled') {
    const amount = bill.total;
    const { scheduleRefundDone } = await import('./jobs.js');
    await scheduleRefundDone(userId, amount, Number(bill.orderId), Number(bill.id));
  }

  if (bill.status === 'accepted' && prevStatus !== 'accepted') {
    const { cancelNewBillWatchJobs, scheduleAlmostReady } = await import('./jobs.js');
    await cancelNewBillWatchJobs(Number(bill.id));
    await notifyUser({
      eventKey: 'order.accepted',
      userId,
      dedupeKey: `bill:${bill.id}:accepted`,
      vars: billNotifyVars(bill),
      payload: { orderId: bill.orderId, billId: bill.id },
    });
    if (bill.estimatedReadyAt) {
      const readyAt = new Date(bill.estimatedReadyAt);
      const prepMin = (readyAt.getTime() - Date.now()) / 60_000;
      if (prepMin > 10) await scheduleAlmostReady(Number(bill.id), userId, readyAt);
    }
  }
}

async function maybeRejectSpike(stallId: number, canteenId: number, stallName: string) {
  const r = await one<{ n: number }>(
    pool,
    `SELECT COUNT(*) AS n FROM stall_orders
      WHERE stall_id = ? AND status = 'rejected'
        AND cancelled_at >= UTC_TIMESTAMP() - INTERVAL 30 MINUTE`,
    [stallId],
  );
  const count = Number(r?.n ?? 0);
  if (count < 3) return;
  const bucket = new Date().toISOString().slice(0, 16);
  await notifyManagers(canteenId, {
    eventKey: 'admin.reject_spike',
    dedupeKey: `admin:reject:${stallId}:${bucket}`,
    vars: { stall: stallName, count },
    payload: { screen: 'admin' },
  });
}

/** "Burger Hub", "Burger Hub and Chai Corner", or "3 stalls". */
function stallsLabel(bills: BillView[]) {
  const names = [...new Set(bills.map((b) => b.stallName))];
  if (names.length <= 2) return names.join(' and ');
  return `${names.length} stalls`;
}

export async function onOrderPaid(orderId: number, userId: number, bills: BillView[]) {
  // The student is usually still in the app when payment completes, so force the system alert:
  // without it nothing confirms the order went through and students pay twice.
  await notifyUser({
    eventKey: 'order.placed',
    userId,
    dedupeKey: `order:${orderId}:placed`,
    vars: { stall: stallsLabel(bills), item: firstItemLabel(bills[0]!), order_id: orderId },
    payload: { orderId: String(orderId) },
    force: true,
  });

  const ready = bills.filter((b) => b.status === 'ready').length;
  const total = bills.length;
  if (ready > 0 && ready < total) {
    const readyItems = bills
      .filter((b) => b.status === 'ready')
      .map((b) => firstItemLabel(b))
      .join(' and ');
    const pending = bills.find((b) => b.status !== 'ready');
    await notifyUser({
      eventKey: 'order.partly_ready',
      userId,
      dedupeKey: `order:${orderId}:partly:${ready}`,
      vars: {
        ready_count: ready,
        total_count: total,
        ready_items: readyItems,
        pending_item: pending ? firstItemLabel(pending) : 'Another item',
      },
      payload: { orderId: String(orderId) },
    });
  }
}

export async function onRefundCompleted(userId: number, amount: number, orderId: number, billId?: number) {
  await notifyUser({
    eventKey: 'order.refund_done',
    userId,
    dedupeKey: `refund:${orderId}:${billId ?? 'order'}:done`,
    vars: { amount: formatInr(amount) },
    payload: { orderId: String(orderId), billId: billId ? String(billId) : '' },
    force: true,
  });
}

export async function onWrongPickupCode(bill: BillView, attempts: number) {
  if (attempts !== 3) return;
  await notifyStallVendors(Number(bill.stallId), {
    eventKey: 'vendor.code_attempts',
    dedupeKey: `bill:${bill.id}:code3`,
    vars: billNotifyVars(bill),
    payload: { billId: bill.id },
  });
}

export async function onStallClosedForStudents(stallId: number, stallName: string, closeTime: string) {
  const bills = await rows<{ user_id: number; stall_order_id: number; order_id: number }>(
    pool,
    `SELECT o.user_id, so.stall_order_id, so.order_id FROM stall_orders so
       JOIN orders o ON o.order_id = so.order_id
      WHERE so.stall_id = ? AND so.status IN ('new','accepted','preparing','ready')`,
    [stallId],
  );
  for (const b of bills) {
    await notifyUser({
      eventKey: 'order.stall_closing',
      userId: b.user_id,
      dedupeKey: `stall:close:${stallId}:${b.stall_order_id}`,
      vars: { stall: stallName, close_time: closeTime },
      payload: { orderId: String(b.order_id), billId: String(b.stall_order_id), screen: 'menu' },
      force: true,
    });
  }
}

export async function onBackInStock(stallId: number, stallName: string, productName: string) {
  const buyers = await rows<{ user_id: number }>(
    pool,
    `SELECT DISTINCT o.user_id FROM order_items oi
       JOIN stall_orders so ON so.stall_order_id = oi.stall_order_id
       JOIN orders o ON o.order_id = so.order_id
       JOIN products p ON p.product_id = oi.product_id
      WHERE p.stall_id = ? AND p.product_name = ? AND so.created_at >= UTC_TIMESTAMP() - INTERVAL 30 DAY
      LIMIT 100`,
    [stallId, productName],
  );
  const day = new Date().toISOString().slice(0, 10);
  for (const u of buyers) {
    await notifyUser({
      eventKey: 'promo.back_in_stock',
      userId: u.user_id,
      dedupeKey: `stock:back:${stallId}:${productName}:${u.user_id}:${day}`,
      vars: { item: productName, stall: stallName },
      payload: { screen: 'menu' },
    });
  }
}

export async function onProductReviewed(stallId: number, productName: string, approved: boolean, reason?: string) {
  await notifyStallVendors(stallId, {
    eventKey: approved ? 'vendor.menu_approved' : 'vendor.menu_rejected',
    dedupeKey: `menu:${stallId}:${productName}:${approved ? 'ok' : 'no'}`,
    vars: { item: productName, reason: reason ?? 'Does not meet guidelines' },
    payload: { screen: 'menu' },
  });
}

export async function onPayoutSent(stallId: number, amount: number, period: string) {
  await notifyStallVendors(stallId, {
    eventKey: 'vendor.payout_sent',
    dedupeKey: `payout:${stallId}:${period}`,
    vars: { amount: formatInr(amount), period },
    payload: { screen: 'bill' },
  });
}

export async function onStockChange(userId: number, stallId: number, productName: string, stock: number, prevStock?: number) {
  if (stock === 0) {
    await notifyStallVendors(stallId, {
      eventKey: 'vendor.sold_out',
      dedupeKey: `stock:${stallId}:${productName}:0`,
      vars: { item: productName },
      payload: { screen: 'stock' },
    });
  } else if (stock <= 3) {
    await notifyStallVendors(stallId, {
      eventKey: 'vendor.low_stock',
      dedupeKey: `stock:${stallId}:${productName}:${stock}`,
      vars: { item: productName, stock },
      payload: { screen: 'stock' },
    });
  }
  if (prevStock === 0 && stock > 0) {
    const stall = await one<{ stall_name: string }>(pool, 'SELECT stall_name FROM stalls WHERE stall_id = ?', [stallId]);
    await onBackInStock(stallId, stall?.stall_name ?? 'Stall', productName);
  }
}

export async function registerDeviceToken(input: {
  userId: number;
  app: 'student' | 'vendor';
  platform: 'android' | 'ios' | 'web';
  fcmToken: string;
  stallId?: number;
}) {
  await exec(
    pool,
    `INSERT INTO device_tokens (user_id, app, stall_id, platform, fcm_token) VALUES (?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE user_id = VALUES(user_id), app = VALUES(app), stall_id = VALUES(stall_id), platform = VALUES(platform), updated_at = UTC_TIMESTAMP()`,
    [input.userId, input.app, input.stallId ?? null, input.platform, input.fcmToken],
  );
}

export async function removeDeviceToken(fcmToken: string) {
  await exec(pool, 'DELETE FROM device_tokens WHERE fcm_token = ?', [fcmToken]);
}

export async function removeAllDeviceTokens(userId: number) {
  await exec(pool, 'DELETE FROM device_tokens WHERE user_id = ?', [userId]);
}

export async function listInbox(userId: number, limit = 50) {
  const rows_ = await rows<{
    inbox_id: number;
    event_key: string;
    title: string;
    body: string;
    deep_link: string;
    payload_json: string | null;
    read_at: Date | null;
    created_at: Date;
  }>(pool, 'SELECT * FROM notification_inbox WHERE user_id = ? ORDER BY created_at DESC LIMIT ?', [userId, limit]);
  return rows_.map((r) => ({
    id: String(r.inbox_id),
    eventKey: r.event_key,
    title: r.title,
    body: r.body,
    deepLink: r.deep_link,
    payload:
      r.payload_json == null
        ? {}
        : typeof r.payload_json === 'string'
          ? JSON.parse(r.payload_json)
          : (r.payload_json as Record<string, unknown>),
    readAt: r.read_at?.toISOString() ?? null,
    createdAt: r.created_at.toISOString(),
  }));
}

export async function unreadInboxCount(userId: number) {
  const r = await one<{ n: number }>(pool, 'SELECT COUNT(*) AS n FROM notification_inbox WHERE user_id = ? AND read_at IS NULL', [userId]);
  return Number(r?.n ?? 0);
}

export async function markInboxRead(userId: number, inboxId?: number) {
  if (inboxId) {
    await exec(pool, 'UPDATE notification_inbox SET read_at = UTC_TIMESTAMP() WHERE inbox_id = ? AND user_id = ?', [inboxId, userId]);
    return;
  }
  await exec(pool, 'UPDATE notification_inbox SET read_at = UTC_TIMESTAMP() WHERE user_id = ? AND read_at IS NULL', [userId]);
}

export async function setPromoPreference(userId: number, enabled: boolean) {
  await exec(pool, 'UPDATE users SET promo_notifications_enabled = ? WHERE user_id = ?', [enabled ? 1 : 0, userId]);
}

export { formatIstTime };