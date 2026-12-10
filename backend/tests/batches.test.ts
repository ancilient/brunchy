import mysql from 'mysql2/promise';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { config } from '../src/config.js';
import { exec, one, pool, rows } from '../src/db/pool.js';
import { closeStaleBatches } from '../src/services/batches.js';
import { api, closeAll, createStudent, key, placePaidOrder, resetDb, setStock, startServer, studentToken, tokenFor, VENDOR_BURGER, VENDOR_JUICE } from './helpers.js';

/**
 * Vendor batch, kitchen & billing V1 (Brunchy Vendor Backend Handoff, integration checks 1-6).
 * Seed: Burger Hub = stall 1 (vendor user 2), Juice Corner = stall 2 (vendor user 3); products 102 Veg Burger, 104 Fries.
 */
let server: Awaited<ReturnType<typeof startServer>>;
let client: ReturnType<typeof api>;
const burger = () => tokenFor(VENDOR_BURGER);
const juice = () => tokenFor(VENDOR_JUICE);
const today = () => new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);

const board = async (token = burger()) => (await client.get('/vendor/batches', token)).body;
const order = (productId = '102', qty = 1) => placePaidOrder(client, studentToken(), [{ productId, qty }]);

/** Clears Burger Hub's waiting batches so each test starts from an empty board. */
async function clearBoard() {
  await exec(pool, 'UPDATE stalls SET next_batch_after = NULL, batch_size = 20, batch_close_min = 3 WHERE stall_id IN (1, 2)');
  for (const b of (await board()).batches) await client.post(`/vendor/batches/${b.id}/accept`, {}, burger());
  await exec(pool, "UPDATE batches SET status = 'accepted' WHERE status IN ('open','awaiting_acceptance')");
}

beforeAll(async () => {
  await resetDb();
  for (const p of [102, 104, 201, 202]) await setStock(p, 1000);
  server = await startServer();
  client = api(server.url);
});
beforeEach(clearBoard);
afterAll(async () => {
  await server.close();
  await closeAll();
});

describe('server-owned batches (check 1)', () => {
  it('every phone sees the same settings; the batch fills to batch_size, then the next order starts batch B', async () => {
    const s = await client.patch('/vendor/stall/settings', { batchSize: 2, batchCloseMin: 5 }, burger());
    expect(s.status).toBe(200);
    expect(s.body.settings).toMatchObject({ batchSize: 2, batchCloseMin: 5 });
    const stall = await client.get('/vendor/stall', burger());
    expect(stall.body.stall).toMatchObject({ batchSize: 2, batchCloseMin: 5, capabilities: { offlineHandover: true } });

    await order();
    let b = await board();
    expect(b.batches).toHaveLength(1);
    expect(b.batches[0]).toMatchObject({ status: 'open', billCount: 1 });
    await order('104', 2);
    await order('102', 3);
    b = await board();
    expect(b.batches.map((x: { status: string; billCount: number }) => [x.status, x.billCount])).toEqual([
      ['awaiting_acceptance', 2],
      ['open', 1],
    ]);
    const [first, second] = b.batches;
    expect(first.label).not.toBe(second.label);
    // Item totals of the batch about to be accepted, plus the full bills.
    expect(first.items).toEqual(expect.arrayContaining([expect.objectContaining({ productId: '102', name: 'Veg Burger', quantity: 1 })]));
    expect(first.bills).toHaveLength(2);
    expect(first.bills[0].batchId).toBe(first.id);
    expect(b.settings).toEqual({ batchSize: 2, batchCloseMin: 5, nextBatchAfter: null });
  });

  it('a half-filled batch closes after batch_close_min (sweeper)', async () => {
    await order();
    const [b] = (await board()).batches;
    expect(b.status).toBe('open');
    expect(await closeStaleBatches()).toEqual([]);
    await exec(pool, 'UPDATE batches SET created_at = UTC_TIMESTAMP() - INTERVAL 4 MINUTE WHERE batch_id = ?', [b.id]);
    expect(await closeStaleBatches()).toEqual([Number(b.id)]);
    expect((await board()).batches[0].status).toBe('awaiting_acceptance');
  });

  it('settings are validated and need acceptOrders', async () => {
    expect((await client.patch('/vendor/stall/settings', { batchSize: 0 }, burger())).status).toBe(400);
    expect((await client.patch('/vendor/stall/settings', { batchSize: 101 }, burger())).status).toBe(400);
    expect((await client.patch('/vendor/stall/settings', { batchCloseMin: 31 }, burger())).status).toBe(400);
    expect((await client.patch('/vendor/stall/settings', {}, burger())).status).toBe(400);
    await exec(pool, `UPDATE users SET permissions = JSON_OBJECT('acceptOrders', false) WHERE user_id = 2`);
    expect((await client.patch('/vendor/stall/settings', { batchSize: 5 }, burger())).status).toBe(403);
    await exec(pool, 'UPDATE users SET permissions = NULL WHERE user_id = 2');
  });

  it('bills paid before batching show as one actionable "Earlier" batch', async () => {
    const o = await order();
    await exec(pool, 'UPDATE stall_orders SET batch_id = NULL WHERE stall_order_id = ?', [o.bills[0].id]);
    const b = await board();
    const earlier = b.batches.find((x: { label: string }) => x.label === 'Earlier');
    expect(earlier).toMatchObject({ status: 'awaiting_acceptance', billCount: 1 });
    expect((await client.post(`/vendor/batches/${earlier.id}/accept`, {}, burger())).status).toBe(200);
    expect((await one(pool, 'SELECT status FROM stall_orders WHERE stall_order_id = ?', [o.bills[0].id]))!.status).toBe('accepted');
  });
});

