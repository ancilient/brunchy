import { IST_TODAY, one, pool, rows } from '../../backend/src/db/pool.js';
import { formatInr } from './format.js';
import { notifyManagers, notifyStallVendors, notifyUser } from './notify.js';

export async function runCronJob(name: string, data: Record<string, string | number | undefined>) {
  if (name === 'cron_uncollected_pileup') return uncollectedPileup();
  if (name === 'cron_rush_coming') return rushComing();
  if (name === 'cron_vendor_daily_summary') return vendorDailySummary();
  if (name === 'cron_admin_morning_summary') return adminMorningSummary();
  if (name === 'cron_admin_payment_issue') return adminPaymentIssue();
  if (name === 'promo_broadcast') return promoBroadcast(String(data.eventKey ?? ''), data);
  if (name === 'promo_reorder_scan') return promoReorderScan();
}

async function uncollectedPileup() {
  const stalls = await rows<{ stall_id: number; n: number }>(
    pool,
    `SELECT so.stall_id, COUNT(*) AS n FROM stall_orders so
      WHERE so.status = 'ready' AND so.ready_at <= UTC_TIMESTAMP() - INTERVAL 15 MINUTE
      GROUP BY so.stall_id HAVING COUNT(*) >= 3`,
  );
  const day = new Date().toISOString().slice(0, 10);
  for (const s of stalls) {
    await notifyStallVendors(s.stall_id, {
      eventKey: 'vendor.uncollected_pileup',
      dedupeKey: `pileup:${s.stall_id}:${day}:${s.n}`,
      vars: { count: s.n },
      payload: { screen: 'bill' },
    });
  }
}

async function rushComing() {
  const stalls = await rows<{ stall_id: number; n: number }>(
    pool,
    `SELECT so.stall_id, COUNT(*) AS n FROM stall_orders so
      WHERE so.bill_date = ${IST_TODAY}
        AND HOUR(CONVERT_TZ(so.created_at, '+00:00', '+05:30')) = 12
      GROUP BY so.stall_id`,
  );
  for (const s of stalls) {
    if (Number(s.n) < 5) continue;
    await notifyStallVendors(s.stall_id, {
      eventKey: 'vendor.rush_coming',
      dedupeKey: `rush:${s.stall_id}:${IST_TODAY}`,
      vars: { count: s.n },
      payload: { screen: 'bill' },
    });
  }
}

async function vendorDailySummary() {
  const stalls = await rows<{ stall_id: number; orders: number; earnings: number }>(
    pool,
    `SELECT so.stall_id, COUNT(*) AS orders, COALESCE(SUM(so.total), 0) AS earnings
       FROM stall_orders so
      WHERE so.bill_date = ${IST_TODAY} AND so.status = 'collected'
      GROUP BY so.stall_id`,
  );
  const day = new Date().toISOString().slice(0, 10);
  for (const s of stalls) {
    const top = await one<{ product_name: string }>(
      pool,
      `SELECT p.product_name FROM order_items oi
         JOIN stall_orders so ON so.stall_order_id = oi.stall_order_id
         JOIN products p ON p.product_id = oi.product_id
        WHERE so.stall_id = ? AND so.bill_date = ${IST_TODAY} AND so.status = 'collected'
        GROUP BY oi.product_id ORDER BY SUM(oi.quantity) DESC LIMIT 1`,
      [s.stall_id],
    );
    await notifyStallVendors(s.stall_id, {
      eventKey: 'vendor.daily_summary',
      dedupeKey: `summary:vendor:${s.stall_id}:${day}`,
      vars: { orders: s.orders, earnings: formatInr(Number(s.earnings)), top_item: top?.product_name ?? '—' },
      payload: { screen: 'bill' },
    });
  }
}

