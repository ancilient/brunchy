/** Rollout phases from the spec (launch in three phases). */

export const PHASE_1_EVENTS = new Set([
  'order.placed',
  'order.accepted',
  'order.ready',
  'order.not_collected_1',
  'order.item_unavailable',
  'order.refund_done',
  'vendor.new_order',
  'vendor.order_waiting',
]);

export const PHASE_2_EVENTS = new Set([
  ...PHASE_1_EVENTS,
  'order.payment_pending',
  'order.partly_ready',
  'order.feedback',
  'order.almost_ready',
  'order.not_collected_2',
  'order.stall_closing',
  'vendor.low_stock',
  'vendor.sold_out',
  'vendor.code_attempts',
  'vendor.uncollected_pileup',
  'vendor.daily_summary',
  'vendor.payout_sent',
  'vendor.rush_coming',
  'vendor.menu_approved',
  'vendor.menu_rejected',
  'admin.bill_stuck',
  'admin.stall_paused',
  'admin.reject_spike',
  'admin.payment_issue',
  'admin.morning_summary',
]);

export function eventEnabled(phase: number, eventKey: string) {
  if (phase >= 3) return true;
  if (phase >= 2) return PHASE_2_EVENTS.has(eventKey);
  return PHASE_1_EVENTS.has(eventKey);
}