import type { PoolConnection } from 'mysql2/promise';
import { IST_TODAY, exec, one, pool, rows, withTx } from '../db/pool.js';
import { AppError, badRequest, conflict, forbidden, notFound } from '../errors.js';
import type { AuthUser } from '../middleware/auth.js';
import { publishBills } from '../realtime.js';
import { canteenTakesOrders, effectiveStallStatus, iso, toPaise, toRupees } from '../util.js';
import { audit } from './audit.js';
import { bustMenuCache } from './menu.js';
import { OPEN_BILL_STATUSES, loadBills } from './orders.js';
import { insertRefund } from './payments.js';

const MAX_CODE_ATTEMPTS = 4; // same as the vendor app
const CODE_LOCK_MINUTES = 5;
const UNDO_READY_SECONDS = 10; // the vendor app offers 5 seconds; a little slack for a slow network
const OFFLINE_MAX_AGE_MS = 24 * 60 * 60 * 1000;
const OFFLINE_CLOCK_SKEW_MS = 5 * 60 * 1000;

export const REJECT_REASONS = ['OUT_OF_STOCK', 'ITEM_UNAVAILABLE', 'KITCHEN_ISSUE', 'STALL_EMERGENCY', 'STALL_REJECTED'] as const;

const actorOf = (u: AuthUser) => ({ id: u.id, role: u.role });

function vendorStall(user: AuthUser) {
  if (user.role !== 'vendor' || !user.stallId) throw forbidden('NOT_A_VENDOR', 'This account is not linked to a stall');
  return user.stallId;
}

export async function successfulPaymentId(conn: PoolConnection, orderId: number) {
  const p = await one<{ payment_id: number }>(conn, "SELECT payment_id FROM payments WHERE order_id = ? AND payment_status = 'success' ORDER BY payment_id LIMIT 1", [orderId]);
  return p?.payment_id ?? null;
}

/** Food that will not be made goes back on sale. */
export async function returnStock(conn: PoolConnection, billId: number) {
  const items = await rows<{ product_id: number; quantity: number }>(
    conn,
    "SELECT product_id, quantity FROM order_items WHERE stall_order_id = ? AND item_status = 'active' AND quantity > 0 ORDER BY product_id",
    [billId],
  );
  for (const i of items) await exec(conn, 'UPDATE products SET stock_quantity = stock_quantity + ? WHERE product_id = ?', [i.quantity, i.product_id]);
}

export async function lockBill(conn: PoolConnection, billId: number) {
  const bill = await one(
    conn,
    `SELECT so.*, o.user_id FROM stall_orders so JOIN orders o ON o.order_id = so.order_id WHERE so.stall_order_id = ? FOR UPDATE`,
    [billId],
  );
  if (!bill) throw notFound('BILL_NOT_FOUND', 'Bill not found');
  return bill;
}

// ---------------------------------------------------------------- vendor

const LIST_FILTERS: Record<string, readonly string[]> = {
  active: OPEN_BILL_STATUSES,
  new: ['new'],
  accepted: ['accepted'],
  preparing: ['preparing'],
  ready: ['ready'],
  collected: ['collected'],
  closed: ['collected', 'rejected', 'cancelled', 'refunded'],
  all: ['new', 'accepted', 'preparing', 'ready', 'collected', 'rejected', 'cancelled', 'refunded'],
};

/**
 * The live board: this stall's paid bills (a vendor never sees another stall's bills).
 * Today by default; `date` (YYYY-MM-DD, IST) shows an earlier day for order history.
 */
export async function listVendorBills(user: AuthUser, filter = 'active', date?: string) {
  const stallId = vendorStall(user);
  const statuses = LIST_FILTERS[filter];
  if (!statuses) throw badRequest('INVALID_FILTER', `status must be one of: ${Object.keys(LIST_FILTERS).join(', ')}`);
  const day = date ? '?' : IST_TODAY;
  const params = date ? [stallId, date, statuses] : [stallId, statuses];
  const bills = await loadBills(pool, `so.stall_id = ? AND so.bill_date = ${day} AND so.status IN (?)`, params, 'so.stall_order_id ASC');
  return { bills: bills.map(({ userId: _u, ...b }) => b) };
}

