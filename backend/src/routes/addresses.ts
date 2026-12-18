import { Router } from 'express';
import { badRequest } from '../errors.js';
import { currentUser, requireAuth, requireRole } from '../middleware/auth.js';
import { addAddress, addressFields, deleteAddress, listAddresses, updateAddress } from '../services/addresses.js';
import { parseId } from '../util.js';

/** Saved delivery addresses for Mom's Kitchen. Canteen orders are pickup and never need one. */
export const addressesRouter = Router();

addressesRouter.use('/me/addresses', requireAuth, requireRole('student'));

function addressId(raw: string) {
  const id = parseId(raw);
  if (!id) throw badRequest('INVALID_ID', 'Invalid address id');
  return id;
}

addressesRouter.get('/me/addresses', async (req, res) => {
  res.json(await listAddresses(currentUser(req).id));
});

addressesRouter.post('/me/addresses', async (req, res) => {
  res.status(201).json(await addAddress(currentUser(req).id, addressFields.parse(req.body)));
});

addressesRouter.patch('/me/addresses/:id', async (req, res) => {
  res.json(await updateAddress(currentUser(req).id, addressId(req.params.id), addressFields.partial().parse(req.body)));
});

addressesRouter.delete('/me/addresses/:id', async (req, res) => {
  await deleteAddress(currentUser(req).id, addressId(req.params.id));
  res.status(204).end();
});
