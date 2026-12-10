import { describe, expect, it } from 'vitest';
import { copyByKey } from '../src/notifications/copy.js';
import { interpolate, missingPlaceholders } from '../src/notifications/format.js';
import { eventEnabled } from '../src/notifications/phases.js';

describe('notification copy', () => {
  it('includes every phase-1 event from the spec', () => {
    const keys = ['order.ready', 'order.not_collected_1', 'order.item_unavailable', 'order.refund_done', 'vendor.new_order', 'vendor.order_waiting'];
    for (const key of keys) {
      expect(copyByKey.get(key)?.variants.length).toBeGreaterThanOrEqual(1);
      expect(eventEnabled(1, key)).toBe(true);
    }
  });

  it('order.ready never includes pickup code in templates', () => {
    const c = copyByKey.get('order.ready')!;
    for (const v of c.variants) {
      expect(v.title + v.body).not.toMatch(/pickup|code|#\d{3}/i);
    }
  });

  it('interpolates variables', () => {
    const body = "Your refund of ₹{amount} has already started.";
    expect(interpolate(body, { amount: '1,20,000' })).toContain('1,20,000');
    expect(missingPlaceholders(body, { amount: '' })).toContain('amount');
  });
});