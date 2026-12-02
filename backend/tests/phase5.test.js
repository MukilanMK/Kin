import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcrypt';
import app from '../app.js';
import User from '../models/User.js';
import House from '../models/House.js';
import Notification from '../models/Notification.js';
import { setupTestDb, clearTestDb, teardownTestDb } from './setup.js';
import { computeMeterHistory } from '../utils/meterMath.js';
import { signDocumentToken, verifyDocumentToken } from '../utils/signedUrl.js';
import { runHouseMgmtCron } from '../services/houseMgmtCronService.js';

const VALID_PDF_BUFFER = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF');

async function createUserAndLogin({ name, username, email, password = 'password123' }) {
  const passwordHash = await bcrypt.hash(password, 10);
  const user = await User.create({
    name,
    username,
    email,
    passwordHash,
    dob: new Date('1998-01-01'),
    age: 28,
    gender: 'Other',
  });
  const loginRes = await request(app).post('/api/auth/login').send({ email, password });
  return { user, token: loginRes.body.token };
}

async function createHouseWithMembers(adminUser, otherUsers = []) {
  const members = [adminUser._id, ...otherUsers.map((u) => u._id)];
  const memberRoles = [
    { userId: adminUser._id, role: 'admin' },
    ...otherUsers.map((u) => ({ userId: u._id, role: 'member' })),
  ];
  const house = await House.create({
    houseName: 'Mgmt House',
    address: '88 Vault Rd',
    uniqueCode: Math.random().toString(36).slice(2, 8).toUpperCase(),
    adminId: adminUser._id,
    members,
    memberRoles,
  });
  await User.findByIdAndUpdate(adminUser._id, { houseId: house._id, role: 'Admin' });
  for (const u of otherUsers) {
    await User.findByIdAndUpdate(u._id, { houseId: house._id, role: 'Member' });
  }
  return house;
}

