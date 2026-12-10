import { Queue, Worker } from 'bullmq';
import { config } from '../../backend/src/config.js';
import { logger } from '../../backend/src/logger.js';
import { pool } from '../../backend/src/db/pool.js';
import { createQueueConnection } from '../../backend/src/redis.js';
import { one as dbOne } from '../../backend/src/db/pool.js';
import { loadBills, loadOrder } from '../../backend/src/services/orders.js';
import { formatInr } from './format.js';
import { billNotifyVars, notifyManagers, notifyStallVendors, notifyUser } from './notify.js';
import { runCronJob } from './cronHandlers.js';
import { registerNotificationSchedulers } from './schedulers.js';

const QUEUE = 'notifications';
let queue: Queue | null = null;
let worker: Worker | null = null;

type JobData = Record<string, number | string>;

function q() {
  queue ??= new Queue(QUEUE, { connection: createQueueConnection() });
  return queue;
}

export async function schedulePaymentPending(orderId: number, userId: number, expiresAt: Date) {
  if (!config.JOBS_ENABLED) return;
  const delay = Math.max(0, expiresAt.getTime() - Date.now() - 5 * 60_000);
  if (delay <= 0) return;
  await q().add('payment_pending', { orderId, userId }, { jobId: `pay-pending-${orderId}`, delay, removeOnComplete: true });
}

export async function scheduleNotCollectedReminders(billId: number, userId: number) {
  if (!config.JOBS_ENABLED) return;
  await q().add('not_collected_1', { billId, userId }, { jobId: `nc1-${billId}`, delay: 15 * 60_000, removeOnComplete: true });
  await q().add('not_collected_2', { billId, userId }, { jobId: `nc2-${billId}`, delay: 30 * 60_000, removeOnComplete: true });
}

export async function scheduleAlmostReady(billId: number, userId: number, readyAt: Date) {
  if (!config.JOBS_ENABLED) return;
  const delay = Math.max(0, readyAt.getTime() - Date.now() - 2 * 60_000);
  if (delay <= 0) return;
  await q().add('almost_ready', { billId, userId }, { jobId: `almost-${billId}`, delay, removeOnComplete: true });
}

export async function scheduleRefundDone(userId: number, amount: number, orderId: number, billId: number, delayMs = 45_000) {
  if (!config.JOBS_ENABLED) return;
  await q().add(
    'refund_done',
    { userId, amount, orderId, billId },
    { jobId: `refund-${orderId}-${billId}`, delay: delayMs, removeOnComplete: true },
  );
}

export async function scheduleFeedback(billId: number, userId: number) {
  if (!config.JOBS_ENABLED) return;
  await q().add('feedback', { billId, userId }, { jobId: `feedback-${billId}`, delay: 20 * 60_000, removeOnComplete: true });
}

export async function cancelBillNotificationJobs(billId: number) {
  if (!config.JOBS_ENABLED) return;
  const jobs = [`nc1-${billId}`, `nc2-${billId}`, `wait-${billId}`, `almost-${billId}`, `feedback-${billId}`, `admin-stuck-${billId}`];
  for (const id of jobs) {
    const job = await q().getJob(id);
    await job?.remove();
  }
}

/** Vendor accepted the bill — stop "new order" watchdog jobs only. */
export async function cancelNewBillWatchJobs(billId: number) {
  if (!config.JOBS_ENABLED) return;
  for (const id of [`wait-${billId}`, `admin-stuck-${billId}`]) {
    const job = await q().getJob(id);
    await job?.remove();
  }
}

export async function cancelRefundDoneJob(orderId: number, billId: number) {
  if (!config.JOBS_ENABLED) return;
  const job = await q().getJob(`refund-${orderId}-${billId}`);
  await job?.remove();
}

export async function scheduleAdminBillStuck(billId: number, stallId: number, canteenId: number) {
  if (!config.JOBS_ENABLED) return;
  await q().add('admin_bill_stuck', { billId, stallId, canteenId }, { jobId: `admin-stuck-${billId}`, delay: 10 * 60_000, removeOnComplete: true });
}

export async function scheduleStallPausedCheck(stallId: number, canteenId: number, stallName: string) {
  if (!config.JOBS_ENABLED) return;
  await q().add(
    'admin_stall_paused',
    { stallId, canteenId, stallName },
    { jobId: `stall-paused-${stallId}`, delay: 15 * 60_000, removeOnComplete: true },
  );
}

export async function scheduleVendorOrderWaiting(billId: number, stallId: number) {
  if (!config.JOBS_ENABLED) return;
  await q().add('vendor_waiting', { billId, stallId }, { jobId: `wait-${billId}`, delay: 5 * 60_000, removeOnComplete: true });
}