/** The vendor's stall and its current state (open / paused until / closed). */
export async function getVendorStall(user: AuthUser) {
  const stallId = vendorStall(user);
  const s = await one(
    pool,
    `SELECT s.*, c.canteen_name, c.status AS canteen_status, c.opening_time, c.closing_time, c.last_order_minutes
       FROM stalls s JOIN canteens c ON c.canteen_id = s.canteen_id WHERE s.stall_id = ?`,
    [stallId],
  );
  if (!s) throw notFound('STALL_NOT_FOUND', 'Stall not found');
  const hours = {
    status: s.canteen_status as 'open' | 'closed',
    opening_time: s.opening_time as string,
    closing_time: s.closing_time as string,
    last_order_minutes: s.last_order_minutes as number,
  };
  return {
    stall: {
      id: String(s.stall_id),
      name: s.stall_name,
      canteenId: String(s.canteen_id),
      canteenName: s.canteen_name,
      billPrefix: s.bill_prefix,
      status: effectiveStallStatus(s as never),
      pausedUntil: iso(s.paused_until),
      avgPrepMinutes: s.avg_prep_minutes,
      updatedAt: iso(s.updated_at),
      // Batches (shared by every phone at the stall).
      batchSize: s.batch_size,
      batchCloseMin: s.batch_close_min,
      nextBatchAfter: s.next_batch_after && (s.next_batch_after as Date).getTime() > Date.now() ? iso(s.next_batch_after) : null,
      // What this server supports. offlineHandover: handover accepts offlineAt, validates and audits it.
      capabilities: { offlineHandover: true, batches: true, closing: true },
      // Students can only order while the canteen is switched on AND inside its hours (minus the last-order
      // margin), whatever the stall's own status is. The vendor app shows this next to "Accepting orders".
      canteen: {
        takingOrders: canteenTakesOrders(hours),
        openingTime: hours.opening_time.slice(0, 5),
        closingTime: hours.closing_time.slice(0, 5),
        lastOrderMinutes: hours.last_order_minutes,
      },
    },
  };
}

/** Every item of the vendor's stall (also the ones switched off or waiting for approval), for the menu and stock screens. */
export async function listVendorProducts(user: AuthUser) {
  const stallId = vendorStall(user);
  const products = await rows(
    pool,
    `SELECT p.*, (dm.product_id IS NOT NULL) AS on_menu, COALESCE(sold.qty, 0) AS sold_today FROM products p
       LEFT JOIN daily_menu dm ON dm.product_id = p.product_id AND dm.menu_date = ${IST_TODAY}
       LEFT JOIN (SELECT oi.product_id, SUM(oi.quantity) AS qty FROM order_items oi
                    JOIN stall_orders so ON so.stall_order_id = oi.stall_order_id
                   WHERE so.stall_id = ? AND so.bill_date = ${IST_TODAY} AND oi.item_status = 'active'
                     AND so.status IN ('new','accepted','preparing','ready','collected')
                   GROUP BY oi.product_id) sold ON sold.product_id = p.product_id
      WHERE p.stall_id = ? ORDER BY p.product_name`,
    [stallId, stallId],
  );
  return {
    products: products.map((p) => ({
      id: String(p.product_id),
      stallId: String(p.stall_id),
      name: p.product_name,
      category: p.category,
      description: p.description,
      price: p.price,
      isVeg: Boolean(p.is_veg),
      imageUrl: p.image_url,
      prepMinutes: p.prep_minutes,
      stockQuantity: p.stock_quantity,
      dailyDefaultQty: p.daily_default_qty,
      /** Units sold today in paid bills that were not cancelled or refunded (IST day). */
      soldToday: Number(p.sold_today),
      isActive: Boolean(p.is_active),
      approvalStatus: p.approval_status,
      onTodaysMenu: Boolean(p.on_menu),
    })),
  };
}

/** Finds today's open bill with this pickup code at the vendor's stall. */
export async function findBillByCode(user: AuthUser, code: string) {
  const stallId = vendorStall(user);
  const [bill] = await loadBills(pool, `so.stall_id = ? AND so.bill_date = ${IST_TODAY} AND so.active_code = ?`, [stallId, code]);
  if (!bill) throw notFound('CODE_NOT_FOUND', 'No open bill with this code at your stall today');
  const { userId: _u, ...rest } = bill;
  return { bill: rest };
}

