import { z } from 'zod';
import { exec, one, pool, rows, withTx } from '../db/pool.js';
import { conflict, notFound } from '../errors.js';

/** Enough for home, hostel, work and a few friends' places; keeps the picker short. */
const MAX_ADDRESSES = 10;

export const addressFields = z.object({
  label: z.enum(['home', 'hostel', 'work', 'other']).default('home'),
  house: z.string().trim().min(1).max(120),
  street: z.string().trim().min(3).max(200),
  landmark: z.string().trim().max(120).nullable().optional(),
  city: z.string().trim().min(2).max(80),
  pincode: z.string().regex(/^[1-9]\d{5}$/, 'Pincode is 6 digits'),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
});

type AddressInput = z.infer<typeof addressFields>;

interface AddressRow {
  address_id: number;
  label: AddressInput['label'];
  house: string;
  street: string;
  landmark: string | null;
  city: string;
  pincode: string;
  latitude: number;
  longitude: number;
}

const serializeAddress = (a: AddressRow) => ({
  id: String(a.address_id),
  label: a.label,
  house: a.house,
  street: a.street,
  landmark: a.landmark,
  city: a.city,
  pincode: a.pincode,
  latitude: Number(a.latitude),
  longitude: Number(a.longitude),
});

const columns = (b: Partial<AddressInput>) =>
  Object.entries(b).filter(([, v]) => v !== undefined) as [keyof AddressInput, unknown][];

export async function listAddresses(userId: number) {
  const list = await rows<AddressRow>(pool, 'SELECT * FROM user_addresses WHERE user_id = ? ORDER BY updated_at DESC', [userId]);
  return { addresses: list.map(serializeAddress) };
}

export async function addAddress(userId: number, b: AddressInput) {
  const id = await withTx(async (conn) => {
    // Lock the student's row so two quick saves can't both slip under the limit.
    await one(conn, 'SELECT user_id FROM users WHERE user_id = ? FOR UPDATE', [userId]);
    const count = await one<{ n: number }>(conn, 'SELECT COUNT(*) AS n FROM user_addresses WHERE user_id = ?', [userId]);
    if (Number(count?.n) >= MAX_ADDRESSES) throw conflict('TOO_MANY_ADDRESSES', `You can save up to ${MAX_ADDRESSES} addresses. Delete one first.`);
    const cols = columns(b);
    const r = await exec(
      conn,
      `INSERT INTO user_addresses (user_id, ${cols.map(([k]) => k).join(', ')}) VALUES (?, ${cols.map(() => '?').join(', ')})`,
      [userId, ...cols.map(([, v]) => v)],
    );
    return r.insertId;
  });
  return getAddress(userId, id);
}

export async function updateAddress(userId: number, addressId: number, b: Partial<AddressInput>) {
  const cols = columns(b);
  if (cols.length) {
    await exec(pool, `UPDATE user_addresses SET ${cols.map(([k]) => `${k} = ?`).join(', ')} WHERE address_id = ? AND user_id = ?`, [
      ...cols.map(([, v]) => v),
      addressId,
      userId,
    ]);
  }
  return getAddress(userId, addressId);
}

export async function deleteAddress(userId: number, addressId: number) {
  const r = await exec(pool, 'DELETE FROM user_addresses WHERE address_id = ? AND user_id = ?', [addressId, userId]);
  if (!r.affectedRows) throw notFound('ADDRESS_NOT_FOUND', 'Address not found');
}

async function getAddress(userId: number, addressId: number) {
  const row = await one<AddressRow>(pool, 'SELECT * FROM user_addresses WHERE address_id = ? AND user_id = ?', [addressId, userId]);
  if (!row) throw notFound('ADDRESS_NOT_FOUND', 'Address not found');
  return { address: serializeAddress(row) };
}