describe('accept or decline the whole batch (checks 2 and 6)', () => {
  it('accept changes every bill at once, audits each, and a second decision fails visibly', async () => {
    const a = await order();
    const c = await order('104');
    const [b] = (await board()).batches;
    const r = await client.post(`/vendor/batches/${b.id}/accept`, {}, burger());
    expect(r.status).toBe(200);
    expect(r.body.batches).toEqual([]);
    expect(r.body.pendingInKitchen).toBeGreaterThanOrEqual(2);
    for (const o of [a, c]) expect((await one(pool, 'SELECT status FROM stall_orders WHERE stall_order_id = ?', [o.bills[0].id]))!.status).toBe('accepted');
    const audits = await rows(pool, "SELECT action FROM audit_log WHERE (table_name = 'batches' AND record_id = ?) OR (table_name = 'stall_orders' AND record_id IN (?))", [
      b.id,
      [a.bills[0].id, c.bills[0].id],
    ]);
    expect(audits.filter((x) => x.action === 'bill_accepted')).toHaveLength(2);
    expect(audits.map((x) => x.action)).toContain('batch_accept');
    const again = await client.post(`/vendor/batches/${b.id}/accept`, {}, burger());
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe('BATCH_ALREADY_DECIDED');
  });

  it('another stall cannot decide my batch', async () => {
    await order();
    const [b] = (await board()).batches;
    const r = await client.post(`/vendor/batches/${b.id}/accept`, {}, juice());
    expect(r.status).toBe(404);
    expect(r.body.error.code).toBe('BATCH_NOT_FOUND');
  });

  it('decline rejects every bill, refunds bill plus fee shares and returns the stock', async () => {
    const before = Number((await one(pool, 'SELECT stock_quantity FROM products WHERE product_id = 104'))!.stock_quantity);
    const o = await order('104', 2);
    const [b] = (await board()).batches;
    expect((await client.post(`/vendor/batches/${b.id}/decline`, {}, burger())).status).toBe(400); // reason required
    const r = await client.post(`/vendor/batches/${b.id}/decline`, { reason: 'KITCHEN_ISSUE' }, burger());
    expect(r.status).toBe(200);
    const bill = await one(pool, 'SELECT status, cancel_reason FROM stall_orders WHERE stall_order_id = ?', [o.bills[0].id]);
    expect(bill).toMatchObject({ status: 'rejected', cancel_reason: 'KITCHEN_ISSUE' });
    const refund = await one(pool, 'SELECT amount, reason_code FROM refunds WHERE stall_order_id = ?', [o.bills[0].id]);
    expect(refund).toMatchObject({ amount: o.total, reason_code: 'KITCHEN_ISSUE' });
    expect(Number((await one(pool, 'SELECT stock_quantity FROM products WHERE product_id = 104'))!.stock_quantity)).toBe(before);
    expect((await one(pool, 'SELECT status FROM batches WHERE batch_id = ?', [b.id]))!.status).toBe('declined');
  });

  it('a forced failure on one bill rolls the whole batch back', async () => {
    const a = await order();
    const c = await order('104');
    const [b] = (await board()).batches;
    // Make the second bill fail inside the transaction: a trigger (created as root; the app user may not) refuses its update.
    const root = await mysql.createConnection({ host: config.DB_HOST, port: config.DB_PORT, user: 'root', password: 'brunchy_root', database: config.DB_NAME });
    await root.query(`CREATE TRIGGER t_fail BEFORE UPDATE ON stall_orders FOR EACH ROW
                      BEGIN IF NEW.stall_order_id = ${Number(c.bills[0].id)} AND NEW.status = 'accepted' THEN
                        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'forced failure'; END IF; END`);
    try {
      const r = await client.post(`/vendor/batches/${b.id}/accept`, {}, burger());
      expect(r.status).toBe(500);
    } finally {
      await root.query('DROP TRIGGER t_fail');
      await root.end();
    }
    for (const o of [a, c]) expect((await one(pool, 'SELECT status FROM stall_orders WHERE stall_order_id = ?', [o.bills[0].id]))!.status).toBe('new');
    expect((await one(pool, 'SELECT status FROM batches WHERE batch_id = ?', [b.id]))!.status).toBe('open');
  });

  it('a bill the student cancelled before the decision is skipped; the rest are decided', async () => {
    const a = await order();
    const c = await order('104');
    await client.post(`/bills/${c.bills[0].id}/cancel`, {}, studentToken());
    const [b] = (await board()).batches;
    expect(b.billCount).toBe(1);
    expect((await client.post(`/vendor/batches/${b.id}/accept`, {}, burger())).status).toBe(200);
    expect((await one(pool, 'SELECT status FROM stall_orders WHERE stall_order_id = ?', [a.bills[0].id]))!.status).toBe('accepted');
    expect((await one(pool, 'SELECT status FROM stall_orders WHERE stall_order_id = ?', [c.bills[0].id]))!.status).toBe('cancelled');
  });

  it('"delay next batch" is enforced on the server', async () => {
    await order();
    const d = await client.post('/vendor/batches/delay', { minutes: 10 }, burger());
    expect(d.status).toBe(200);
    expect(d.body.settings.nextBatchAfter).not.toBeNull();
    expect(d.body.batches[0].delayedUntil).not.toBeNull();
    expect((await client.post('/vendor/batches/delay', { minutes: 7 }, burger())).status).toBe(400);
    const r = await client.post(`/vendor/batches/${d.body.batches[0].id}/accept`, {}, burger());
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe('BATCH_DELAYED');
  });

  it('the old one-bill status change still works (old vendor app keeps working)', async () => {
    const o = await order();
    const r = await client.patch(`/vendor/bills/${o.bills[0].id}/status`, { status: 'accepted' }, burger());
    expect(r.status).toBe(200);
    expect((await board()).batches).toEqual([]);
  });
});