const TRANSITIONS = {
  accepted: { from: ['new'], set: 'accepted_at = UTC_TIMESTAMP(), estimated_ready_at = UTC_TIMESTAMP() + INTERVAL ? MINUTE' },
  preparing: { from: ['new', 'accepted'], set: 'preparing_at = UTC_TIMESTAMP(), accepted_at = COALESCE(accepted_at, UTC_TIMESTAMP())' },
  ready: { from: ['new', 'accepted', 'preparing'], set: 'ready_at = UTC_TIMESTAMP()' },
  rejected: { from: ['new', 'accepted', 'preparing'], set: 'cancelled_at = UTC_TIMESTAMP(), cancel_reason = ?' },
} as const;

export type VendorStatus = keyof typeof TRANSITIONS;

/**
 * The body of a status change on a bill the caller has locked (lockBill), inside the caller's transaction: check the
 * transition, update, refund and return stock on rejection, audit. Used for one bill (setBillStatus) and for a whole
 * batch at once (services/batches.ts), so a batch decision is all-or-nothing.
 */
export async function applyBillStatus(
  conn: PoolConnection,
  user: AuthUser,
  bill: Record<string, any>, // eslint-disable-line @typescript-eslint/no-explicit-any
  input: { status: VendorStatus; reason?: string; prepMinutes?: number },
) {
  const rule = TRANSITIONS[input.status];
  const billId = bill.stall_order_id as number;
  if (!(rule.from as readonly string[]).includes(bill.status)) {
    throw conflict('INVALID_TRANSITION', `A ${bill.status} bill cannot be marked ${input.status}`, { status: bill.status });
  }
  const params: unknown[] = [];
  if (input.status === 'accepted') {
    const stall = await one<{ avg_prep_minutes: number }>(conn, 'SELECT avg_prep_minutes FROM stalls WHERE stall_id = ?', [bill.stall_id]);
    params.push(input.prepMinutes ?? stall?.avg_prep_minutes ?? 5);
  }
  if (input.status === 'rejected') {
    if (!input.reason || !(REJECT_REASONS as readonly string[]).includes(input.reason)) {
      throw badRequest('REASON_REQUIRED', `Give a reason: ${REJECT_REASONS.join(', ')}`);
    }
    params.push(input.reason);
  }
  await exec(conn, `UPDATE stall_orders SET status = ?, ${rule.set} WHERE stall_order_id = ?`, [input.status, ...params, billId]);
  if (input.status === 'rejected') {
    if (input.reason !== 'OUT_OF_STOCK') await returnStock(conn, billId);
    await insertRefund(conn, {
      orderId: bill.order_id,
      billId,
      paymentId: await successfulPaymentId(conn, bill.order_id),
      // The stall turned it down, so the student also gets this bill's share of both fees back.
      amount: toRupees(toPaise(bill.total) + toPaise(bill.platform_fee) + toPaise(bill.convenience_fee)),
      reason: input.reason!,
      requestedBy: user.id,
    });
  }
  await audit(conn, actorOf(user), `bill_${input.status}`, 'stall_orders', billId, { status: bill.status }, { status: input.status, reason: input.reason });
}

/** Accept → Preparing → Ready, or Reject (with a reason; the student is refunded for that bill). */
export async function setBillStatus(user: AuthUser, billId: number, input: { status: VendorStatus; reason?: string; prepMinutes?: number }) {
  const stallId = vendorStall(user);
  const before = await one<{ status: string }>(pool, 'SELECT status FROM stall_orders WHERE stall_order_id = ?', [billId]);
  const previousStatus = before?.status;
  await withTx(async (conn) => {
    const bill = await lockBill(conn, billId);
    if (bill.stall_id !== stallId) throw forbidden('WRONG_STALL', 'This bill belongs to another stall');
    // Undo "Ready" (vendor app's 5-second undo): Ready → Preparing, only just after it was marked Ready.
    if (bill.status === 'ready' && input.status === 'preparing') {
      const readyAt = bill.ready_at as Date | null;
      if (!readyAt || Date.now() - readyAt.getTime() > UNDO_READY_SECONDS * 1000) {
        throw conflict('UNDO_WINDOW_EXPIRED', 'Too late to undo Ready', { readyAt: iso(readyAt) });
      }
      await exec(conn, "UPDATE stall_orders SET status = 'preparing', ready_at = NULL WHERE stall_order_id = ?", [billId]);
      await audit(conn, actorOf(user), 'bill_undo_ready', 'stall_orders', billId, { status: 'ready' }, { status: 'preparing' });
      return;
    }
    await applyBillStatus(conn, user, bill, input);
  });
  await publishBills([billId], 'bill.updated', { previousStatusByBillId: previousStatus ? { [billId]: previousStatus } : undefined });
  const [bill] = await loadBills(pool, 'so.stall_order_id = ?', [billId]);
  const { userId: _u, ...rest } = bill;
  return { bill: rest };
}

