import type { BillStatus, ReasonCode, Section } from './types'

export const REASON_LABELS: Record<ReasonCode, string> = {
  OUT_OF_STOCK: 'Out of stock',
  ITEM_UNAVAILABLE: 'Item unavailable',
  KITCHEN_ISSUE: 'Kitchen issue',
  STALL_EMERGENCY: 'Stall emergency',
  STALL_REJECTED: 'Rejected by stall',
  CANCELLED_BY_USER: 'Cancelled by student',
  PAYMENT_TIMEOUT: 'Payment timeout',
  LATE_PAYMENT: 'Late payment',
  DUPLICATE_PAYMENT: 'Duplicate payment',
  AMOUNT_MISMATCH: 'Amount mismatch',
}
export const REASON_OPTIONS = Object.entries(REASON_LABELS).map(([value, label]) => ({ value, label }))

export const BILL_STATUSES: BillStatus[] = [
  'awaiting_payment', 'new', 'accepted', 'preparing', 'ready', 'collected', 'rejected', 'cancelled', 'expired', 'refunded',
]

export const OFFER_LABELS: Record<string, string> = {
  FIRST_ORDERS_FREE_FEE: 'First orders: no convenience fee',
  INSTAGRAM_FOLLOW_FREE_FEE: 'Instagram follow: no convenience fee',
}

export const SECTION_LABELS: Record<Section, string> = {
  orders: 'Orders', payments: 'Payments & money', users: 'Users & support', vendors: 'Vendors',
  ads: 'Ads', content: 'Content (canteens, menu, notifications)', settings: 'Settings, team & system',
}
export const SECTIONS = Object.keys(SECTION_LABELS) as Section[]

export type Tone = 'good' | 'warn' | 'bad' | 'info' | 'neutral'
const TONES: Record<string, Tone> = {
  collected: 'good', success: 'good', completed: 'good', published: 'good', open: 'good', paid: 'good', active: 'good',
  live: 'good', processed: 'good', resolved: 'good', ok: 'good', edit: 'good',
  new: 'info', accepted: 'info', preparing: 'info', approved: 'info', requested: 'warn', pending: 'warn', scheduled: 'info', view: 'info',
  ready: 'warn', paused: 'warn', awaiting_payment: 'neutral', suspended: 'warn', degraded: 'warn', draft: 'neutral', test: 'warn',
  rejected: 'bad', cancelled: 'bad', failed: 'bad', refunded: 'bad', expired: 'neutral', closed: 'neutral', inactive: 'neutral',
  blocked: 'bad', ended: 'neutral', hidden: 'neutral', off: 'neutral', 'used up': 'neutral',
}
export const toneOf = (status: string): Tone => TONES[status] ?? 'neutral'

/** Display names the business uses (PDF 2): "new" is shown as placed, "collected" as picked up. */
const DISPLAY: Record<string, string> = { new: 'placed', collected: 'picked up', email_otp: 'email OTP', square1: 'square 1', square2: 'square 2' }
export const humanize = (s: string) => DISPLAY[s] ?? s.replace(/_/g, ' ')
