import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcrypt';
import app from '../app.js';
import User from '../models/User.js';
import House from '../models/House.js';
import Notification from '../models/Notification.js';
import { setupTestDb, clearTestDb, teardownTestDb } from './setup.js';
import { runHouseMgmtCron } from '../services/houseMgmtCronService.js';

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

describe('Phase 5 — House management (maintenance & service reminders)', () => {
  beforeAll(async () => {
    await setupTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
  });

  afterAll(async () => {
    await teardownTestDb();
  });

  it('enforces cross-house isolation on maintenance routes', async () => {
    const admin = await createUserAndLogin({ name: 'Alice', username: 'al_p5', email: 'alp5@test.com' });
    const eve = await createUserAndLogin({ name: 'Eve', username: 'ev_p5', email: 'evp5@test.com' });

    const houseA = await createHouseWithMembers(admin.user, []);
    await createHouseWithMembers(eve.user, []);

    const ok = await request(app)
      .get(`/api/houses/${houseA._id}/maintenance`)
      .set('Authorization', `Bearer ${admin.token}`);
    expect(ok.status).toBe(200);

    const blocked = await request(app)
      .get(`/api/houses/${houseA._id}/maintenance`)
      .set('Authorization', `Bearer ${eve.token}`);
    expect(blocked.status).toBe(403);
  });

  it('dedupes service reminders and advances nextDueDate on completion', async () => {
    const admin = await createUserAndLogin({ name: 'Alice', username: 'al_m5', email: 'alm5@test.com' });
    const houseA = await createHouseWithMembers(admin.user, []);

    const in2Days = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString();

    const svcRes = await request(app)
      .post(`/api/houses/${houseA._id}/maintenance/services`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ title: 'AC Servicing', intervalDays: 180, nextDueDate: in2Days });
    expect(svcRes.status).toBe(201);

    // Run cron twice -> service triggers once
    await runHouseMgmtCron();
    expect(await Notification.countDocuments({ userId: admin.user._id, type: 'service_due' })).toBe(1);

    await runHouseMgmtCron();
    expect(await Notification.countDocuments({ userId: admin.user._id, type: 'service_due' })).toBe(1);

    // Complete service advances nextDueDate
    const compRes = await request(app)
      .post(`/api/houses/${houseA._id}/maintenance/services/${svcRes.body._id}/complete`)
      .set('Authorization', `Bearer ${admin.token}`);
    expect(compRes.status).toBe(200);
    expect(new Date(compRes.body.nextDueDate).getTime()).toBeGreaterThan(Date.now() + 100 * 24 * 3600_000);
  });
});