/**
 * Counter handover with the student's 3-digit code (OTP workflow guide).
 * The bill row is locked, so two simultaneous handovers cannot both succeed; the code works once.
 */
export async function handover(user: AuthUser, billId: number, code: string, offlineAt?: string) {
  const stallId = vendorStall(user);
  // A handover the phone recorded while offline is reconciled with its original time: not in the future (a few minutes
  // of clock difference allowed) and not older than 24 hours.
  let offline: Date | null = null;
  if (offlineAt) {
    // Whole seconds (DATETIME would round the milliseconds, possibly into the next second).
    offline = new Date(Math.floor(new Date(offlineAt).getTime() / 1000) * 1000);
    const age = Date.now() - offline.getTime();
    if (Number.isNaN(age) || age < -OFFLINE_CLOCK_SKEW_MS || age > OFFLINE_MAX_AGE_MS) {
      throw badRequest('OFFLINE_TIME_INVALID', 'The offline handover time must be within the last 24 hours.', { offlineAt });
    }
  }
  const result = await withTx(async (conn) => {
    const bill = await lockBill(conn, billId);
    if (bill.stall_id !== stallId) return { error: forbidden('WRONG_STALL', 'This bill belongs to another stall') };
    if (bill.status === 'collected') {
      return { error: conflict('ALREADY_COLLECTED', 'This bill was already collected', { collectedAt: iso(bill.collected_at), collectedBy: String(bill.collected_by) }) };
    }
    if (bill.status !== 'ready') {
      const notReady = ['new', 'accepted', 'preparing'].includes(bill.status);
      return {
        error: conflict(notReady ? 'ORDER_NOT_READY' : 'BILL_NOT_ACTIVE', notReady ? 'Mark the order Ready before handing it over' : `This bill is ${bill.status}`, {
          status: bill.status,
        }),
      };
    }
    if (bill.code_locked_until && (bill.code_locked_until as Date).getTime() > Date.now()) {
      return { error: new AppError(423, 'CODE_LOCKED', 'Too many wrong codes. Try again in a few minutes.', { lockedUntil: iso(bill.code_locked_until) }) };
    }
    if (bill.pickup_code !== code) {
      const attempts = Number(bill.code_attempts) + 1;
      const locked = attempts >= MAX_CODE_ATTEMPTS;
      await exec(
        conn,
        `UPDATE stall_orders SET code_attempts = ?, code_locked_until = ${locked ? `UTC_TIMESTAMP() + INTERVAL ${CODE_LOCK_MINUTES} MINUTE` : 'NULL'}
          WHERE stall_order_id = ?`,
        [locked ? 0 : attempts, billId],
      );
      await audit(conn, actorOf(user), 'handover_wrong_code', 'stall_orders', billId, undefined, { attempts });
      const wrongAttempts = locked ? MAX_CODE_ATTEMPTS : attempts;
      // Committed first, then reported, so the attempt counts even though the request "fails".
      return {
        error: locked
          ? new AppError(423, 'CODE_LOCKED', 'Too many wrong codes. Try again in a few minutes.')
          : badRequest('CODE_WRONG', 'That code does not match this bill', { attemptsLeft: MAX_CODE_ATTEMPTS - attempts }),
        wrongAttempts,
      };
    }
    await exec(
      conn,
      `UPDATE stall_orders SET status = 'collected', collected_at = UTC_TIMESTAMP(), collected_offline_at = ?, collected_by = ?, code_attempts = 0
        WHERE stall_order_id = ? AND status = 'ready'`,
      [offline, user.id, billId],
    );
    if (offline) {
      await audit(conn, actorOf(user), 'handover_offline', 'stall_orders', billId, { status: 'ready' }, { status: 'collected', offlineAt: offline.toISOString() });
    } else {
      await audit(conn, actorOf(user), 'handover', 'stall_orders', billId, { status: 'ready' }, { status: 'collected' });
    }
    return { error: null };
  });
  if (result.error) {
    if ('wrongAttempts' in result && result.wrongAttempts === 3) {
      const [bill] = await loadBills(pool, 'so.stall_order_id = ?', [billId]);
      if (bill) {
        const { onWrongPickupCode } = await import('../../../notifications/backend/notify.js');
        await onWrongPickupCode(bill, 3);
      }
    }
    throw result.error;
  }
  await publishBills([billId], 'bill.updated', { previousStatusByBillId: { [billId]: 'ready' } });
  const [bill] = await loadBills(pool, 'so.stall_order_id = ?', [billId]);
  const { userId: _u, ...rest } = bill;
  return { bill: rest };
}

