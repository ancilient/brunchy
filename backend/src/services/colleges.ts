import { type Db, exec, one, pool, rows } from '../db/pool.js';
import { notFound } from '../errors.js';

interface CollegeRow {
  college_id: number;
  college_name: string;
  city: string;
  latitude: number | null;
  longitude: number | null;
  canteen_count: number;
  distance_m: number | null;
}

export interface Position {
  lat: number;
  lng: number;
}

const serializeCollege = (c: CollegeRow) => ({
  id: String(c.college_id),
  name: c.college_name,
  city: c.city,
  latitude: c.latitude,
  longitude: c.longitude,
  canteenCount: Number(c.canteen_count),
  distanceMeters: c.distance_m === null ? null : Math.round(c.distance_m),
});

/**
 * Colleges that have at least one canteen students can see. With a position they come nearest first, so the app can
 * suggest the top one; without, by name. `search` matches the name or the city.
 */
export async function listColleges(opts: { search?: string; near?: Position } = {}) {
  const params: unknown[] = [];
  let distance = 'NULL';
  if (opts.near) {
    // ST_Distance_Sphere takes POINT(longitude, latitude) and answers in metres.
    distance = 'ST_Distance_Sphere(POINT(c.longitude, c.latitude), POINT(?, ?))';
    params.push(opts.near.lng, opts.near.lat);
  }
  let where = 'c.is_active = TRUE';
  if (opts.search) {
    where += ' AND (c.college_name LIKE ? OR c.city LIKE ?)';
    const like = `%${opts.search.replace(/[\\%_]/g, '\\$&')}%`;
    params.push(like, like);
  }
  const list = await rows<CollegeRow>(
    pool,
    `SELECT c.college_id, c.college_name, c.city, c.latitude, c.longitude,
            COUNT(k.canteen_id) AS canteen_count, ${distance} AS distance_m
       FROM colleges c
       JOIN canteens k ON k.college_id = c.college_id AND k.is_active = TRUE AND k.hidden = FALSE
      WHERE ${where}
      GROUP BY c.college_id
      ORDER BY ${opts.near ? 'distance_m IS NULL, distance_m' : 'c.college_name'}
      LIMIT 50`,
    params,
  );
  return { colleges: list.map(serializeCollege) };
}

/** The college whose email domain matches this address, if any (sathyabama.ac.in for name@sathyabama.ac.in). */
export async function collegeIdForEmail(db: Db, email: string | null) {
  const domain = email?.split('@')[1]?.toLowerCase();
  if (!domain) return null;
  const row = await one<{ college_id: number }>(db, 'SELECT college_id FROM colleges WHERE email_domain = ? AND is_active = TRUE', [domain]);
  return row?.college_id ?? null;
}

export async function setStudentCollege(userId: number, collegeId: number) {
  const college = await one(pool, 'SELECT college_id FROM colleges WHERE college_id = ? AND is_active = TRUE', [collegeId]);
  if (!college) throw notFound('COLLEGE_NOT_FOUND', 'College not found');
  await exec(pool, 'UPDATE users SET college_id = ? WHERE user_id = ?', [collegeId, userId]);
}