describe('kitchen notes (check 3)', () => {
  it('a note travels from checkout to the bill, the batch review and the student', async () => {
    const student = await createStudent();
    const co = await client.post(
      '/checkout',
      { canteenId: '1', items: [{ productId: '102', qty: 1, note: '  Less spicy  ' }, { productId: '104', qty: 1 }], idempotencyKey: key() },
      studentToken(student),
    );
    expect(co.status).toBe(201);
    await client.post(`/payments/mock/${co.body.order.id}/pay`, {}, studentToken(student));
    const o = (await client.get(`/orders/${co.body.order.id}`, studentToken(student))).body.order;
    const items = o.bills[0].items;
    expect(items.find((i: { productId: string }) => i.productId === '102').note).toBe('Less spicy');
    expect(items.find((i: { productId: string }) => i.productId === '104').note).toBeNull();
    const [b] = (await board()).batches;
    expect(b.notes).toEqual([expect.objectContaining({ billId: o.bills[0].id, productName: 'Veg Burger', note: 'Less spicy', orderCode: o.orderCode })]);
  });

  it('two lines of the same product keep both notes; a note over 200 characters is refused', async () => {
    const student = await createStudent();
    const co = await client.post(
      '/checkout',
      { canteenId: '1', items: [{ productId: '102', qty: 1, note: 'No onion' }, { productId: '102', qty: 1, note: 'Extra cheese' }], idempotencyKey: key() },
      studentToken(student),
    );
    expect(co.status).toBe(201);
    const item = await one(pool, 'SELECT note, quantity FROM order_items oi JOIN stall_orders so USING (stall_order_id) WHERE so.order_id = ?', [co.body.order.id]);
    expect(item).toMatchObject({ note: 'No onion; Extra cheese', quantity: 2 });
    const long = await client.post('/checkout', { canteenId: '1', items: [{ productId: '102', qty: 1, note: 'x'.repeat(201) }], idempotencyKey: key() }, studentToken(student));
    expect(long.status).toBe(400);
  });
});

