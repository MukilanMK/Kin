import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcrypt';
import app from '../app.js';
import User from '../models/User.js';
import House from '../models/House.js';
import Notification from '../models/Notification.js';
import { setupTestDb, clearTestDb, teardownTestDb } from './setup.js';
import { toMinor, fromMinor, convertMinor, formatMoney, distributeMinor } from '../utils/money.js';
import { can } from '../utils/permissions.js';
import { notify } from '../services/notificationService.js';
import { createSafeJob } from '../cron/runner.js';
import { migrateCurrency } from '../scripts/migrate-currency.js';

const VALID_PNG_BUFFER = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
]);

async function createUserAndLogin({ name, username, email, password = 'password123', preferredCurrency }) {
  const passwordHash = await bcrypt.hash(password, 10);
  const user = await User.create({
    name,
    username,
    email,
    passwordHash,
    dob: new Date('1998-05-10'),
    age: 27,
    gender: 'Other',
  });

  const loginRes = await request(app)
    .post('/api/auth/login')
    .send({ email, password, ...(preferredCurrency ? { preferredCurrency } : {}) });

  return { user, token: loginRes.body.token, loginBody: loginRes.body };
}

async function createHouseFor(adminUser, houseName = 'House A') {
  const house = await House.create({
    houseName,
    address: '10 Test Street',
    uniqueCode: Math.random().toString(36).slice(2, 8).toUpperCase(),
    adminId: adminUser._id,
    members: [adminUser._id],
  });
  await User.findByIdAndUpdate(adminUser._id, { houseId: house._id, role: 'Admin' });
  return house;
}

