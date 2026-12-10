import type { PoolConnection } from 'mysql2/promise';
import { IST_TODAY, exec, isDuplicateKey, one, pool, rows, withTx, withTxRetry } from '../db/pool.js';
import { conflict, forbidden, notFound } from '../errors.js';
import { logger } from '../logger.js';
import type { AuthUser } from '../middleware/auth.js';
import { publishBatch, publishBills } from '../realtime.js';
import { iso, orderCode } from '../util.js';
import { audit } from './audit.js';
import { REJECT_REASONS, applyBillStatus, lockBill } from './bills.js';
import { bustMenuCache } from './menu.js';
import { loadBills } from './orders.js';

/**
 * Vendor batches (Backend Change Guide section 4). Every paid bill joins its stall's open batch; a batch closes when it
 * reaches the stall's batch size or after batch_close_min minutes, and the vendor then accepts or declines the whole
 * batch in one transaction. The server owns the grouping, so every phone at a stall sees the same batches.
 */

const actorOf = (u: AuthUser) => ({ id: u.id, role: u.role });
const REVIEW = ['open', 'awaiting_acceptance'];
const EARLIER = 'Earlier';

function vendorStall(user: AuthUser) {
  if (user.role !== 'vendor' || !user.stallId) throw forbidden('NOT_A_VENDOR', 'This account is not linked to a stall');
  return user.stallId;
}