describe('offline handover, history and manual correction (checks 4 and 5)', () => {
  async function readyBill() {
    const o = await order();
    const bill = o.bills[0];
    await client.patch(`/vendor/bills/${bill.id}/status`, { status: 'ready' }, burger());
    return bill;
  }

  it('a handover recorded offline is reconciled once, with the original device time', async () => {
    const bill = await readyBill();
    const offlineAt = new Date(Date.now() - 20 * 60_000).toISOString();
    const r = await client.post(`/vendor/bills/${bill.id}/handover`, { code: bill.pickupCode, offlineAt }, burger());
    expect(r.status).toBe(200);
    // DATETIME keeps whole seconds.
    expect(r.body.bill).toMatchObject({ status: 'collected', collectedOfflineAt: offlineAt.replace(/\.\d{3}Z$/, '.000Z') });
    expect((await one(pool, "SELECT COUNT(*) AS n FROM audit_log WHERE table_name = 'stall_orders' AND record_id = ? AND action = 'handover_offline'", [bill.id]))!.n).toBe(1);
    // Replaying the same queued handover: ALREADY_COLLECTED (the app clears its queue entry), never a second collection.
    const again = await client.post(`/vendor/bills/${bill.id}/handover`, { code: bill.pickupCode, offlineAt }, burger());
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe('ALREADY_COLLECTED');
  });

  it('offline times in the future or older than 24 hours are refused; the wrong stall never replays', async () => {
    const bill = await readyBill();
    const future = new Date(Date.now() + 60 * 60_000).toISOString();
    const old = new Date(Date.now() - 25 * 60 * 60_000).toISOString();
    expect((await client.post(`/vendor/bills/${bill.id}/handover`, { code: bill.pickupCode, offlineAt: future }, burger())).body.error.code).toBe('OFFLINE_TIME_INVALID');
    expect((await client.post(`/vendor/bills/${bill.id}/handover`, { code: bill.pickupCode, offlineAt: old }, burger())).body.error.code).toBe('OFFLINE_TIME_INVALID');
    expect((await client.post(`/vendor/bills/${bill.id}/handover`, { code: bill.pickupCode, offlineAt: new Date().toISOString() }, juice())).status).toBe(403);
  });

  it('history lists who did what; manual collect needs correctOrders and records the reason', async () => {
    const o = await order();
    const bill = o.bills[0];
    await client.patch(`/vendor/bills/${bill.id}/status`, { status: 'accepted' }, burger());
    const h = await client.get(`/vendor/bills/${bill.id}/history`, burger());
    expect(h.body.permissions).toEqual({ correctOrders: false });
    expect(h.body.history.map((x: { action: string }) => x.action)).toContain('bill_accepted');
    expect(h.body.history[0]).toMatchObject({ role: 'vendor', name: 'Burger Hub Staff', actorUserId: '2' });
    expect((await client.get(`/vendor/bills/${bill.id}/history`, juice())).status).toBe(403);

    const body = { code: bill.pickupCode, reason: 'Device failure at counter' };
    expect((await client.post(`/vendor/bills/${bill.id}/manual-collect`, body, burger())).status).toBe(403);
    await exec(pool, "UPDATE users SET permissions = JSON_OBJECT('correctOrders', true) WHERE user_id = 2");
    try {
      expect((await client.get(`/vendor/bills/${bill.id}/history`, burger())).body.permissions).toEqual({ correctOrders: true });
      expect((await client.post(`/vendor/bills/${bill.id}/manual-collect`, { ...body, code: '000' }, burger())).status).toBe(400);
      const r = await client.post(`/vendor/bills/${bill.id}/manual-collect`, body, burger());
      expect(r.status).toBe(200);
      expect(r.body.bill.status).toBe('collected');
      const log = await one(pool, "SELECT old_value, new_value FROM audit_log WHERE record_id = ? AND action = 'manual_correction'", [bill.id]);
      expect(log!.old_value).toEqual({ status: 'accepted' });
      expect(log!.new_value).toMatchObject({ status: 'collected', reason: 'Device failure at counter' });
      // Inactive bills are never corrected.
      const x = await order('104');
      await client.post(`/bills/${x.bills[0].id}/cancel`, {}, studentToken());
      const bad = await client.post(`/vendor/bills/${x.bills[0].id}/manual-collect`, { code: x.bills[0].pickupCode, reason: 'test' }, burger());
      expect(bad.body.error.code).toBe('BILL_NOT_ACTIVE');
    } finally {
      await exec(pool, 'UPDATE users SET permissions = NULL WHERE user_id = 2');
    }
  });
});

