import { io as connect } from 'socket.io-client';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { exec, one, pool, rows } from '../src/db/pool.js';
import { copyByKey } from '../src/notifications/copy.js';
import { isCapExempt } from '../src/notifications/notify.js';
import { redis } from '../src/redis.js';
import { eventEnabled } from '../src/notifications/phases.js';
import { api, closeAll, createStudent, placePaidOrder, resetDb, setStock, startServer, studentToken, tokenFor, VENDOR_BURGER } from './helpers.js';

/**
 * Student "order placed" and "order accepted" alerts. Before these, a student's first alert was
 * "ready", so nothing confirmed the payment went through and students paid twice.
 * Seed: Burger Hub = stall 1 (vendor user 2); products 102 Veg Burger, 104 Fries.
 */
let server: Awaited<ReturnType<typeof startServer>>;
let client: ReturnType<typeof api>;
const burger = () => tokenFor(VENDOR_BURGER);
const istToday = () => new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);

interface InboxRow {
  event_key: string;
  title: string;
  body: string;
  dedupe_key: string;
  payload_json: string | Record<string, string>;
}
const inbox = (userId: number) =>
  rows<InboxRow>(pool, 'SELECT event_key, title, body, dedupe_key, payload_json FROM notification_inbox WHERE user_id = ? ORDER BY inbox_id', [userId]);
const payloadOf = (r: InboxRow) => (typeof r.payload_json === 'string' ? JSON.parse(r.payload_json) : r.payload_json) as Record<string, string>;

async function acceptAllBatches() {
  const { batches } = (await client.get('/vendor/batches', burger())).body;
  for (const b of batches) await client.post(`/vendor/batches/${b.id}/accept`, {}, burger());
}

beforeAll(async () => {
  await resetDb();
  for (const p of [102, 104]) await setStock(p, 1000);
  server = await startServer();
  client = api(server.url);
});
beforeEach(async () => {
  await exec(pool, 'UPDATE stalls SET next_batch_after = NULL, batch_size = 20, batch_close_min = 3 WHERE stall_id = 1');
  await acceptAllBatches();
});
afterAll(async () => {
  await server.close();
  await closeAll();
});