/** GET /vendor/bills/:id/history: every recorded change of the bill (who, what, when), oldest first. */
export async function billHistory(user: AuthUser, billId: number, permissions: { correctOrders: boolean }) {
  const stallId = vendorStall(user);
  const bill = await one<{ stall_id: number }>(pool, 'SELECT stall_id FROM stall_orders WHERE stall_order_id = ?', [billId]);
  if (!bill) throw notFound('BILL_NOT_FOUND', 'Bill not found');
  if (bill.stall_id !== stallId) throw forbidden('WRONG_STALL', 'This bill belongs to another stall');
  const list = await rows(
    pool,
    `SELECT a.action, a.role, a.actor_user_id, u.name, a.old_value, a.new_value, a.created_at
       FROM audit_log a LEFT JOIN users u ON u.user_id = a.actor_user_id
      WHERE a.table_name = 'stall_orders' AND a.record_id = ? ORDER BY a.audit_id`,
    [billId],
  );
  const json = (v: unknown) => (typeof v === 'string' ? JSON.parse(v) : (v ?? null));
  return {
    history: list.map((a) => ({
      action: a.action,
      role: a.role,
      actorUserId: a.actor_user_id == null ? null : String(a.actor_user_id),
      name: a.name ?? (a.role === 'system' ? 'System' : null),
      oldValue: json(a.old_value),
      newValue: json(a.new_value),
      createdAt: iso(a.created_at),
    })),
    permissions,
  };
}

/**
 * Manual correction when the counter device failed: an accepted, preparing or ready bill is marked collected after the
 * student's code is checked. Needs the correctOrders permission (checked by the route). Audited with the reason and the
 * previous status. Never for a collected, cancelled, rejected, refunded or expired bill.
 */
export async function manualCollect(user: AuthUser, billId: number, input: { code: string; reason: string }) {
  const stallId = vendorStall(user);
  await withTx(async (conn) => {
    const bill = await lockBill(conn, billId);
    if (bill.stall_id !== stallId) throw forbidden('WRONG_STALL', 'This bill belongs to another stall');
    if (bill.status === 'collected') {
      throw conflict('ALREADY_COLLECTED', 'This bill was already collected', { collectedAt: iso(bill.collected_at), collectedBy: String(bill.collected_by) });
    }
    if (!['accepted', 'preparing', 'ready'].includes(bill.status)) {
      throw conflict('BILL_NOT_ACTIVE', `This bill is ${bill.status}`, { status: bill.status });
    }
    if (bill.pickup_code !== input.code) throw badRequest('CODE_WRONG', 'That code does not match this bill');
    await exec(
      conn,
      `UPDATE stall_orders SET status = 'collected', accepted_at = COALESCE(accepted_at, UTC_TIMESTAMP()), ready_at = COALESCE(ready_at, UTC_TIMESTAMP()),
              collected_at = UTC_TIMESTAMP(), collected_by = ?, code_attempts = 0 WHERE stall_order_id = ?`,
      [user.id, billId],
    );
    await audit(conn, actorOf(user), 'manual_correction', 'stall_orders', billId, { status: bill.status }, { status: 'collected', reason: input.reason });
  });
  await publishBills([billId], 'bill.updated');
  const [bill] = await loadBills(pool, 'so.stall_order_id = ?', [billId]);
  const { userId: _u, ...rest } = bill;
  return { bill: rest };
}