async function processJob(name: string, data: JobData) {
  if (name === 'payment_pending') {
    const order = await loadOrder(pool, Number(data.orderId));
    if (!order || order.status !== 'pending') return;
    await notifyUser({
      eventKey: 'order.payment_pending',
      userId: Number(data.userId),
      dedupeKey: `order:${data.orderId}:payment_pending`,
      vars: {},
      payload: { orderId: String(data.orderId) },
    });
    return;
  }
  if (name === 'almost_ready') {
    const [bill] = await loadBills(pool, 'so.stall_order_id = ?', [Number(data.billId)]);
    if (!bill || bill.status === 'ready' || bill.status === 'collected') return;
    const sentReady = await dbOne(pool, 'SELECT inbox_id FROM notification_inbox WHERE dedupe_key = ?', [`bill:${bill.id}:ready`]);
    if (sentReady) return;
    await notifyUser({
      eventKey: 'order.almost_ready',
      userId: Number(data.userId),
      dedupeKey: `bill:${bill.id}:almost`,
      vars: billNotifyVars(bill),
      payload: { orderId: bill.orderId, billId: bill.id },
    });
    return;
  }
  if (name === 'refund_done') {
    await notifyUser({
      eventKey: 'order.refund_done',
      userId: Number(data.userId),
      dedupeKey: `refund:${data.orderId}:${data.billId}:done`,
      vars: { amount: formatInr(Number(data.amount)) },
      payload: { orderId: String(data.orderId), billId: String(data.billId) },
      force: true,
    });
    return;
  }
  if (name === 'feedback') {
    const [bill] = await loadBills(pool, 'so.stall_order_id = ?', [Number(data.billId)]);
    if (!bill) return;
    await notifyUser({
      eventKey: 'order.feedback',
      userId: Number(data.userId),
      dedupeKey: `bill:${bill.id}:feedback`,
      vars: billNotifyVars(bill),
      payload: { orderId: bill.orderId, billId: bill.id },
    });
    return;
  }
  if (name === 'not_collected_1' || name === 'not_collected_2') {
    const [bill] = await loadBills(pool, 'so.stall_order_id = ?', [Number(data.billId)]);
    if (!bill || bill.status !== 'ready') return;
    const key = name === 'not_collected_1' ? 'order.not_collected_1' : 'order.not_collected_2';
    if (name === 'not_collected_2') {
      const sent = await dbOne(pool, 'SELECT inbox_id FROM notification_inbox WHERE dedupe_key = ?', [`bill:${bill.id}:nc1`]);
      if (!sent) return;
    }
    await notifyUser({
      eventKey: key,
      userId: Number(data.userId),
      dedupeKey: `bill:${bill.id}:${name === 'not_collected_1' ? 'nc1' : 'nc2'}`,
      vars: billNotifyVars(bill),
      payload: { orderId: bill.orderId, billId: bill.id },
    });
    return;
  }
  if (name === 'vendor_waiting') {
    const [bill] = await loadBills(pool, 'so.stall_order_id = ?', [Number(data.billId)]);
    if (!bill || bill.status !== 'new') return;
    await notifyStallVendors(Number(data.stallId), {
      eventKey: 'vendor.order_waiting',
      dedupeKey: `bill:${bill.id}:waiting`,
      vars: billNotifyVars(bill, { wait_min: 5 }),
      payload: { billId: bill.id },
    });
    return;
  }
  if (name === 'admin_bill_stuck') {
    const [bill] = await loadBills(pool, 'so.stall_order_id = ?', [Number(data.billId)]);
    if (!bill || bill.status !== 'new') return;
    await notifyManagers(Number(data.canteenId), {
      eventKey: 'admin.bill_stuck',
      dedupeKey: `admin:stuck:${bill.id}`,
      vars: billNotifyVars(bill, { wait_min: 10 }),
      payload: { billId: bill.id, screen: 'admin' },
    });
    return;
  }
  if (name === 'admin_stall_paused') {
    const stall = await dbOne<{ status: string; paused_until: Date | null; stall_name: string }>(
      pool,
      'SELECT status, paused_until, stall_name FROM stalls WHERE stall_id = ?',
      [Number(data.stallId)],
    );
    if (!stall || stall.status !== 'paused') return;
    await notifyManagers(Number(data.canteenId), {
      eventKey: 'admin.stall_paused',
      dedupeKey: `admin:paused:${data.stallId}`,
      vars: { stall: stall.stall_name, paused_min: 15 },
      payload: { screen: 'admin' },
    });
    return;
  }
  if (name.startsWith('cron_') || name.startsWith('promo_')) {
    await runCronJob(name, data);
  }
}

export function startNotificationJobs() {
  if (!config.JOBS_ENABLED) return;
  void registerNotificationSchedulers(q()).catch((err) => logger.error({ err }, 'notification schedulers failed'));
  worker = new Worker(
    QUEUE,
    async (job) => {
      await processJob(job.name, job.data as JobData);
    },
    { connection: createQueueConnection(), concurrency: 5 },
  );
  worker.on('failed', (job, err) => logger.error({ err, jobId: job?.id }, 'notification job failed'));
  logger.info('notification jobs started');
}

export async function stopNotificationJobs() {
  await worker?.close();
  await queue?.close();
  worker = null;
  queue = null;
}