async function adminMorningSummary() {
  const canteens = await rows<{ canteen_id: number; orders: number; revenue: number }>(
    pool,
    `SELECT o.canteen_id, COUNT(DISTINCT o.order_id) AS orders, COALESCE(SUM(o.total), 0) AS revenue
       FROM orders o
      WHERE o.status = 'paid'
        AND DATE(CONVERT_TZ(o.paid_at, '+00:00', '+05:30')) = DATE(CONVERT_TZ(UTC_TIMESTAMP(), '+00:00', '+05:30') - INTERVAL 1 DAY)
      GROUP BY o.canteen_id`,
  );
  const day = new Date().toISOString().slice(0, 10);
  for (const c of canteens) {
    const top = await one<{ stall_name: string }>(
      pool,
      `SELECT s.stall_name FROM stall_orders so
         JOIN stalls s ON s.stall_id = so.stall_id
         JOIN orders o ON o.order_id = so.order_id
        WHERE o.canteen_id = ?
          AND DATE(CONVERT_TZ(o.paid_at, '+00:00', '+05:30')) = DATE(CONVERT_TZ(UTC_TIMESTAMP(), '+00:00', '+05:30') - INTERVAL 1 DAY)
        GROUP BY so.stall_id ORDER BY COUNT(*) DESC LIMIT 1`,
      [c.canteen_id],
    );
    await notifyManagers(c.canteen_id, {
      eventKey: 'admin.morning_summary',
      dedupeKey: `summary:admin:${c.canteen_id}:${day}`,
      vars: { orders: c.orders, revenue: formatInr(Number(c.revenue)), top_stall: top?.stall_name ?? '—' },
      payload: { screen: 'admin' },
    });
  }
}

async function adminPaymentIssue() {
  const buckets = await rows<{ canteen_id: number; n: number }>(
    pool,
    `SELECT o.canteen_id, COUNT(*) AS n FROM refunds r
       JOIN orders o ON o.order_id = r.order_id
      WHERE r.status IN ('requested','processing')
        AND r.created_at <= UTC_TIMESTAMP() - INTERVAL 1 HOUR
      GROUP BY o.canteen_id`,
  );
  const hour = new Date().toISOString().slice(0, 13);
  for (const b of buckets) {
    await notifyManagers(b.canteen_id, {
      eventKey: 'admin.payment_issue',
      dedupeKey: `pay-issue:${b.canteen_id}:${hour}`,
      vars: { count: b.n },
      payload: { screen: 'admin' },
    });
  }
}

async function promoBroadcast(eventKey: string, extra: Record<string, string | number | undefined>) {
  const students = await rows<{ user_id: number }>(
    pool,
    "SELECT user_id FROM users WHERE role = 'student' AND is_active = 1 LIMIT 500",
  );
  const day = new Date().toISOString().slice(0, 10);
  const vars: Record<string, string | number | undefined> = {
    pickup_time: '12:30',
    item: 'favourite',
    stall: 'the canteen',
    wait_min: 15,
    discount: extra.discount ?? '10',
    combo: extra.combo ?? 'chai + snack',
    offer_time: extra.offer_time ?? 'today',
    close_time: '10 PM',
    ...extra,
  };
  for (const u of students) {
    await notifyUser({
      eventKey,
      userId: u.user_id,
      dedupeKey: `promo:${eventKey}:${u.user_id}:${day}`,
      vars,
      payload: { screen: 'menu' },
    });
  }
}

async function promoReorderScan() {
  const pairs = await rows<{ user_id: number; product_name: string; stall_name: string; n: number }>(
    pool,
    `SELECT o.user_id, p.product_name, s.stall_name, COUNT(*) AS n FROM order_items oi
       JOIN stall_orders so ON so.stall_order_id = oi.stall_order_id
       JOIN orders o ON o.order_id = so.order_id
       JOIN products p ON p.product_id = oi.product_id
       JOIN stalls s ON s.stall_id = so.stall_id
      WHERE so.created_at >= UTC_TIMESTAMP() - INTERVAL 14 DAY
      GROUP BY o.user_id, oi.product_id HAVING n >= 2
      LIMIT 200`,
  );
  const day = new Date().toISOString().slice(0, 10);
  for (const r of pairs) {
    await notifyUser({
      eventKey: 'promo.reorder',
      userId: r.user_id,
      dedupeKey: `promo:reorder:${r.user_id}:${day}`,
      vars: { item: r.product_name, stall: r.stall_name },
      payload: { screen: 'menu' },
    });
  }
}