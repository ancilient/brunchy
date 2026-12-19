import { Router } from 'express';
import { z } from 'zod';
import { currentUser, requireAuth, requireRole } from '../middleware/auth.js';
import { listColleges, setStudentCollege } from '../services/colleges.js';

export const collegesRouter = Router();

const listQuery = z
  .object({
    q: z.string().trim().max(100).optional(),
    lat: z.coerce.number().min(-90).max(90).optional(),
    lng: z.coerce.number().min(-180).max(180).optional(),
  })
  .refine((v) => (v.lat === undefined) === (v.lng === undefined), 'Send lat and lng together');

/** Screen 06 college picker: search by name or city, nearest first when the app sends the phone's position. */
collegesRouter.get('/colleges', requireAuth, async (req, res) => {
  const { q, lat, lng } = listQuery.parse(req.query);
  res.json(await listColleges({ search: q || undefined, near: lat !== undefined && lng !== undefined ? { lat, lng } : undefined }));
});

collegesRouter.put('/me/college', requireAuth, requireRole('student'), async (req, res) => {
  const { collegeId } = z.object({ collegeId: z.coerce.number().int().positive() }).parse(req.body);
  await setStudentCollege(currentUser(req).id, collegeId);
  res.status(204).end();
});