describe('Phase 5 — House management', () => {
  beforeAll(async () => {
    await setupTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
  });

  afterAll(async () => {
    await teardownTestDb();
  });

  it('computes utility meter consumption, cost, resets, and MoM change', () => {
    const out = computeMeterHistory(
      [
        { _id: '1', date: '2026-01-01', value: 100 },
        { _id: '2', date: '2026-02-01', value: 200 },
        { _id: '3', date: '2026-03-01', value: 350 },
      ],
      800
    );
    expect(out.history.map((h) => h.consumption)).toEqual([0, 100, 150]);
    expect(out.latestReading.estimatedCostMinor).toBe(120000);
    expect(out.momChangePct).toBe(50);
  });

  it('enforces document visibility rules, signed URL expiry, and cross-house isolation', async () => {
    const admin = await createUserAndLogin({ name: 'Alice', username: 'al_p5', email: 'alp5@test.com' });
    const member = await createUserAndLogin({ name: 'Bob', username: 'bo_p5', email: 'bop5@test.com' });
    const eve = await createUserAndLogin({ name: 'Eve', username: 'ev_p5', email: 'evp5@test.com' });

    const houseA = await createHouseWithMembers(admin.user, [member.user]);
    await createHouseWithMembers(eve.user, []);

    const up = await request(app)
      .post(`/api/houses/${houseA._id}/uploads`)
      .set('Authorization', `Bearer ${admin.token}`)
      .attach('file', VALID_PDF_BUFFER, { filename: 'lease.pdf', contentType: 'application/pdf' });
    expect(up.status).toBe(201);

    // Admin-only document
    const adminDoc = await request(app)
      .post(`/api/houses/${houseA._id}/documents`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        title: 'Owner Tax ID',
        category: 'id_doc',
        visibility: 'admins',
        uploadId: up.body._id,
      });
    expect(adminDoc.status).toBe(201);

    // Regular member does NOT see admin-only doc in list and gets 403 on download-token
    const memberList = await request(app)
      .get(`/api/houses/${houseA._id}/documents`)
      .set('Authorization', `Bearer ${member.token}`);
    expect(memberList.status).toBe(200);
    expect(memberList.body.documents).toHaveLength(0);

    const memberTok = await request(app)
      .get(`/api/houses/${houseA._id}/documents/${adminDoc.body._id}/download-token`)
      .set('Authorization', `Bearer ${member.token}`);
    expect(memberTok.status).toBe(403);

    // Admin gets signed URL and downloads PDF
    const adminTok = await request(app)
      .get(`/api/houses/${houseA._id}/documents/${adminDoc.body._id}/download-token`)
      .set('Authorization', `Bearer ${admin.token}`);
    expect(adminTok.status).toBe(200);

    const fileRes = await request(app).get(adminTok.body.url);
    expect(fileRes.status).toBe(200);
    expect(fileRes.headers['content-type']).toBe('application/pdf');

    // Expired signed token rejected (401)
    const expiredToken = signDocumentToken({
      docId: adminDoc.body._id,
      houseId: houseA._id,
      userId: admin.user._id,
      ttlSeconds: -10,
    });
    expect(verifyDocumentToken(expiredToken).reason).toBe('expired');
    const expRes = await request(app)
      .get(`/api/houses/${houseA._id}/documents/${adminDoc.body._id}/file?token=${encodeURIComponent(expiredToken)}`);
    expect(expRes.status).toBe(401);

    // Cross-house blocked
    expect((await request(app).get(`/api/houses/${houseA._id}/documents`).set('Authorization', `Bearer ${eve.token}`)).status).toBe(403);
    expect((await request(app).get(`/api/houses/${houseA._id}/maintenance`).set('Authorization', `Bearer ${eve.token}`)).status).toBe(403);
    expect((await request(app).get(`/api/houses/${houseA._id}/assets`).set('Authorization', `Bearer ${eve.token}`)).status).toBe(403);
    expect((await request(app).get(`/api/houses/${houseA._id}/meters`).set('Authorization', `Bearer ${eve.token}`)).status).toBe(403);
  });

  it('dedupes warranty (30d/7d) and service reminders and tracks maintenance + meters', async () => {
    const admin = await createUserAndLogin({ name: 'Alice', username: 'al_m5', email: 'alm5@test.com' });
    const houseA = await createHouseWithMembers(admin.user, []);

    const in5Days = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString();
    const in2Days = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString();

    const assetRes = await request(app)
      .post(`/api/houses/${houseA._id}/assets`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ name: 'Fridge', category: 'appliance', room: 'kitchen', warrantyExpiry: in5Days });
    expect(assetRes.status).toBe(201);

    const svcRes = await request(app)
      .post(`/api/houses/${houseA._id}/maintenance/services`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ title: 'AC Servicing', intervalDays: 180, nextDueDate: in2Days });
    expect(svcRes.status).toBe(201);

    // Run cron twice -> warranty triggers 30d & 7d once each (2), service triggers once (1)
    await runHouseMgmtCron();
    expect(await Notification.countDocuments({ userId: admin.user._id, type: 'warranty_expiring' })).toBe(2);
    expect(await Notification.countDocuments({ userId: admin.user._id, type: 'service_due' })).toBe(1);

    await runHouseMgmtCron();
    expect(await Notification.countDocuments({ userId: admin.user._id, type: 'warranty_expiring' })).toBe(2);
    expect(await Notification.countDocuments({ userId: admin.user._id, type: 'service_due' })).toBe(1);

    // Complete service advances nextDueDate
    const compRes = await request(app)
      .post(`/api/houses/${houseA._id}/maintenance/services/${svcRes.body._id}/complete`)
      .set('Authorization', `Bearer ${admin.token}`);
    expect(compRes.status).toBe(200);
    expect(new Date(compRes.body.nextDueDate).getTime()).toBeGreaterThan(Date.now() + 100 * 24 * 3600_000);

    // Meter + readings via API
    const mRes = await request(app)
      .post(`/api/houses/${houseA._id}/meters`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ name: 'EB Meter', type: 'electricity', unit: 'kWh', rateMinorPerUnit: 700 });
    expect(mRes.status).toBe(201);

    await request(app)
      .post(`/api/houses/${houseA._id}/meters/${mRes.body._id}/readings`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ value: 1000, date: '2026-01-01' });

    const r2 = await request(app)
      .post(`/api/houses/${houseA._id}/meters/${mRes.body._id}/readings`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ value: 1120, date: '2026-02-01' });
    expect(r2.status).toBe(201);
    expect(r2.body.latestReading.consumption).toBe(120);
    expect(r2.body.latestReading.estimatedCostMinor).toBe(84000);
  });
});
