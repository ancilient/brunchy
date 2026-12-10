import { redis } from '../../backend/src/redis.js';

const TTL_SEC = 120;

export async function markUserPresent(userId: number) {
  await redis.set(`notify:present:${userId}`, '1', 'EX', TTL_SEC);
}

export async function isUserPresent(userId: number) {
  return (await redis.get(`notify:present:${userId}`)) === '1';
}