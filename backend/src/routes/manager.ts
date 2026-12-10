import { Router } from 'express';
import { z } from 'zod';
import { currentUser, requireAuth, requireRole } from '../middleware/auth.js';
import { approveProduct, recordVendorPayout, rejectProduct } from '../services/manager.js';

export const managerRouter = Router();

managerRouter.use('/manager', requireAuth, requireRole('manager', 'admin'));

managerRouter.post('/manager/products/:productId/approve', async (req, res) => {
  const productId = Number(req.params.productId);
  const out = await approveProduct(currentUser(req), productId);
  res.json(out);
});

managerRouter.post('/manager/products/:productId/reject', async (req, res) => {
  const productId = Number(req.params.productId);
  const body = z.object({ reason: z.string().min(3).max(200) }).parse(req.body);
  const out = await rejectProduct(currentUser(req), productId, body.reason);
  res.json(out);
});

managerRouter.post('/manager/payouts', async (req, res) => {
  const body = z
    .object({
      stallId: z.coerce.number().int().positive(),
      amount: z.coerce.number().positive(),
      period: z.string().min(3).max(80),
    })
    .parse(req.body);
  const out = await recordVendorPayout(currentUser(req), body);
  res.json(out);
});