describe('closing statement and day close (check 6)', () => {
  it('sales are collected only; BILLS_PENDING needs confirmation; uncollected ready bills become NOT_COLLECTED; the snapshot stays stable', async () => {
    // Use Juice Corner for a clean day: one collected, one ready (no-show), one still new.
    const juiceOrder = (p: string) => placePaidOrder(client, studentToken(), [{ productId: p, qty: 1 }]);
    const collected = (await juiceOrder('201')).bills[0];
    const noShow = (await juiceOrder('202')).bills[0];
    const pending = (await juiceOrder('201')).bills[0];
    for (const b of [collected, noShow]) await client.patch(`/vendor/bills/${b.id}/status`, { status: 'ready' }, juice());
    await client.post(`/vendor/bills/${collected.id}/handover`, { code: collected.pickupCode }, juice());

    const live = await client.get(`/vendor/reports/closing?date=${today()}`, juice());
    expect(live.status).toBe(200);
    expect(live.body.closed).toBeNull();
    expect(live.body.orders).toMatchObject({ placed: 3, collected: 1, pending: 2 });
    expect(live.body.sales).toMatchObject({ food: collected.total, total: collected.total });
    expect(live.body.settlement).toMatchObject({ expected: collected.total, status: 'not_prepared' });
    expect(live.body.exceptions.map((e: { type: string }) => e.type)).toContain('ready_not_collected');

    const first = await client.post('/vendor/day/close', { date: today() }, juice());
    expect(first.status).toBe(409);
    expect(first.body.error.code).toBe('BILLS_PENDING');
    const closed = await client.post('/vendor/day/close', { date: today(), confirmPending: true }, juice());
    expect(closed.status, JSON.stringify(closed.body)).toBe(200);
    expect(closed.body.closed).toMatchObject({ closedBy: '3' });
    expect(closed.body.exceptions.map((e: { type: string }) => e.type)).toContain('not_collected');
    expect(await one(pool, 'SELECT status, cancel_reason FROM stall_orders WHERE stall_order_id = ?', [noShow.id])).toEqual({ status: 'expired', cancel_reason: 'NOT_COLLECTED' });
    expect(await one(pool, 'SELECT COUNT(*) AS n FROM refunds WHERE stall_order_id = ?', [noShow.id])).toEqual({ n: 0 }); // no automatic refund
    expect((await one(pool, 'SELECT status FROM stall_orders WHERE stall_order_id = ?', [pending.id]))!.status).toBe('new');

    // Stable after close: later activity does not change the stored statement.
    await client.patch(`/vendor/bills/${pending.id}/status`, { status: 'ready' }, juice());
    await client.post(`/vendor/bills/${pending.id}/handover`, { code: pending.pickupCode }, juice());
    const after = await client.get(`/vendor/reports/closing?date=${today()}`, juice());
    expect(after.body.sales.food).toBe(collected.total);
    expect((await client.post('/vendor/day/close', { date: today(), confirmPending: true }, juice())).body.error.code).toBe('DAY_ALREADY_CLOSED');

    // An admin can reopen the day.
    const admin = (await client.post('/auth/dev-login', { app: 'admin', role: 'admin' })).body.accessToken;
    expect((await client.post('/admin/stalls/2/reopen-day', { date: today(), reason: 'Late collection' }, admin)).status).toBe(200);
    expect((await client.get(`/vendor/reports/closing?date=${today()}`, juice())).body.closed).toBeNull();
  });

  it('the closing statement needs viewEarnings and refuses future days', async () => {
    expect((await client.get('/vendor/reports/closing?date=2999-01-01', burger())).body.error.code).toBe('INVALID_DATE');
    await exec(pool, "UPDATE users SET permissions = JSON_OBJECT('viewEarnings', false) WHERE user_id = 2");
    expect((await client.get(`/vendor/reports/closing?date=${today()}`, burger())).status).toBe(403);
    await exec(pool, 'UPDATE users SET permissions = NULL WHERE user_id = 2');
  });
});
