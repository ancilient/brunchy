import type { Server as HttpServer } from 'node:http';
import { Server } from 'socket.io';
import { pool } from './db/pool.js';
import { logger } from './logger.js';
import { verifyAccessToken } from './middleware/auth.js';
import { loadBills, loadOrder } from './services/orders.js';
import { markUserPresent, onBillNew, onBillUpdated } from './notifications/notify.js';
import { clearUserPresent } from './notifications/presence.js';

/**
 * Live updates (build guide: push instead of polling).
 * Connect with socket.io-client: io(url, { auth: { token: accessToken } }).
 * Rooms: every user joins `user:{id}`; vendors also join `stall:{stallId}`.
 * Events:
 *   bill.new      (vendor)   a newly paid bill for this stall
 *   bill.updated  (vendor + student)  a bill changed status
 *   order.updated (student)  the order changed (paid, expired)
 */
let io: Server | null = null;

export function attachRealtime(server: HttpServer) {
  io = new Server(server, { cors: { origin: '*' } });
  io.use((socket, next) => {
    try {
      socket.data.user = verifyAccessToken(String(socket.handshake.auth?.token ?? ''));
      next();
    } catch {
      next(new Error('UNAUTHORIZED'));
    }
  });
  io.on('connection', (socket) => {
    const user = socket.data.user;
    socket.join(`user:${user.id}`);
    if (user.role === 'vendor' && user.stallId) socket.join(`stall:${user.stallId}`);
    // Admin panel: admins see every bill, managers their canteen's.
    if (user.role === 'admin') socket.join('admin');
    if (user.role === 'manager' && user.canteenId) socket.join(`canteen:${user.canteenId}`);
    void markUserPresent(user.id);
    const heartbeat = setInterval(() => void markUserPresent(user.id), 60_000);
    socket.on('disconnect', () => {
      clearInterval(heartbeat);
      // The student app disconnects when it goes to the background. Once no connection is left, stop
      // treating the user as "in the app" so order alerts reach the phone at once (not up to 2 minutes later).
      const room = `user:${user.id}`;
      void io
        ?.in(room)
        .fetchSockets()
        .then((left) => (left.length ? undefined : clearUserPresent(user.id)))
        .catch((err) => logger.warn({ err }, 'presence clear failed'));
    });
  });
  return io;
}

export function closeRealtime() {
  io?.close();
  io = null;
}

export interface PublishBillsMeta {
  previousStatusByBillId?: Record<number, string>;
}

/** Sends the latest state of these bills to their stall and their student. Call after the transaction commits. */
export async function publishBills(billIds: number[], event: 'bill.new' | 'bill.updated', meta?: PublishBillsMeta) {
  if (!billIds.length) return;
  try {
    const bills = await loadBills(pool, 'so.stall_order_id IN (?)', [billIds]);
    if (io) {
      for (const { userId, ...bill } of bills) {
        io.to(`stall:${bill.stallId}`).emit(event, bill);
        io.to(`user:${userId}`).emit('bill.updated', bill);
        io.to('admin').to(`canteen:${bill.canteenId}`).emit(event, { id: bill.id }); // the panel re-fetches
      }
    }
    for (const bill of bills) {
      if (event === 'bill.new') await onBillNew(bill);
      else {
        const prev = meta?.previousStatusByBillId?.[Number(bill.id)];
        await onBillUpdated(bill, prev);
      }
    }
  } catch (err) {
    logger.error({ err }, 'publishBills failed');
  }
}

/**
 * A batch closed for review (batch.ready) or changed (batch.updated): the stall's phones refetch GET /vendor/batches.
 * Call after the transaction commits.
 */
export async function publishBatch(batchId: number, event: 'batch.ready' | 'batch.updated') {
  if (!io) return;
  try {
    const [b] = await pool.query<import('mysql2/promise').RowDataPacket[]>('SELECT stall_id FROM batches WHERE batch_id = ?', [batchId]);
    if (b[0]) io.to(`stall:${b[0].stall_id}`).emit(event, { id: String(batchId) });
  } catch (err) {
    logger.error({ err }, 'publishBatch failed');
  }
}

export async function publishOrder(orderId: number) {
  if (!io) return;
  try {
    const order = await loadOrder(pool, orderId);
    if (order) io.to(`user:${order.userId}`).emit('order.updated', order);
  } catch (err) {
    logger.error({ err }, 'publishOrder failed');
  }
}
