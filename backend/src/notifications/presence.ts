import { redis } from '../redis.js';

const TTL_SEC = 120;

export async function markUserPresent(userId: number) {
  await redis.set(`notify:present:${userId}`, '1', 'EX', TTL_SEC);
}

/** The user's last live connection closed (app sent to the background or closed): alerts go to the phone again. */
export async function clearUserPresent(userId: number) {
  await redis.del(`notify:present:${userId}`);
}

export async function isUserPresent(userId: number) {
  return (await redis.get(`notify:present:${userId}`)) === '1';
}