describe('Phase 0 — Foundation', () => {
  beforeAll(async () => {
    await setupTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
  });

  afterAll(async () => {
    await teardownTestDb();
  });

  describe('Money & Currency', () => {
    it('handles integer minor units, zero-decimal JPY, conversion, and deterministic distribution', () => {
      expect(toMinor(125.5, 'INR')).toBe(12550);
      expect(fromMinor(12550, 'INR')).toBe(125.5);
      expect(toMinor(1500, 'JPY')).toBe(1500);
      expect(formatMoney(1500, 'JPY')).toContain('1,500');
      expect(formatMoney(10000, 'USD', { approx: true })).toContain('approx.');
      expect(convertMinor(8400, 'INR', 'USD', 1 / 84)).toBe(100);

      const shares = distributeMinor(100, 3);
      expect(shares).toEqual([34, 33, 33]);
      expect(shares.reduce((a, b) => a + b, 0)).toBe(100);
    });

    it('returns FX rates with fallback; register saves currency, login never changes it, PATCH updates it, unsupported code rejected', async () => {
      const ratesRes = await request(app).get('/api/currency/rates');
      expect(ratesRes.status).toBe(200);
      expect(ratesRes.body.rates.INR).toBeGreaterThan(0);
      expect(ratesRes.body.currencies.length).toBeGreaterThanOrEqual(12);

      // 1. Register with USD — stored on the user
      const passwordHash = await bcrypt.hash('password123', 10);
      await User.create({
        name: 'Asha', username: 'asha1', email: 'asha@example.com',
        passwordHash, dob: new Date('1998-05-10'), age: 27, gender: 'Other',
      });
      const regRes = await request(app)
        .post('/api/auth/register')
        .send({
          name: 'Asha2', username: 'asha2', email: 'asha2@example.com',
          password: 'password123', dob: '1998-05-10', age: 27, gender: 'Other',
          preferredCurrency: 'USD',
        });
      expect(regRes.status).toBe(201);

      // Login and confirm USD is returned
      const loginRes = await request(app)
        .post('/api/auth/login')
        .send({ email: 'asha2@example.com', password: 'password123' });
      expect(loginRes.status).toBe(200);
      expect(loginRes.body.user.preferredCurrency).toBe('USD');
      const token = loginRes.body.token;

      // 2. Login with preferredCurrency in the body does NOT change stored currency
      const loginWithCurrency = await request(app)
        .post('/api/auth/login')
        .send({ email: 'asha2@example.com', password: 'password123', preferredCurrency: 'JPY' });
      expect(loginWithCurrency.status).toBe(200);
      // Still USD — login body currency is ignored
      expect(loginWithCurrency.body.user.preferredCurrency).toBe('USD');
      // Verify DB was not mutated
      const dbUser = await User.findOne({ email: 'asha2@example.com' });
      expect(dbUser.preferredCurrency).toBe('USD');

      // 3. PATCH /api/currency/preference changes it correctly
      const patchRes = await request(app)
        .patch('/api/currency/preference')
        .set('Authorization', `Bearer ${token}`)
        .send({ preferredCurrency: 'JPY' });
      expect(patchRes.status).toBe(200);
      expect(patchRes.body.preferredCurrency).toBe('JPY');

      // 4. Unsupported code is rejected by PATCH
      const badRes = await request(app)
        .patch('/api/currency/preference')
        .set('Authorization', `Bearer ${token}`)
        .send({ preferredCurrency: 'ZZZ' });
      expect(badRes.status).toBe(400);

      // 5. Register with unsupported code falls back to INR
      const regFallback = await request(app)
        .post('/api/auth/register')
        .send({
          name: 'Fallback', username: 'fallback1', email: 'fallback@example.com',
          password: 'password123', dob: '1998-05-10', age: 27, gender: 'Other',
          preferredCurrency: 'XXX',
        });
      expect(regFallback.status).toBe(201);
      const fallbackLogin = await request(app)
        .post('/api/auth/login')
        .send({ email: 'fallback@example.com', password: 'password123' });
      expect(fallbackLogin.body.user.preferredCurrency).toBe('INR');
    });

    it('runs migrateCurrency idempotently', async () => {
      const passwordHash = await bcrypt.hash('password123', 10);
      const u = await User.create({
        name: 'Legacy',
        username: 'legacy1',
        email: 'legacy@example.com',
        passwordHash,
        dob: new Date('1995-01-01'),
        age: 30,
        gender: 'Other',
      });
      await User.updateOne({ _id: u._id }, { $unset: { preferredCurrency: '' } });

      const first = await migrateCurrency();
      expect(first.usersModified).toBe(1);
      const second = await migrateCurrency();
      expect(second.usersModified).toBe(0);
    });
  });

  describe('Permissions Matrix', () => {
    it('enforces guest read-only except comments and reactions', () => {
      expect(can('guest', 'house:read')).toBe(true);
      expect(can('guest', 'comment:create')).toBe(true);
      expect(can('guest', 'reaction:toggle')).toBe(true);
      expect(can({ _id: 'u1', role: 'guest' }, 'comment:delete', { resourceOwnerId: 'u1' })).toBe(true);
      expect(can({ _id: 'u1', role: 'guest' }, 'comment:delete', { resourceOwnerId: 'u2' })).toBe(false);
      expect(can('guest', 'expense:create')).toBe(false);
      expect(can('member', 'expense:create')).toBe(true);
      expect(can('member', 'house:manage')).toBe(false);
      expect(can('admin', 'house:manage')).toBe(true);
    });
  });

  describe('Notifications & Cron Runner', () => {
    it('dedupes by dedupeKey, never notifies actor, respects away mode, and isolates per user', async () => {
      const a = await createUserAndLogin({ name: 'Actor', username: 'actor1', email: 'actor@example.com' });
      const b = await createUserAndLogin({ name: 'Bob', username: 'bob1', email: 'bob@example.com' });
      const awayUser = await createUserAndLogin({ name: 'Away', username: 'away1', email: 'away@example.com' });

      const now = Date.now();
      await User.updateOne(
        { _id: awayUser.user._id },
        { $set: { awayPeriods: [{ from: new Date(now - 3600_000), to: new Date(now + 3600_000) }] } },
        { strict: false }
      );

      const first = await notify([a.user._id, b.user._id, awayUser.user._id], {
        actorId: a.user._id,
        type: 'task_due_soon',
        title: 'Dishes due soon',
        body: 'Due in 1 hour',
        link: { route: '/tasks', entityType: 'task', entityId: 't1' },
        dedupeKey: 'task_due_soon:t1:1h',
      });
      expect(first.created).toBe(1); // actor excluded, awayUser skipped
      expect(first.skippedAway).toBe(1);

      // Repeat with same dedupeKey must not create duplicate
      const second = await notify([b.user._id], {
        actorId: a.user._id,
        type: 'task_due_soon',
        title: 'Dishes due soon',
        dedupeKey: 'task_due_soon:t1:1h',
      });
      expect(second.created).toBe(0);

      // Check unread count + list + read + isolation
      const countRes = await request(app)
        .get('/api/notifications/unread-count')
        .set('Authorization', `Bearer ${b.token}`);
      expect(countRes.status).toBe(200);
      expect(countRes.body.count).toBe(1);

      const listRes = await request(app)
        .get('/api/notifications?status=unread')
        .set('Authorization', `Bearer ${b.token}`);
      expect(listRes.status).toBe(200);
      expect(listRes.body.items).toHaveLength(1);
      const notifId = listRes.body.items[0]._id;

      // User A cannot touch Bob's notification
      const crossRead = await request(app)
        .patch(`/api/notifications/${notifId}/read`)
        .set('Authorization', `Bearer ${a.token}`);
      expect(crossRead.status).toBe(404);

      const markRead = await request(app)
        .patch(`/api/notifications/${notifId}/read`)
        .set('Authorization', `Bearer ${b.token}`);
      expect(markRead.status).toBe(200);
      expect(markRead.body.readAt).toBeTruthy();

      const delRes = await request(app)
        .delete(`/api/notifications/${notifId}`)
        .set('Authorization', `Bearer ${b.token}`);
      expect(delRes.status).toBe(200);
      expect(await Notification.countDocuments({})).toBe(0);
    });

    it('prevents parallel cron overlap and catches errors safely', async () => {
      let release;
      const blocker = new Promise((r) => { release = r; });
      const job = createSafeJob('test-lock', async () => {
        await blocker;
        return 'done';
      });

      const p1 = job();
      const p2 = await job();
      expect(p2.skipped).toBe(true);
      release();
      const r1 = await p1;
      expect(r1.ok).toBe(true);

      const failingJob = createSafeJob('test-fail', async () => {
        throw new Error('boom');
      });
      const failed = await failingJob();
      expect(failed.ok).toBe(false);
    });
  });

  describe('Cross-house isolation, Uploads, Comments, Reactions, Activity', () => {
    it('enforces house membership on uploads, comments, reactions, and activity', async () => {
      const a = await createUserAndLogin({ name: 'Alice', username: 'alice1', email: 'alice@example.com' });
      const b = await createUserAndLogin({ name: 'Bob', username: 'bob2', email: 'bob2@example.com' });
      const c = await createUserAndLogin({ name: 'Cara', username: 'cara1', email: 'cara@example.com' });

      const houseA = await createHouseFor(a.user, 'House Alpha');
      const houseB = await createHouseFor(b.user, 'House Beta');

      // Add Cara as member of House A
      await House.findByIdAndUpdate(houseA._id, { $push: { members: c.user._id } });

      // Upload valid PNG to House A
      const uploadRes = await request(app)
        .post(`/api/houses/${houseA._id}/uploads`)
        .set('Authorization', `Bearer ${a.token}`)
        .attach('file', VALID_PNG_BUFFER, { filename: 'proof.png', contentType: 'image/png' });
      expect(uploadRes.status).toBe(201);
      const uploadId = uploadRes.body._id;

      // Member of House A can fetch the file
      const getOk = await request(app)
        .get(`/api/uploads/${uploadId}`)
        .set('Authorization', `Bearer ${c.token}`);
      expect(getOk.status).toBe(200);
      expect(getOk.headers['content-type']).toBe('image/png');

      // User from House B CANNOT upload to House A or download House A's upload
      const crossUpload = await request(app)
        .post(`/api/houses/${houseA._id}/uploads`)
        .set('Authorization', `Bearer ${b.token}`)
        .attach('file', VALID_PNG_BUFFER, { filename: 'hack.png', contentType: 'image/png' });
      expect(crossUpload.status).toBe(403);

      const crossDownload = await request(app)
        .get(`/api/uploads/${uploadId}`)
        .set('Authorization', `Bearer ${b.token}`);
      expect(crossDownload.status).toBe(403);

      // Rejects spoofed file content
      const spoofed = await request(app)
        .post(`/api/houses/${houseA._id}/uploads`)
        .set('Authorization', `Bearer ${a.token}`)
        .attach('file', Buffer.from('<script>alert(1)</script>'), { filename: 'evil.png', contentType: 'image/png' });
      expect(spoofed.status).toBe(400);

      // Comments + @mention notification + activity log
      const commentRes = await request(app)
        .post(`/api/houses/${houseA._id}/comments`)
        .set('Authorization', `Bearer ${a.token}`)
        .send({
          entityType: 'task',
          entityId: 'sample-task-1',
          body: 'Hey @Cara please check this',
          mentions: [c.user._id, b.user._id], // b is outside houseA and should be ignored
        });
      expect(commentRes.status).toBe(201);

      const caraUnread = await request(app)
        .get('/api/notifications/unread-count')
        .set('Authorization', `Bearer ${c.token}`);
      expect(caraUnread.body.count).toBe(1);

      const bobUnread = await request(app)
        .get('/api/notifications/unread-count')
        .set('Authorization', `Bearer ${b.token}`);
      expect(bobUnread.body.count).toBe(0);

      // Reactions toggle
      const react1 = await request(app)
        .post(`/api/houses/${houseA._id}/reactions/toggle`)
        .set('Authorization', `Bearer ${c.token}`)
        .send({ entityType: 'task', entityId: 'sample-task-1', emoji: '👍' });
      expect(react1.status).toBe(200);
      expect(react1.body.action).toBe('added');
      expect(react1.body.reactions[0].count).toBe(1);

      // Cross-house access on comments, reactions, activity all return 403
      const crossComment = await request(app)
        .get(`/api/houses/${houseA._id}/comments?entityType=task&entityId=sample-task-1`)
        .set('Authorization', `Bearer ${b.token}`);
      expect(crossComment.status).toBe(403);

      const crossReaction = await request(app)
        .post(`/api/houses/${houseA._id}/reactions/toggle`)
        .set('Authorization', `Bearer ${b.token}`)
        .send({ entityType: 'task', entityId: 'sample-task-1', emoji: '👍' });
      expect(crossReaction.status).toBe(403);

      const crossActivity = await request(app)
        .get(`/api/houses/${houseA._id}/activity`)
        .set('Authorization', `Bearer ${b.token}`);
      expect(crossActivity.status).toBe(403);

      const actRes = await request(app)
        .get(`/api/houses/${houseA._id}/activity`)
        .set('Authorization', `Bearer ${a.token}`);
      expect(actRes.status).toBe(200);
      expect(actRes.body.items.length).toBeGreaterThanOrEqual(1);

      // House B's own empty activity is accessible to House B
      const houseBAct = await request(app)
        .get(`/api/houses/${houseB._id}/activity`)
        .set('Authorization', `Bearer ${b.token}`);
      expect(houseBAct.status).toBe(200);
      expect(houseBAct.body.items).toHaveLength(0);
    });
  });
});
