import { exec, one, pool, withTx } from '../db/pool.js';
import { badRequest, forbidden, notFound } from '../errors.js';
import type { AuthUser } from '../middleware/auth.js';
import { bustMenuCache } from './menu.js';
import { audit } from './audit.js';
import { onPayoutSent, onProductReviewed } from '../../../notifications/backend/notify.js';

function assertManager(user: AuthUser) {
  if (user.role !== 'manager' && user.role !== 'admin') throw forbidden('FORBIDDEN', 'Managers only');
}

async function assertProductInCanteen(user: AuthUser, productId: number) {
  const p = await one<{ stall_id: number; product_name: string; canteen_id: number; approval_status: string }>(
    pool,
    `SELECT p.stall_id, p.product_name, s.canteen_id, p.approval_status FROM products p
       JOIN stalls s ON s.stall_id = p.stall_id WHERE p.product_id = ?`,
    [productId],
  );
  if (!p) throw notFound('PRODUCT_NOT_FOUND', 'Item not found');
  if (user.role === 'manager' && user.canteenId && p.canteen_id !== user.canteenId) {
    throw forbidden('WRONG_CANTEEN', 'This item is outside your canteen');
  }
  return p;
}

export async function approveProduct(user: AuthUser, productId: number) {
  assertManager(user);
  const p = await assertProductInCanteen(user, productId);
  if (!['pending', 'draft', 'rejected'].includes(p.approval_status)) {
    throw badRequest('INVALID_STATUS', `Cannot approve from status ${p.approval_status}`);
  }
  await withTx(async (conn) => {
    await exec(conn, "UPDATE products SET approval_status = 'published' WHERE product_id = ?", [productId]);
    await audit(conn, { id: user.id, role: user.role }, 'product_approved', 'products', productId);
  });
  await bustMenuCache([p.canteen_id]);
  await onProductReviewed(p.stall_id, p.product_name, true);
  return { productId: String(productId), approvalStatus: 'published' };
}

export async function rejectProduct(user: AuthUser, productId: number, reason: string) {
  assertManager(user);
  if (!reason?.trim()) throw badRequest('REASON_REQUIRED', 'Give a short rejection reason');
  const p = await assertProductInCanteen(user, productId);
  await withTx(async (conn) => {
    await exec(conn, "UPDATE products SET approval_status = 'rejected' WHERE product_id = ?", [productId]);
    await audit(conn, { id: user.id, role: user.role }, 'product_rejected', 'products', productId, undefined, { reason });
  });
  await bustMenuCache([p.canteen_id]);
  await onProductReviewed(p.stall_id, p.product_name, false, reason.trim());
  return { productId: String(productId), approvalStatus: 'rejected' };
}

export async function recordVendorPayout(user: AuthUser, input: { stallId: number; amount: number; period: string }) {
  assertManager(user);
  const stall = await one<{ stall_id: number; canteen_id: number }>(pool, 'SELECT stall_id, canteen_id FROM stalls WHERE stall_id = ?', [input.stallId]);
  if (!stall) throw notFound('STALL_NOT_FOUND', 'Stall not found');
  if (user.role === 'manager' && user.canteenId && stall.canteen_id !== user.canteenId) {
    throw forbidden('WRONG_CANTEEN', 'This stall is outside your canteen');
  }
  if (input.amount <= 0) throw badRequest('INVALID_AMOUNT', 'Amount must be positive');
  await audit(pool, { id: user.id, role: user.role }, 'vendor_payout_recorded', 'stalls', input.stallId, undefined, input);
  await onPayoutSent(input.stallId, input.amount, input.period);
  return { ok: true };
}