/** A, B ... Z, AA, AB ... (0 → A). */
export function batchLabel(n: number): string {
  let s = '';
  let i = n + 1;
  while (i > 0) {
    const r = (i - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    i = Math.floor((i - 1) / 26);
  }
  return s;
}

/** A new open batch with the stall's next label for today. */
async function openBatch(conn: PoolConnection, stallId: number) {
  const used = await one<{ n: number }>(
    conn,
    `SELECT COUNT(*) AS n FROM batches WHERE stall_id = ? AND batch_date = ${IST_TODAY} AND label NOT LIKE '${EARLIER}%'`,
    [stallId],
  );
  for (let k = Number(used?.n ?? 0); k < Number(used?.n ?? 0) + 50; k++) {
    try {
      const r = await exec(conn, `INSERT INTO batches (stall_id, batch_date, label) VALUES (?, ${IST_TODAY}, ?)`, [stallId, batchLabel(k)]);
      return { batch_id: r.insertId, bill_count: 0 };
    } catch (err) {
      if (!isDuplicateKey(err)) throw err; // another payment opened this label a moment ago: take the next one
    }
  }
  throw new Error(`could not open a batch for stall ${stallId}`);
}

/**
 * Puts a just-paid bill into its stall's open batch (inside the payment transaction, right after the bill became new).
 * The batch closes for review when it is full. Returns the batch and whether this bill closed it.
 */
export async function assignToBatch(conn: PoolConnection, stallId: number, billId: number) {
  const stall = await one<{ batch_size: number }>(conn, 'SELECT batch_size FROM stalls WHERE stall_id = ?', [stallId]);
  const batch =
    (await one<{ batch_id: number; bill_count: number }>(
      conn,
      `SELECT batch_id, bill_count FROM batches
        WHERE stall_id = ? AND batch_date = ${IST_TODAY} AND status = 'open'
        ORDER BY batch_id DESC LIMIT 1 FOR UPDATE`,
      [stallId],
    )) ?? (await openBatch(conn, stallId));
  await exec(conn, 'UPDATE stall_orders SET batch_id = ? WHERE stall_order_id = ?', [batch.batch_id, billId]);
  const count = Number(batch.bill_count) + 1;
  const full = count >= Number(stall?.batch_size ?? 20);
  await exec(
    conn,
    `UPDATE batches SET bill_count = ?, status = IF(?, 'awaiting_acceptance', status), closed_at = IF(?, UTC_TIMESTAMP(), closed_at)
      WHERE batch_id = ?`,
    [count, full, full, batch.batch_id],
  );
  return { batchId: batch.batch_id, closed: full };
}

/** Closes part-filled batches older than their stall's batch_close_min (background sweeper; tests call it directly). */
export async function closeStaleBatches() {
  const stale = await rows<{ batch_id: number }>(
    pool,
    `SELECT b.batch_id FROM batches b JOIN stalls s ON s.stall_id = b.stall_id
      WHERE b.status = 'open' AND b.bill_count > 0 AND b.created_at <= UTC_TIMESTAMP() - INTERVAL s.batch_close_min MINUTE`,
  );
  const closed: number[] = [];
  for (const { batch_id } of stale) {
    const r = await exec(pool, "UPDATE batches SET status = 'awaiting_acceptance', closed_at = UTC_TIMESTAMP() WHERE batch_id = ? AND status = 'open'", [batch_id]);
    if (r.affectedRows) {
      closed.push(batch_id);
      await publishBatch(batch_id, 'batch.ready');
    }
  }
  return closed;
}

/**
 * New bills paid before batching existed (or moved here some other way) have no batch: they become one server-owned
 * "Earlier" batch, so nothing disappears and the same accept/decline endpoints work for them.
 */
async function adoptUnbatched(stallId: number) {
  const waiting = await one<{ n: number }>(pool, "SELECT COUNT(*) AS n FROM stall_orders WHERE stall_id = ? AND status = 'new' AND batch_id IS NULL", [stallId]);
  if (!Number(waiting?.n)) return;
  await withTxRetry(async (conn) => {
    const bills = await rows<{ stall_order_id: number }>(
      conn,
      "SELECT stall_order_id FROM stall_orders WHERE stall_id = ? AND status = 'new' AND batch_id IS NULL ORDER BY stall_order_id FOR UPDATE",
      [stallId],
    );
    if (!bills.length) return;
    const n = await one<{ n: number }>(conn, `SELECT COUNT(*) AS n FROM batches WHERE stall_id = ? AND batch_date = ${IST_TODAY} AND label LIKE '${EARLIER}%'`, [stallId]);
    const label = Number(n?.n) ? `${EARLIER}${Number(n?.n) + 1}` : EARLIER;
    const r = await exec(
      conn,
      `INSERT INTO batches (stall_id, batch_date, label, status, bill_count, closed_at) VALUES (?, ${IST_TODAY}, ?, 'awaiting_acceptance', ?, UTC_TIMESTAMP())`,
      [stallId, label, bills.length],
    );
    await exec(conn, 'UPDATE stall_orders SET batch_id = ? WHERE stall_order_id IN (?)', [r.insertId, bills.map((b) => b.stall_order_id)]);
  });
}

function workload(pendingInKitchen: number, billCount: number, batchSize: number) {
  // V1: how full the kitchen would be with this batch, against two batches' worth of orders.
  const score = Math.min(100, Math.round(((pendingInKitchen + billCount) / Math.max(1, batchSize * 2)) * 100));
  return { level: score < 40 ? 'light' : score < 80 ? 'normal' : 'heavy', score };
}

/** GET /vendor/batches: the batches waiting for the vendor's decision, with item totals, notes and the bills. */
export async function listVendorBatches(user: AuthUser) {
  const stallId = vendorStall(user);
  await adoptUnbatched(stallId);
  const stall = await one<{ batch_size: number; batch_close_min: number; next_batch_after: Date | null }>(
    pool,
    'SELECT batch_size, batch_close_min, next_batch_after FROM stalls WHERE stall_id = ?',
    [stallId],
  );
  const delayedUntil = stall?.next_batch_after && stall.next_batch_after.getTime() > Date.now() ? iso(stall.next_batch_after) : null;
  // Counts reflect the bills still waiting (a student may have cancelled one before the decision).
  const list = await rows<{ batch_id: number; label: string; status: string; created_at: Date; closed_at: Date | null; live: number }>(
    pool,
    `SELECT b.batch_id, b.label, b.status, b.created_at, b.closed_at,
            (SELECT COUNT(*) FROM stall_orders so WHERE so.batch_id = b.batch_id AND so.status = 'new') AS live
       FROM batches b WHERE b.stall_id = ? AND b.status IN (?)
      HAVING live > 0 ORDER BY b.batch_id`,
    [stallId, REVIEW],
  );
  const ids = list.map((b) => b.batch_id);
  const pending = await one<{ n: number }>(
    pool,
    `SELECT COUNT(*) AS n FROM stall_orders WHERE stall_id = ? AND status IN ('accepted','preparing','ready') AND bill_date = ${IST_TODAY}`,
    [stallId],
  );
  const pendingInKitchen = Number(pending?.n ?? 0);
  const items = ids.length
    ? await rows<{ batch_id: number; product_id: number; product_name: string; qty: number }>(
        pool,
        `SELECT so.batch_id, oi.product_id, oi.product_name, SUM(oi.quantity) AS qty
           FROM order_items oi JOIN stall_orders so ON so.stall_order_id = oi.stall_order_id
          WHERE so.batch_id IN (?) AND so.status = 'new' AND oi.item_status = 'active' AND oi.quantity > 0
          GROUP BY so.batch_id, oi.product_id, oi.product_name ORDER BY qty DESC, oi.product_name`,
        [ids],
      )
    : [];
  const notes = ids.length
    ? await rows<{ batch_id: number; stall_order_id: number; order_id: number; product_name: string; note: string }>(
        pool,
        `SELECT so.batch_id, so.stall_order_id, so.order_id, oi.product_name, oi.note
           FROM order_items oi JOIN stall_orders so ON so.stall_order_id = oi.stall_order_id
          WHERE so.batch_id IN (?) AND so.status = 'new' AND oi.note IS NOT NULL AND oi.note <> '' ORDER BY so.stall_order_id, oi.item_id`,
        [ids],
      )
    : [];
  const bills = ids.length ? await loadBills(pool, 'so.batch_id IN (?) AND so.status = ?', [ids, 'new'], 'so.stall_order_id') : [];
  const batchSize = Number(stall?.batch_size ?? 20);
  return {
    batches: list.map((b) => ({
      id: String(b.batch_id),
      label: b.label,
      status: b.status,
      billCount: Number(b.live),
      createdAt: iso(b.created_at),
      closedAt: iso(b.closed_at),
      delayedUntil,
      items: items.filter((i) => i.batch_id === b.batch_id).map((i) => ({ productId: String(i.product_id), name: i.product_name, quantity: Number(i.qty) })),
      notes: notes
        .filter((n) => n.batch_id === b.batch_id)
        .map((n) => ({ billId: String(n.stall_order_id), orderCode: orderCode(n.order_id), productName: n.product_name, note: n.note })),
      workload: workload(pendingInKitchen, Number(b.live), batchSize),
      bills: bills.filter((x) => x.batchId === String(b.batch_id)).map(({ userId: _u, ...x }) => x),
    })),
    pendingInKitchen,
    settings: { batchSize, batchCloseMin: Number(stall?.batch_close_min ?? 3), nextBatchAfter: delayedUntil },
  };
}

export type BatchReason = (typeof REJECT_REASONS)[number];

/**
 * Accept or decline every waiting bill of a batch in one transaction: all of them change or none do (a failure on any
 * bill rolls the whole batch back). Declining refunds each bill and its fee shares, and returns the stock.
 */
export async function decideBatch(user: AuthUser, batchId: number, input: { action: 'accept' | 'decline'; reason?: BatchReason; prepMinutes?: number }) {
  const stallId = vendorStall(user);
  const changed: number[] = [];
  const canteenId = await withTx(async (conn) => {
    const batch = await one(conn, 'SELECT * FROM batches WHERE batch_id = ? FOR UPDATE', [batchId]);
    if (!batch || batch.stall_id !== stallId) throw notFound('BATCH_NOT_FOUND', 'No such batch at your stall');
    if (!REVIEW.includes(batch.status)) throw conflict('BATCH_ALREADY_DECIDED', `This batch is already ${batch.status.replace('_', ' ')}`, { status: batch.status });
    const stall = await one<{ next_batch_after: Date | null; canteen_id: number }>(conn, 'SELECT next_batch_after, canteen_id FROM stalls WHERE stall_id = ?', [stallId]);
    if (stall?.next_batch_after && stall.next_batch_after.getTime() > Date.now()) {
      throw conflict('BATCH_DELAYED', 'Batches are delayed. Wait until the delay ends.', { delayedUntil: iso(stall.next_batch_after) });
    }
    // Same lock order as issueBills (by stall, then bill id); bills cancelled meanwhile are no longer 'new' and are skipped.
    const ids = await rows<{ stall_order_id: number }>(
      conn,
      "SELECT stall_order_id FROM stall_orders WHERE batch_id = ? AND status = 'new' ORDER BY stall_order_id FOR UPDATE",
      [batchId],
    );
    for (const { stall_order_id } of ids) {
      const bill = await lockBill(conn, stall_order_id);
      await applyBillStatus(
        conn,
        user,
        bill,
        input.action === 'accept' ? { status: 'accepted', prepMinutes: input.prepMinutes } : { status: 'rejected', reason: input.reason ?? 'STALL_REJECTED' },
      );
      changed.push(stall_order_id);
    }
    const status = !ids.length ? 'expired' : input.action === 'accept' ? 'accepted' : 'declined';
    await exec(conn, 'UPDATE batches SET status = ?, decided_at = UTC_TIMESTAMP(), decided_by = ?, closed_at = COALESCE(closed_at, UTC_TIMESTAMP()) WHERE batch_id = ?', [
      status,
      user.id,
      batchId,
    ]);
    await audit(conn, actorOf(user), `batch_${input.action}`, 'batches', batchId, { status: batch.status }, { status, bills: changed.length, reason: input.reason });
    return stall?.canteen_id ?? 0;
  });
  if (input.action === 'decline') await bustMenuCache([canteenId]);
  await publishBills(changed, 'bill.updated'); // students see Accepted, or Declined with their refund
  await publishBatch(batchId, 'batch.updated');
  return listVendorBatches(user);
}

/** "Delay next batch" 5/10/15 minutes: batches can't be accepted until then (enforced in decideBatch). */
export async function delayNextBatch(user: AuthUser, minutes: 5 | 10 | 15) {
  const stallId = vendorStall(user);
  await withTx(async (conn) => {
    await exec(conn, 'UPDATE stalls SET next_batch_after = UTC_TIMESTAMP() + INTERVAL ? MINUTE WHERE stall_id = ?', [minutes, stallId]);
    await audit(conn, actorOf(user), 'batch_delay', 'stalls', stallId, undefined, { minutes });
  });
  await publishStallBatches(stallId);
  return listVendorBatches(user);
}

/** PATCH /vendor/stall/settings: batch size and close interval, shared by every phone at the stall. */
export async function updateStallSettings(user: AuthUser, input: { batchSize?: number; batchCloseMin?: number }) {
  const stallId = vendorStall(user);
  await withTx(async (conn) => {
    const before = await one<{ batch_size: number; batch_close_min: number }>(conn, 'SELECT batch_size, batch_close_min FROM stalls WHERE stall_id = ? FOR UPDATE', [stallId]);
    await exec(conn, 'UPDATE stalls SET batch_size = COALESCE(?, batch_size), batch_close_min = COALESCE(?, batch_close_min) WHERE stall_id = ?', [
      input.batchSize ?? null,
      input.batchCloseMin ?? null,
      stallId,
    ]);
    // A smaller size can make today's open batch full already: close it for review now.
    if (input.batchSize) {
      await exec(
        conn,
        "UPDATE batches SET status = 'awaiting_acceptance', closed_at = UTC_TIMESTAMP() WHERE stall_id = ? AND status = 'open' AND bill_count >= ?",
        [stallId, input.batchSize],
      );
    }
    await audit(conn, actorOf(user), 'stall_settings', 'stalls', stallId, { batchSize: before?.batch_size, batchCloseMin: before?.batch_close_min }, input);
  });
  await publishStallBatches(stallId);
  return listVendorBatches(user);
}

/** Tells the stall's phones to refetch their batches (settings or delay changed). */
async function publishStallBatches(stallId: number) {
  const latest = await one<{ batch_id: number }>(pool, 'SELECT batch_id FROM batches WHERE stall_id = ? ORDER BY batch_id DESC LIMIT 1', [stallId]);
  if (latest) await publishBatch(latest.batch_id, 'batch.updated').catch((err) => logger.error({ err }, 'publish batch failed'));
}
