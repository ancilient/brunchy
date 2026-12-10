import type { BillView } from '../../backend/src/services/orders.js';

const istFormatter = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
});

export function formatInr(amount: number) {
  const n = Math.round(amount);
  return n.toLocaleString('en-IN', { maximumFractionDigits: 0 });
}

export function formatIstTime(d: Date | string | null | undefined) {
  if (!d) return '';
  const date = typeof d === 'string' ? new Date(d) : d;
  if (Number.isNaN(date.getTime())) return '';
  return istFormatter.format(date).replace(':00', '').replace(/\s/g, ' ').trim();
}

export function firstItemLabel(bill: BillView) {
  const items = bill.items.filter((i) => i.quantity > 0);
  if (!items.length) return 'your order';
  const first = items[0]!.name;
  const extra = items.length - 1;
  return extra > 0 ? `${first} + ${extra} more` : first;
}

export function itemsSummary(bill: BillView, maxLen = 40) {
  const parts = bill.items.filter((i) => i.quantity > 0).map((i) => `${i.quantity} ${i.name}`);
  const text = parts.join(', ');
  if (text.length <= maxLen) return text;
  return `${text.slice(0, maxLen - 1)}…`;
}

export function firstQty(bill: BillView) {
  const item = bill.items.find((i) => i.quantity > 0);
  return item?.quantity ?? 1;
}

export function interpolate(template: string, vars: Record<string, string | number | undefined>) {
  return template.replace(/\{(\w+)\}/g, (_, key: string) => {
    const v = vars[key];
    return v === undefined || v === null || v === '' ? '' : String(v);
  });
}

/** Skip send when required placeholders are empty. */
export function missingPlaceholders(template: string, vars: Record<string, string | number | undefined>) {
  const keys = [...template.matchAll(/\{(\w+)\}/g)].map((m) => m[1]!);
  return keys.filter((k) => {
    const v = vars[k];
    return v === undefined || v === null || v === '';
  });
}