/** Two-tap stock changes: set today's quantity, or switch the item on/off. */
export async function updateProduct(user: AuthUser, productId: number, input: { stockQuantity?: number; isActive?: boolean }) {
  const stallId = vendorStall(user);
  let prevStock: number | undefined;
  const canteenId = await withTx(async (conn) => {
    const p = await one(conn, 'SELECT p.*, s.canteen_id FROM products p JOIN stalls s ON s.stall_id = p.stall_id WHERE p.product_id = ? FOR UPDATE', [productId]);
    if (!p) throw notFound('PRODUCT_NOT_FOUND', 'Item not found');
    if (p.stall_id !== stallId) throw forbidden('WRONG_STALL', 'This item belongs to another stall');
    prevStock = Number(p.stock_quantity);
    await exec(conn, 'UPDATE products SET stock_quantity = COALESCE(?, stock_quantity), is_active = COALESCE(?, is_active) WHERE product_id = ?', [
      input.stockQuantity ?? null,
      input.isActive ?? null,
      productId,
    ]);
    await audit(conn, actorOf(user), 'product_update', 'products', productId, { stockQuantity: p.stock_quantity, isActive: Boolean(p.is_active) }, input);
    return p.canteen_id as number;
  });
  await bustMenuCache([canteenId]);
  const p = await one(pool, 'SELECT * FROM products WHERE product_id = ?', [productId]);
  if (input.stockQuantity !== undefined) {
    const { onStockChange } = await import('../../../notifications/backend/notify.js');
    await onStockChange(user.id, stallId, p!.product_name as string, Number(p!.stock_quantity), prevStock);
  }
  return { product: { id: String(p!.product_id), name: p!.product_name, stockQuantity: p!.stock_quantity, isActive: Boolean(p!.is_active), price: p!.price } };
}

/**
 * Emergency stop: every paid bill of the stall not yet accepted is rejected (STALL_EMERGENCY), its food goes back on
 * sale and a refund of the bill plus both fee shares is requested (the stall's fault). Returns the bill ids.
 * Used by the vendor app and the admin panel; runs inside the caller's transaction.
 */
export async function rejectNewBillsForEmergency(conn: PoolConnection, stallId: number, actorId: number) {
  const notStarted = await rows<{ stall_order_id: number; order_id: number; total: number; platform_fee: number; convenience_fee: number }>(
    conn,
    "SELECT stall_order_id, order_id, total, platform_fee, convenience_fee FROM stall_orders WHERE stall_id = ? AND status = 'new' ORDER BY stall_order_id FOR UPDATE",
    [stallId],
  );
  for (const b of notStarted) {
    await exec(
      conn,
      "UPDATE stall_orders SET status = 'rejected', cancelled_at = UTC_TIMESTAMP(), cancel_reason = 'STALL_EMERGENCY' WHERE stall_order_id = ? AND status = 'new'",
      [b.stall_order_id],
    );
    await returnStock(conn, b.stall_order_id);
    await insertRefund(conn, {
      orderId: b.order_id,
      billId: b.stall_order_id,
      paymentId: await successfulPaymentId(conn, b.order_id),
      amount: toRupees(toPaise(b.total) + toPaise(b.platform_fee) + toPaise(b.convenience_fee)),
      reason: 'STALL_EMERGENCY',
      requestedBy: actorId,
    });
  }
  return notStarted.map((b) => b.stall_order_id);
}

/**
 * Pause (auto-resumes), Close for today, Resume, or Emergency stop.
 * Pause and Close: paid orders already on the board continue normally.
 * Emergency stop (gas cut, power failure…): the stall closes and every paid order not yet started is
 * rejected and refunded (STALL_EMERGENCY); orders already cooking stay on the board.
 */
