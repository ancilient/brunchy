/**
 * One paid order → vendor marks ready → print student notification inbox.
 * Run from repo root after API is up:
 *   node notifications/scripts/walkthrough.mjs
 */
const API = process.env.API_URL || 'http://localhost:4000/api/v1';

async function post(path, body, token) {
  const r = await fetch(`${API}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body ?? {}),
  });
  const text = await r.text();
  let json = {};
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    json = { raw: text };
  }
  if (!r.ok) throw new Error(`${path} ${r.status}: ${JSON.stringify(json)}`);
  return json;
}

async function patch(path, body, token) {
  const r = await fetch(`${API}${path}`, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
  const json = await r.json();
  if (!r.ok) throw new Error(`${path} ${r.status}: ${JSON.stringify(json)}`);
  return json;
}

async function get(path, token) {
  const r = await fetch(`${API}${path}`, { headers: { authorization: `Bearer ${token}` } });
  const json = await r.json();
  if (!r.ok) throw new Error(`${path} ${r.status}: ${JSON.stringify(json)}`);
  return json;
}

async function main() {
  console.log('API:', API);
  const health = await fetch(`${API}/health`);
  if (!health.ok) throw new Error('API not reachable — start backend (npm run dev) and Docker MySQL/Redis');

  const student = await post('/auth/dev-login', { app: 'student' });
  const st = student.accessToken;
  console.log('Student:', student.user.name);

  const co = await post('/checkout', { canteenId: '1', items: [{ productId: '102', qty: 1 }], idempotencyKey: `walk-${Date.now()}` }, st);
  const orderId = co.order.id;
  const pay = await post(`/payments/mock/${orderId}/pay`, {}, st);
  if (pay.result !== 'paid') throw new Error('mock pay failed');
  const billId = co.order.bills?.[0]?.id ?? (await get(`/orders/${orderId}`, st)).order.bills[0].id;
  console.log('Paid order', orderId, 'bill', billId);

  const vendor = await post('/auth/dev-login', { app: 'vendor', stallId: 1 });
  const vt = vendor.accessToken;
  await patch(`/vendor/bills/${billId}/status`, { status: 'accepted' }, vt);
  await patch(`/vendor/bills/${billId}/status`, { status: 'preparing' }, vt);
  await patch(`/vendor/bills/${billId}/status`, { status: 'ready' }, vt);
  console.log('Vendor marked bill READY');

  const inbox = await get('/notifications/inbox', st);
  console.log('\n--- Student inbox ---');
  console.log('Unread:', inbox.unread);
  for (const item of inbox.items ?? []) {
    console.log(`• [${item.eventKey}] ${item.title}`);
    console.log(`  ${item.body}`);
  }
  if (!inbox.items?.length) {
    console.log('(empty — check NOTIFICATION_PHASE, migration 012, and server logs)');
    process.exit(1);
  }
  const ready = inbox.items.find((i) => i.eventKey === 'order.ready');
  if (ready) console.log('\n✓ order.ready notification is working (inbox).');
}

main().catch((e) => {
  console.error(e.message || e);
  process.exit(1);
});