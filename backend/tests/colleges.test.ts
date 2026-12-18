import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { exec, one, pool } from '../src/db/pool.js';
import { type GoogleIdentity, setGoogleVerifierForTests } from '../src/services/auth.js';
import { api, closeAll, createStudent, resetDb, startServer, studentToken, tokenFor } from './helpers.js';

/**
 * Screen 06: the student's college is picked from the login email, by distance or by search, and only its canteens
 * are listed. Mom's Kitchen addresses belong to one student each. Seed: college 1 (campus.example.edu, Bengaluru)
 * owns canteens 1 and 2; user 9 = admin.
 */
let server: Awaited<ReturnType<typeof startServer>>;
let client: ReturnType<typeof api>;

const identities: Record<string, GoogleIdentity> = {
  'token-campus-student': { sub: 'g-c1', email: 'ravi@campus.example.edu', emailVerified: true, name: 'Ravi' },
  'token-gmail-student': { sub: 'g-c2', email: 'meena@gmail.com', emailVerified: true, name: 'Meena' },
};
const google = (token: string) => client.post('/auth/google', { idToken: 'x'.repeat(20) + token, app: 'student' });
const admin = () => tokenFor({ id: 9, role: 'admin', stallId: null, canteenId: null });

const home = {
  label: 'hostel',
  house: 'Room 214, Hostel B',
  street: 'Rajiv Gandhi Salai',
  city: 'Chennai',
  pincode: '600119',
  latitude: 12.873,
  longitude: 80.2219,
};

beforeAll(async () => {
  await resetDb();
  server = await startServer();
  client = api(server.url);
});
beforeEach(() => {
  setGoogleVerifierForTests(async (idToken) => {
    const id = identities[idToken.replace(/^x+/, '')];
    if (!id) throw new Error('bad token');
    return id;
  });
});
afterAll(async () => {
  await server.close();
  await closeAll();
});

describe('finding the college', () => {
  it('picks the college from the login email domain', async () => {
    const r = await google('token-campus-student');
    expect(r.status).toBe(200);
    expect(r.body.user.collegeId).toBe('1');
  });

  it('leaves the college empty for an email no college owns', async () => {
    const r = await google('token-gmail-student');
    expect(r.status).toBe(200);
    expect(r.body.user.collegeId).toBeNull();
  });

  it('fills in the college on the next sign-in once the domain is added', async () => {
    await exec(pool, "UPDATE users SET college_id = NULL WHERE email = 'ravi@campus.example.edu'");
    const r = await google('token-campus-student');
    expect(r.body.user.collegeId).toBe('1');
  });

  it('lists colleges nearest first, with their canteen count', async () => {
    await exec(pool, "INSERT INTO colleges (college_name, city, latitude, longitude) VALUES ('Far College', 'Delhi', 28.6139, 77.209)");
    await exec(pool, "INSERT INTO canteens (canteen_name, college_id, opening_time, closing_time) VALUES ('Far Canteen', LAST_INSERT_ID(), '08:00', '18:00')");
    const r = await client.get('/colleges?lat=12.97&lng=77.59', studentToken());
    expect(r.status).toBe(200);
    expect(r.body.colleges.map((c: { city: string }) => c.city)).toEqual(['Bengaluru', 'Delhi']);
    expect(r.body.colleges[0]).toMatchObject({ id: '1', canteenCount: 2 });
    expect(r.body.colleges[0].distanceMeters).toBeLessThan(1000);
  });

  it('searches by name or city and hides colleges without visible canteens', async () => {
    expect((await client.get('/colleges?q=delhi', studentToken())).body.colleges).toHaveLength(1);
    await exec(pool, "INSERT INTO colleges (college_name) VALUES ('Empty College')");
    const names = (await client.get('/colleges?q=college', studentToken())).body.colleges.map((c: { name: string }) => c.name);
    expect(names).toEqual(['Far College']);
    expect((await client.get('/colleges?lat=12.97', studentToken())).status).toBe(400);
  });

  it('saves a chosen college and lists only its canteens', async () => {
    const id = await createStudent();
    const far = await one<{ college_id: number }>(pool, "SELECT college_id FROM colleges WHERE college_name = 'Far College'");
    expect((await client.put('/me/college', { collegeId: far!.college_id }, studentToken(id))).status).toBe(204);
    expect((await client.get('/me', studentToken(id))).body.user.collegeId).toBe(String(far!.college_id));
    expect((await client.put('/me/college', { collegeId: 9999 }, studentToken(id))).status).toBe(404);

    const canteens = (await client.get(`/canteens?collegeId=${far!.college_id}`, studentToken(id))).body.canteens;
    expect(canteens.map((c: { name: string }) => c.name)).toEqual(['Far Canteen']);
    expect((await client.get('/canteens', studentToken(id))).body.canteens).toHaveLength(3);
    expect((await client.get('/canteens?collegeId=abc', studentToken(id))).status).toBe(400);
  });

  it('lets the admin set a college email domain and location', async () => {
    const r = await client.patch('/admin/colleges/1', { emailDomain: 'Sathyabama.ac.in', city: 'Chennai', latitude: 12.873, longitude: 80.2219 }, admin());
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ emailDomain: 'sathyabama.ac.in', city: 'Chennai', latitude: 12.873 });
    const clash = await client.post('/admin/colleges', { name: 'Copy', emailDomain: 'sathyabama.ac.in' }, admin());
    expect(clash.status).toBe(409);
  });
});

describe("Mom's Kitchen addresses", () => {
  it('adds, edits, lists and deletes a saved address', async () => {
    const token = studentToken(await createStudent());
    const added = await client.post('/me/addresses', home, token);
    expect(added.status).toBe(201);
    const id = added.body.address.id;

    const edited = await client.patch(`/me/addresses/${id}`, { landmark: 'Near the main gate' }, token);
    expect(edited.body.address).toMatchObject({ label: 'hostel', landmark: 'Near the main gate' });
    expect((await client.get('/me/addresses', token)).body.addresses).toHaveLength(1);

    expect((await client.delete(`/me/addresses/${id}`, token)).status).toBe(204);
    expect((await client.get('/me/addresses', token)).body.addresses).toHaveLength(0);
  });

  it("keeps one student out of another student's addresses", async () => {
    const owner = studentToken(await createStudent());
    const other = studentToken(await createStudent());
    const id = (await client.post('/me/addresses', home, owner)).body.address.id;
    expect((await client.patch(`/me/addresses/${id}`, { house: 'Mine now' }, other)).status).toBe(404);
    expect((await client.delete(`/me/addresses/${id}`, other)).status).toBe(404);
  });

  it('checks the pincode and caps saved addresses at ten', async () => {
    const token = studentToken(await createStudent());
    expect((await client.post('/me/addresses', { ...home, pincode: '12345' }, token)).status).toBe(400);
    for (let i = 0; i < 10; i++) await client.post('/me/addresses', home, token);
    expect((await client.post('/me/addresses', home, token)).status).toBe(409);
  });

  it('removes saved addresses when the student deletes their account', async () => {
    const id = await createStudent();
    await client.post('/me/addresses', home, studentToken(id));
    expect((await client.delete('/me', studentToken(id))).status).toBe(200);
    const left = await one<{ n: number }>(pool, 'SELECT COUNT(*) AS n FROM user_addresses WHERE user_id = ?', [id]);
    expect(Number(left?.n)).toBe(0);
  });
});