export async function setStallStatus(
  user: AuthUser,
  input: { action: 'pause' | 'close' | 'resume' | 'emergency'; minutes?: number; reason?: string; detail?: string },
) {
  const stallId = vendorStall(user);
  const { canteenId, refundedBillIds, preparingBillIds } = await withTx(async (conn) => {
    const s = await one(conn, 'SELECT * FROM stalls WHERE stall_id = ? FOR UPDATE', [stallId]);
    let refunded: number[] = [];
    let preparing: number[] = [];
    if (input.action === 'pause') {
      if (!input.minutes) throw badRequest('MINUTES_REQUIRED', 'Pause needs minutes (10, 15 or 30)');
      await exec(conn, "UPDATE stalls SET status = 'paused', paused_until = UTC_TIMESTAMP() + INTERVAL ? MINUTE WHERE stall_id = ?", [input.minutes, stallId]);
    } else if (input.action === 'close' || input.action === 'emergency') {
      await exec(conn, "UPDATE stalls SET status = 'closed', paused_until = NULL WHERE stall_id = ?", [stallId]);
    } else {
      await exec(conn, "UPDATE stalls SET status = 'open', paused_until = NULL WHERE stall_id = ?", [stallId]);
    }
    if (input.action === 'emergency') {
      refunded = await rejectNewBillsForEmergency(conn, stallId, user.id);
      preparing = (
        await rows<{ stall_order_id: number }>(
          conn,
          "SELECT stall_order_id FROM stall_orders WHERE stall_id = ? AND status IN ('accepted','preparing','ready')",
          [stallId],
        )
      ).map((b) => b.stall_order_id);
    }
    await audit(conn, actorOf(user), `stall_${input.action}`, 'stalls', stallId, { status: s!.status }, { ...input, refundedBills: refunded });
    return { canteenId: s!.canteen_id as number, refundedBillIds: refunded, preparingBillIds: preparing };
  });
  await bustMenuCache([canteenId]);
  if (refundedBillIds.length) await publishBills(refundedBillIds, 'bill.updated', { previousStatusByBillId: Object.fromEntries(refundedBillIds.map((id) => [id, 'new'])) });
  const s = await one(
    pool,
    `SELECT s.*, c.closing_time FROM stalls s JOIN canteens c ON c.canteen_id = s.canteen_id WHERE s.stall_id = ?`,
    [stallId],
  );
  if (input.action === 'close' || input.action === 'emergency') {
    const { onStallClosedForStudents } = await import('../../../notifications/backend/notify.js');
    const closeTime = String(s!.closing_time).slice(0, 5);
    await onStallClosedForStudents(stallId, s!.stall_name as string, closeTime);
  }
  if (input.action === 'pause') {
    const { scheduleStallPausedCheck } = await import('../../../notifications/backend/jobs.js');
    await scheduleStallPausedCheck(stallId, canteenId, s!.stall_name as string);
  }
  return {
    stall: { id: String(stallId), name: s!.stall_name, status: effectiveStallStatus(s as never), pausedUntil: iso(s!.paused_until) },
    refundedBillIds: refundedBillIds.map(String),
    preparingBillIds: preparingBillIds.map(String),
  };
}

// ---------------------------------------------------------------- student

/** The student cancels one bill before the kitchen starts it. That bill is refunded; its food goes back on sale. */
export async function cancelBillByStudent(user: AuthUser, billId: number) {
  let previousStatus = '';
  const canteenId = await withTx(async (conn) => {
    const bill = await lockBill(conn, billId);
    previousStatus = bill.status as string;
    if (bill.user_id !== user.id) throw notFound('BILL_NOT_FOUND', 'Bill not found');
    if (!['new', 'accepted'].includes(bill.status)) {
      throw conflict('CANNOT_CANCEL', 'This bill can only be cancelled before the kitchen starts preparing it', { status: bill.status });
    }
    await exec(conn, "UPDATE stall_orders SET status = 'cancelled', cancelled_at = UTC_TIMESTAMP(), cancel_reason = 'CANCELLED_BY_USER' WHERE stall_order_id = ?", [
      billId,
    ]);
    await returnStock(conn, billId);
    await insertRefund(conn, {
      orderId: bill.order_id,
      billId,
      paymentId: await successfulPaymentId(conn, bill.order_id),
      amount: bill.total, // the student's own choice: the platform fee is kept
      reason: 'CANCELLED_BY_USER',
      requestedBy: user.id,
    });
    await audit(conn, actorOf(user), 'bill_cancelled', 'stall_orders', billId, { status: bill.status }, { status: 'cancelled' });
    return bill.canteen_id as number;
  });
  await bustMenuCache([canteenId]);
  await publishBills([billId], 'bill.updated', { previousStatusByBillId: previousStatus ? { [billId]: previousStatus } : undefined });
  const [bill] = await loadBills(pool, 'so.stall_order_id = ?', [billId]);
  const { userId: _u, ...rest } = bill;
  return { bill: rest };
}
