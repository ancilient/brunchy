import { Router } from 'express';
import { z } from 'zod';
import { currentUser, requireAuth } from '../../backend/src/middleware/auth.js';
import {
  listInbox,
  markInboxRead,
  registerDeviceToken,
  removeDeviceToken,
  removeAllDeviceTokens,
  setPromoPreference,
  unreadInboxCount,
} from './notify.js';

export const notificationsRouter = Router();

notificationsRouter.post('/notifications/device-token', requireAuth, async (req, res) => {
  const user = currentUser(req);
  const body = z
    .object({
      fcmToken: z.string().min(20),
      app: z.enum(['student', 'vendor']),
      platform: z.enum(['android', 'ios', 'web']).default('android'),
      stallId: z.coerce.number().int().positive().optional(),
    })
    .parse(req.body);
  await registerDeviceToken({
    userId: user.id,
    app: body.app,
    platform: body.platform,
    fcmToken: body.fcmToken,
    stallId: body.stallId ?? user.stallId ?? undefined,
  });
  res.status(204).end();
});

notificationsRouter.delete('/notifications/device-token', requireAuth, async (req, res) => {
  const body = z.object({ fcmToken: z.string().min(20).optional() }).parse(req.body ?? {});
  const user = currentUser(req);
  if (body.fcmToken) await removeDeviceToken(body.fcmToken);
  else await removeAllDeviceTokens(user.id);
  res.status(204).end();
});

notificationsRouter.get('/notifications/inbox', requireAuth, async (req, res) => {
  const user = currentUser(req);
  const limit = Math.min(100, Number(req.query.limit) || 50);
  const [items, unread] = await Promise.all([listInbox(user.id, limit), unreadInboxCount(user.id)]);
  res.json({ items, unread });
});

notificationsRouter.post('/notifications/inbox/read', requireAuth, async (req, res) => {
  const user = currentUser(req);
  const body = z.object({ id: z.coerce.number().int().positive().optional() }).parse(req.body ?? {});
  await markInboxRead(user.id, body.id);
  res.status(204).end();
});

notificationsRouter.put('/notifications/preferences/promo', requireAuth, async (req, res) => {
  const user = currentUser(req);
  const body = z.object({ enabled: z.boolean() }).parse(req.body);
  await setPromoPreference(user.id, body.enabled);
  res.status(204).end();
});