import { exec, one, pool, rows, withTx } from '../db/pool.js';
import { badRequest, conflict, forbidden } from '../errors.js';
import type { AuthUser } from '../middleware/auth.js';
import { publishBills } from '../realtime.js';
import { settlementFigures } from '../routes/admin/money.js';
import { iso, orderCode, toPaise, toRupees } from '../util.js';
import { audit } from './audit.js';
import { getSettings } from './settings.js';

/**
 * The vendor's end-of-day statement (Backend Change Guide section 7) and day close (7.1). Sales count collected bills
 * only. Commission and the expected payout come from the same settlementFigures() the admin panel uses, so the vendor
 * statement and the admin settlement always agree.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;
const n = (v: unknown) => Number(v ?? 0);
const r2 = (paise: number) => toRupees(Math.round(paise));
const PENDING = ['new', 'accepted', 'preparing'];
const istToday = () => new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);

function vendorStall(user: AuthUser) {
  if (user.role !== 'vendor' || !user.stallId) throw forbidden('NOT_A_VENDOR', 'This account is not linked to a stall');
  return user.stallId;
}

/** Builds the statement from live data (what is stored at close is exactly this). */
async function buildStatement(stallId: number, date: string) {
  const s = await getSettings();
  const counts = await one(
    pool,
    `SELECT COUNT(*) AS placed, SUM(accepted_at IS NOT NULL) AS accepted, SUM(status = 'collected') AS collected,
            SUM(status = 'cancelled') AS cancelled, SUM(status = 'rejected') AS declined, SUM(status = 'refunded') AS refunded,
            SUM(status = 'expired') AS expired, SUM(status IN ('new','accepted','preparing','ready')) AS pending
       FROM stall_orders WHERE stall_id = ? AND bill_date = ? AND bill_no IS NOT NULL`,
    [stallId, date],
  );
  // Sales: collected bills only (the client's golden rule: food in the student's hand).
  const sales = await one(
    pool,
    `SELECT COALESCE(SUM(subtotal), 0) AS food, COALESCE(SUM(tax), 0) AS gst, COALESCE(SUM(total), 0) AS total,
            COALESCE(SUM(platform_fee), 0) AS platform_fee, COALESCE(SUM(convenience_fee), 0) AS convenience_fee
       FROM stall_orders WHERE stall_id = ? AND bill_date = ? AND status = 'collected'`,
    [stallId, date],
  );
  // Payments: each bill's own share of its order's payment (a multi-stall order is never counted in full here).
  const payments = await rows(
    pool,
    `SELECT COALESCE(p.payment_status, 'none') AS pay_status, SUM(so.total + so.platform_fee + so.convenience_fee) AS amount
       FROM stall_orders so
       LEFT JOIN (SELECT order_id, MIN(payment_status) AS payment_status FROM payments WHERE payment_status = 'success' GROUP BY order_id) p
              ON p.order_id = so.order_id
      WHERE so.stall_id = ? AND so.bill_date = ? AND so.bill_no IS NOT NULL GROUP BY pay_status`,
    [stallId, date],
  );
  const refunds = await rows(
    pool,
    `SELECT r.amount, r.reason_code, r.status, so.bill_no, so.order_id FROM refunds r JOIN stall_orders so ON so.stall_order_id = r.stall_order_id
      WHERE so.stall_id = ? AND so.bill_date = ? ORDER BY r.refund_id`,
    [stallId, date],
  );
  // Settlement: the prepared payout if there is one; otherwise what it would be today (same formula as the admin panel).
  const settled = await one(pool, 'SELECT * FROM settlements WHERE stall_id = ? AND period_date = ?', [stallId, date]);
  let fees: Row;
  let settlement: Row;
  if (settled) {
    fees = { platformFee: n(sales?.platform_fee), convenienceFee: n(sales?.convenience_fee), commission: n(settled.commission), commissionGst: n(settled.commission_gst) };
    const net = n(settled.net_payout);
    settlement = {
      expected: net,
      netPayout: net,
      pendingAmount: settled.status === 'paid' ? 0 : net,
      status: settled.status,
      dueDate: new Date(settled.due_date).toISOString().slice(0, 10),
      bankRef: settled.bank_ref,
    };
  } else {
    const f = await settlementFigures(pool, stallId, date, s.vendorCommissionPct, s.commissionGstPct);
    fees = { platformFee: n(sales?.platform_fee), convenienceFee: n(sales?.convenience_fee), commission: f.commission, commissionGst: f.commissionGst };
    settlement = { expected: f.net, netPayout: f.net, pendingAmount: f.net, status: 'not_prepared', dueDate: null, bankRef: null };
  }
  // Exceptions: things a person should look at.
  const ex: Row[] = [];
  const notCollected = await rows(
    pool,
    `SELECT stall_order_id, order_id, bill_no, status, cancel_reason, COALESCE(expired_at, ready_at) AS at FROM stall_orders
      WHERE stall_id = ? AND bill_date = ? AND (status = 'ready' OR (status = 'expired' AND cancel_reason = 'NOT_COLLECTED'))`,
    [stallId, date],
  );
  for (const b of notCollected) {
    ex.push({
      type: b.status === 'ready' ? 'ready_not_collected' : 'not_collected',
      billId: String(b.stall_order_id),
      orderCode: orderCode(b.order_id),
      message: b.status === 'ready' ? `Bill ${b.bill_no} is ready but not collected` : `Bill ${b.bill_no} was not collected (no automatic refund)`,
      createdAt: iso(b.at),
    });
  }
  const logged = await rows(
    pool,
    `SELECT a.action, a.record_id, a.new_value, a.created_at, so.order_id, so.bill_no FROM audit_log a
       JOIN stall_orders so ON so.stall_order_id = a.record_id
      WHERE a.table_name = 'stall_orders' AND so.stall_id = ? AND so.bill_date = ?
        AND a.action IN ('handover_offline','manual_correction','handover_wrong_code') ORDER BY a.audit_id`,
    [stallId, date],
  );
  const wrongCodes = new Map<number, Row>();
  for (const a of logged) {
    if (a.action === 'handover_wrong_code') {
      wrongCodes.set(a.record_id, a);
      continue;
    }
    const v = typeof a.new_value === 'string' ? JSON.parse(a.new_value) : a.new_value;
    ex.push({
      type: a.action,
      billId: String(a.record_id),
      orderCode: orderCode(a.order_id),
      message: a.action === 'handover_offline' ? `Bill ${a.bill_no}: reconciled offline collection` : `Bill ${a.bill_no}: manual correction (${v?.reason ?? 'no reason'})`,
      createdAt: iso(a.created_at),
    });
  }
  for (const a of wrongCodes.values()) {
    ex.push({ type: 'wrong_code', billId: String(a.record_id), orderCode: orderCode(a.order_id), message: `Bill ${a.bill_no}: wrong pickup code entered`, createdAt: iso(a.created_at) });
  }
  return {
    date,
    orders: {
      placed: n(counts?.placed),
      accepted: n(counts?.accepted),
      collected: n(counts?.collected),
      cancelled: n(counts?.cancelled),
      declined: n(counts?.declined),
      refunded: n(counts?.refunded),
      expired: n(counts?.expired),
      pending: n(counts?.pending),
    },
    sales: { food: n(sales?.food), discounts: 0, adjustments: 0, gst: n(sales?.gst), total: r2(toPaise(n(sales?.food)) + toPaise(n(sales?.gst))) },
    payments: payments.map((p) => ({ method: 'upi', status: p.pay_status === 'none' ? 'unpaid' : p.pay_status, amount: n(p.amount) })),
    refunds: refunds.map((r) => ({
      billNo: r.bill_no,
      orderCode: orderCode(r.order_id),
      amount: n(r.amount),
      reason: r.reason_code,
      status: r.status === 'completed' ? 'processed' : r.status,
    })),
    fees,
    settlement,
    exceptions: ex.sort((a, b) => Date.parse(a.createdAt ?? '') - Date.parse(b.createdAt ?? '')),
  };
}