describe('order placed / accepted copy', () => {
  it('both events exist, are on from phase 1, and are exempt from the daily cap', () => {
    for (const key of ['order.placed', 'order.accepted']) {
      const c = copyByKey.get(key);
      expect(c?.audience).toBe('student');
      expect(c?.deepLink).toBe('order');
      expect(c?.variants.length).toBeGreaterThanOrEqual(1);
      expect(eventEnabled(1, key)).toBe(true);
      expect(isCapExempt(key)).toBe(true);
    }
    expect(isCapExempt('order.ready')).toBe(false);
  });

  it('never put the pickup code in a lock-screen alert', () => {
    for (const key of ['order.placed', 'order.accepted']) {
      for (const v of copyByKey.get(key)!.variants) expect(v.title + v.body).not.toMatch(/\{code\}|#\d{3}/);
    }
  });
});

describe('order placed / accepted alerts', () => {
  it('payment writes one "placed" entry for the student, linked to the order', async () => {
    const student = await createStudent();
    const o = await placePaidOrder(client, studentToken(student), [{ productId: '104', qty: 1 }]);
    const placed = (await inbox(student)).filter((r) => r.event_key === 'order.placed');
    expect(placed).toHaveLength(1);
    expect(placed[0]!.dedupe_key).toBe(`order:${o.id}:placed`);
    expect(placed[0]!.title + placed[0]!.body).toContain('Burger Hub');
    expect(payloadOf(placed[0]!)).toMatchObject({ orderId: String(o.id), screen: 'order', eventKey: 'order.placed' });
  });

  it('batch accept writes one "accepted" entry per bill, without the pickup code', async () => {
    const student = await createStudent();
    const o = await placePaidOrder(client, studentToken(student), [{ productId: '102', qty: 1 }]);
    await acceptAllBatches();
    const bill = await one<{ status: string; pickup_code: string }>(pool, 'SELECT status, pickup_code FROM stall_orders WHERE stall_order_id = ?', [o.bills[0].id]);
    expect(bill!.status).toBe('accepted');
    const accepted = (await inbox(student)).filter((r) => r.event_key === 'order.accepted');
    expect(accepted).toHaveLength(1);
    expect(accepted[0]!.dedupe_key).toBe(`bill:${o.bills[0].id}:accepted`);
    expect(accepted[0]!.title + accepted[0]!.body).not.toContain(bill!.pickup_code);
    expect(payloadOf(accepted[0]!)).toMatchObject({ billId: String(o.bills[0].id), screen: 'order' });
  });

  it('a student at the daily cap still gets placed and accepted, and they do not use up the cap', async () => {
    const student = await createStudent();
    await exec(pool, 'INSERT INTO notification_counters (user_id, counter_date, promo_day, promo_week, total_day) VALUES (?, ?, 0, 0, 4)', [student, istToday()]);
    await placePaidOrder(client, studentToken(student), [{ productId: '104', qty: 1 }]);
    await acceptAllBatches();
    const keys = (await inbox(student)).map((r) => r.event_key);
    expect(keys).toContain('order.placed');
    expect(keys).toContain('order.accepted');
    const c = await one<{ total_day: number }>(pool, 'SELECT total_day FROM notification_counters WHERE user_id = ? AND counter_date = ?', [student, istToday()]);
    expect(Number(c!.total_day)).toBe(4);
  });

  it('placed and accepted do not stop "ready" on a later order the same day', async () => {
    const student = await createStudent();
    await exec(pool, 'INSERT INTO notification_counters (user_id, counter_date, promo_day, promo_week, total_day) VALUES (?, ?, 0, 0, 3)', [student, istToday()]);
    const o = await placePaidOrder(client, studentToken(student), [{ productId: '104', qty: 1 }]);
    await acceptAllBatches();
    const r = await client.patch(`/vendor/bills/${o.bills[0].id}/status`, { status: 'ready' }, burger());
    expect(r.status).toBe(200);
    expect((await inbox(student)).map((x) => x.event_key)).toContain('order.ready');
  });
});

describe('presence follows the live connection', () => {
  const present = async (userId: number) => (await redis.get(`notify:present:${userId}`)) === '1';
  async function open(token: string) {
    const socket = connect(server.url, { auth: { token }, transports: ['websocket'] });
    await new Promise<void>((resolve, reject) => {
      socket.on('connect', () => resolve());
      socket.on('connect_error', reject);
    });
    return socket;
  }
  const waitFor = async (check: () => Promise<boolean>) => {
    for (let i = 0; i < 50; i++) {
      if (await check()) return true;
      await new Promise((r) => setTimeout(r, 20));
    }
    return false;
  };

  it('closing the last connection (app sent to the background) clears presence at once', async () => {
    const student = await createStudent();
    const socket = await open(studentToken(student));
    expect(await waitFor(() => present(student))).toBe(true);
    socket.disconnect();
    expect(await waitFor(async () => !(await present(student)))).toBe(true);
  });

  it('a second open connection keeps the student present', async () => {
    const student = await createStudent();
    const a = await open(studentToken(student));
    const b = await open(studentToken(student));
    a.disconnect();
    await new Promise((r) => setTimeout(r, 200));
    expect(await present(student)).toBe(true);
    b.disconnect();
    expect(await waitFor(async () => !(await present(student)))).toBe(true);
  });

  it('right after the app goes to the background the student is no longer present when the stall accepts', async () => {
    const student = await createStudent();
    const socket = await open(studentToken(student));
    await placePaidOrder(client, studentToken(student), [{ productId: '104', qty: 1 }]);
    socket.disconnect();
    expect(await waitFor(async () => !(await present(student)))).toBe(true);
    await acceptAllBatches();
    expect((await inbox(student)).map((r) => r.event_key)).toContain('order.accepted');
  });
});
