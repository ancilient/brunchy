import type { Queue } from 'bullmq';
import { config } from '../../backend/src/config.js';
import { logger } from '../../backend/src/logger.js';

const IST = 'Asia/Kolkata';

/** Idempotent registration of IST cron jobs (promos, summaries, ops scans). */
export async function registerNotificationSchedulers(queue: Queue) {
  if (!config.JOBS_ENABLED) return;

  const repeatable: { name: string; pattern: string; jobId: string; data?: Record<string, string> }[] = [
    { name: 'cron_uncollected_pileup', pattern: '*/15 * * * *', jobId: 'cron-uncollected-pileup' },
    { name: 'cron_rush_coming', pattern: '50 11 * * 1-5', jobId: 'cron-rush-coming' },
    { name: 'cron_vendor_daily_summary', pattern: '30 22 * * *', jobId: 'cron-vendor-daily' },
    { name: 'cron_admin_morning_summary', pattern: '0 8 * * *', jobId: 'cron-admin-morning' },
    { name: 'cron_admin_payment_issue', pattern: '0 * * * *', jobId: 'cron-admin-payment' },
    { name: 'promo_broadcast', pattern: '45 11 * * 1-5', jobId: 'cron-promo-pre-break', data: { eventKey: 'promo.pre_break' } },
    { name: 'promo_broadcast', pattern: '30 11 * * 1', jobId: 'cron-promo-monday', data: { eventKey: 'promo.monday' } },
    { name: 'promo_broadcast', pattern: '0 16 * * 5', jobId: 'cron-promo-friday', data: { eventKey: 'promo.friday' } },
    {
      name: 'promo_broadcast',
      pattern: '0 17 * * 1-5',
      jobId: 'cron-promo-offer',
      data: { eventKey: 'promo.offer', discount: '10', combo: 'chai + snack', offer_time: '5–7 PM' },
    },
    { name: 'promo_reorder_scan', pattern: '0 10 * * *', jobId: 'cron-promo-reorder' },
  ];

  for (const j of repeatable) {
    await queue.add(j.name, j.data ?? {}, {
      jobId: j.jobId,
      repeat: { pattern: j.pattern, tz: IST },
      removeOnComplete: true,
    });
  }
  logger.info({ count: repeatable.length }, 'notification cron schedulers registered');
}