/** GET /vendor/reports/closing?date=: the stored snapshot once the day is closed, otherwise the live statement. */
export async function getClosingStatement(user: AuthUser, date: string) {
  const stallId = vendorStall(user);
  if (date > istToday()) throw badRequest('INVALID_DATE', 'That day has not started yet.');
  const closed = await one(
    pool,
    'SELECT d.*, u.name FROM day_closings d LEFT JOIN users u ON u.user_id = d.closed_by WHERE d.stall_id = ? AND d.close_date = ?',
    [stallId, date],
  );
  if (closed) {
    const snap = typeof closed.snapshot === 'string' ? JSON.parse(closed.snapshot) : closed.snapshot;
    return { ...snap, date, closed: { closedAt: iso(closed.closed_at), closedBy: String(closed.closed_by), closedByName: closed.name ?? null } };
  }
  return { ...(await buildStatement(stallId, date)), closed: null };
}

/**
 * POST /vendor/day/close. Bills still new/accepted/preparing need confirmPending (BILLS_PENDING otherwise). No-show rule
 * (chosen by the backend team, as the client guide suggests): ready bills nobody collected become expired with
 * cancel_reason NOT_COLLECTED and no automatic refund; they appear under exceptions and an admin can refund.
 */
export async function closeDay(user: AuthUser, date: string, confirmPending: boolean) {
  const stallId = vendorStall(user);
  if (date > istToday()) throw badRequest('INVALID_DATE', 'You can only close today or an earlier day.');
  const changed = await withTx(async (conn) => {
    await one(conn, 'SELECT stall_id FROM stalls WHERE stall_id = ? FOR UPDATE', [stallId]); // one close at a time
    if (await one(conn, 'SELECT 1 FROM day_closings WHERE stall_id = ? AND close_date = ?', [stallId, date])) {
      throw conflict('DAY_ALREADY_CLOSED', 'This day is already closed. An admin can reopen it.');
    }
    const pending = await one<{ n: number }>(
      conn,
      'SELECT COUNT(*) AS n FROM stall_orders WHERE stall_id = ? AND bill_date = ? AND status IN (?)',
      [stallId, date, PENDING],
    );
    if (n(pending?.n) > 0 && !confirmPending) {
      throw conflict('BILLS_PENDING', `${n(pending?.n)} orders are still open. Close anyway?`, { pending: n(pending?.n) });
    }
    const ready = await rows<{ stall_order_id: number }>(
      conn,
      "SELECT stall_order_id FROM stall_orders WHERE stall_id = ? AND bill_date = ? AND status = 'ready' ORDER BY stall_order_id FOR UPDATE",
      [stallId, date],
    );
    for (const { stall_order_id } of ready) {
      await exec(
        conn,
        "UPDATE stall_orders SET status = 'expired', expired_at = UTC_TIMESTAMP(), cancel_reason = 'NOT_COLLECTED' WHERE stall_order_id = ? AND status = 'ready'",
        [stall_order_id],
      );
      await audit(conn, { id: user.id, role: user.role }, 'bill_not_collected', 'stall_orders', stall_order_id, { status: 'ready' }, { status: 'expired', reason: 'NOT_COLLECTED' });
    }
    return ready.map((r) => r.stall_order_id);
  });
  // The snapshot is taken after the no-show rule ran, so it shows those bills under exceptions.
  const snapshot = await buildStatement(stallId, date);
  try {
    await withTx(async (conn) => {
      await exec(conn, 'INSERT INTO day_closings (stall_id, close_date, closed_by, snapshot) VALUES (?, ?, ?, ?)', [stallId, date, user.id, JSON.stringify(snapshot)]);
      await audit(conn, { id: user.id, role: user.role }, 'day_close', 'stalls', stallId, undefined, { date, notCollected: changed.length });
    });
  } catch (err) {
    if ((err as { code?: string }).code === 'ER_DUP_ENTRY') throw conflict('DAY_ALREADY_CLOSED', 'This day is already closed. An admin can reopen it.');
    throw err;
  }
  if (changed.length) await publishBills(changed, 'bill.updated');
  return getClosingStatement(user, date);
}
