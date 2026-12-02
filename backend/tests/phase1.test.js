import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcrypt';
import app from '../app.js';
import User from '../models/User.js';
import House from '../models/House.js';
import HouseInvite from '../models/HouseInvite.js';
import Notification from '../models/Notification.js';
import { setupTestDb, clearTestDb, teardownTestDb } from './setup.js';
import { filterNonAwayUsers, isUserAway } from '../utils/away.js';
import { notify } from '../services/notificationService.js';
import { migratePhase1 } from '../scripts/migrate-phase1.js';

const VALID_PNG_BUFFER = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
]);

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

async function createHouseFor(adminUser, houseName = 'House A') {
  const house = await House.create({
    houseName,
    address: '10 Test Lane',
    uniqueCode: Math.random().toString(36).slice(2, 8).toUpperCase(),
    adminId: adminUser._id,
    members: [adminUser._id],
    memberRoles: [{ userId: adminUser._id, role: 'admin' }],
  });
  await User.findByIdAndUpdate(adminUser._id, { houseId: house._id, role: 'Admin' });
  return house;
}

describe('Phase 1 — Access, roles, and presence', () => {
  beforeAll(async () => {
    await setupTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
  });

  afterAll(async () => {
    await teardownTestDb();
  });

  describe('Invite links, expiry, revoke, and maxUses', () => {
    it('hashes token in DB, allows public preview, joins as member, and enforces expiry/revoke/maxUses', async () => {
      const admin = await createUserAndLogin({ name: 'Admin', username: 'adm1', email: 'adm1@test.com' });
      const joiner1 = await createUserAndLogin({ name: 'Join1', username: 'j1', email: 'j1@test.com' });
      const joiner2 = await createUserAndLogin({ name: 'Join2', username: 'j2', email: 'j2@test.com' });
      const outsider = await createUserAndLogin({ name: 'Out', username: 'out1', email: 'out1@test.com' });

      const houseA = await createHouseFor(admin.user, 'Maple House');
      const houseB = await createHouseFor(outsider.user, 'Oak House');

      // Non-member cannot create invite for houseA
      const crossInvite = await request(app)
        .post(`/api/houses/${houseA._id}/invites`)
        .set('Authorization', `Bearer ${outsider.token}`)
        .send({ label: 'Sneaky' });
      expect(crossInvite.status).toBe(403);

      // Admin creates single-use invite
      const createRes = await request(app)
        .post(`/api/houses/${houseA._id}/invites`)
        .set('Authorization', `Bearer ${admin.token}`)
        .send({ label: 'Roommate', maxUses: 1, expiresInDays: 7 });
      expect(createRes.status).toBe(201);
      const rawToken = createRes.body.token;
      expect(rawToken).toBeTruthy();

      // DB stores tokenHash, never plaintext token
      const storedInvite = await HouseInvite.findById(createRes.body._id).lean();
      expect(storedInvite.tokenHash).toBeTruthy();
      expect(storedInvite.tokenHash).not.toBe(rawToken);

      // Public preview works without auth
      const previewRes = await request(app).get(`/api/invites/${rawToken}`);
      expect(previewRes.status).toBe(200);
      expect(previewRes.body.houseName).toBe('Maple House');
      expect(previewRes.body.memberCount).toBe(1);

      // Joiner1 accepts
      const accept1 = await request(app)
        .post(`/api/invites/${rawToken}/accept`)
        .set('Authorization', `Bearer ${joiner1.token}`);
      expect(accept1.status).toBe(200);
      expect(accept1.body.status).toBe('joined');

      // Admin received member_joined notification
      const adminNotifs = await Notification.find({ userId: admin.user._id, type: 'member_joined' });
      expect(adminNotifs).toHaveLength(1);

      // Max uses reached -> Joiner2 gets 410
      const accept2 = await request(app)
        .post(`/api/invites/${rawToken}/accept`)
        .set('Authorization', `Bearer ${joiner2.token}`);
      expect(accept2.status).toBe(410);

      // Member (joiner1) cannot create invite (admin only)
      const memberCreate = await request(app)
        .post(`/api/houses/${houseA._id}/invites`)
        .set('Authorization', `Bearer ${joiner1.token}`)
        .send({});
      expect(memberCreate.status).toBe(403);

      // Revoke test
      const inv2Res = await request(app)
        .post(`/api/houses/${houseA._id}/invites`)
        .set('Authorization', `Bearer ${admin.token}`)
        .send({});
      const tok2 = inv2Res.body.token;
      const revRes = await request(app)
        .delete(`/api/houses/${houseA._id}/invites/${inv2Res.body._id}`)
        .set('Authorization', `Bearer ${admin.token}`);
      expect(revRes.status).toBe(200);
      const revPreview = await request(app).get(`/api/invites/${tok2}`);
      expect(revPreview.status).toBe(410);

      // Expiry test
      const inv3Res = await request(app)
        .post(`/api/houses/${houseA._id}/invites`)
        .set('Authorization', `Bearer ${admin.token}`)
        .send({});
      await HouseInvite.findByIdAndUpdate(inv3Res.body._id, {
        $set: { expiresAt: new Date(Date.now() - 60_000) },
      });
      const expAccept = await request(app)
        .post(`/api/invites/${inv3Res.body.token}/accept`)
        .set('Authorization', `Bearer ${joiner2.token}`);
      expect(expAccept.status).toBe(410);

      // requireInviteApproval puts user into pendingMembers
      await request(app)
        .patch(`/api/houses/${houseB._id}/members/settings`)
        .set('Authorization', `Bearer ${outsider.token}`)
        .send({ requireInviteApproval: true });
      const invB = await request(app)
        .post(`/api/houses/${houseB._id}/invites`)
        .set('Authorization', `Bearer ${outsider.token}`)
        .send({});
      const pendingAccept = await request(app)
        .post(`/api/invites/${invB.body.token}/accept`)
        .set('Authorization', `Bearer ${joiner2.token}`);
      expect(pendingAccept.status).toBe(200);
      expect(pendingAccept.body.status).toBe('pending');
    });
  });

  describe('Roles, guest restrictions, last-admin protection, and ownership transfer', () => {
    it('enforces guest read-only + comment/react, last-admin guard, and cross-house isolation', async () => {
      const admin = await createUserAndLogin({ name: 'Alice', username: 'a_role', email: 'arole@test.com' });
      const bob = await createUserAndLogin({ name: 'Bob', username: 'b_role', email: 'brole@test.com' });
      const outsider = await createUserAndLogin({ name: 'Eve', username: 'e_role', email: 'erole@test.com' });

      const houseA = await createHouseFor(admin.user, 'Cedar House');
      await createHouseFor(outsider.user, 'Birch House');

      await House.findByIdAndUpdate(houseA._id, {
        $push: { members: bob.user._id, memberRoles: { userId: bob.user._id, role: 'member' } },
      });
      await User.findByIdAndUpdate(bob.user._id, { houseId: houseA._id });

      // Outsider blocked from reading members or changing roles
      const crossList = await request(app)
        .get(`/api/houses/${houseA._id}/members`)
        .set('Authorization', `Bearer ${outsider.token}`);
      expect(crossList.status).toBe(403);

      // Cannot demote or remove last admin
      const demoteSelf = await request(app)
        .patch(`/api/houses/${houseA._id}/members/${admin.user._id}/role`)
        .set('Authorization', `Bearer ${admin.token}`)
        .send({ role: 'member' });
      expect(demoteSelf.status).toBe(400);

      const removeSelf = await request(app)
        .delete(`/api/houses/${houseA._id}/members/${admin.user._id}`)
        .set('Authorization', `Bearer ${admin.token}`);
      expect(removeSelf.status).toBe(400);

      // Demote Bob to guest
      const guestRes = await request(app)
        .patch(`/api/houses/${houseA._id}/members/${bob.user._id}/role`)
        .set('Authorization', `Bearer ${admin.token}`)
        .send({ role: 'guest' });
      expect(guestRes.status).toBe(200);
      expect(guestRes.body.role).toBe('guest');

      // role_changed notification emitted for Bob
      const roleNotifs = await Notification.find({ userId: bob.user._id, type: 'role_changed' });
      expect(roleNotifs).toHaveLength(1);

      // Guest cannot upload files (403)
      const guestUpload = await request(app)
        .post(`/api/houses/${houseA._id}/uploads`)
        .set('Authorization', `Bearer ${bob.token}`)
        .attach('file', VALID_PNG_BUFFER, { filename: 'g.png', contentType: 'image/png' });
      expect(guestUpload.status).toBe(403);

      // Guest CAN comment and react
      const guestComment = await request(app)
        .post(`/api/houses/${houseA._id}/comments`)
        .set('Authorization', `Bearer ${bob.token}`)
        .send({ entityType: 'task', entityId: 't-guest', body: 'Looks good!' });
      expect(guestComment.status).toBe(201);

      const guestReact = await request(app)
        .post(`/api/houses/${houseA._id}/reactions/toggle`)
        .set('Authorization', `Bearer ${bob.token}`)
        .send({ entityType: 'task', entityId: 't-guest', emoji: '👍' });
      expect(guestReact.status).toBe(200);

      // Transfer ownership to Bob (keeping Alice as admin or member)
      const transferRes = await request(app)
        .post(`/api/houses/${houseA._id}/members/transfer-ownership`)
        .set('Authorization', `Bearer ${admin.token}`)
        .send({ newAdminId: String(bob.user._id), keepPreviousAsAdmin: false });
      expect(transferRes.status).toBe(200);

      // Now Bob (new owner) can remove Alice
      const removeAlice = await request(app)
        .delete(`/api/houses/${houseA._id}/members/${admin.user._id}`)
        .set('Authorization', `Bearer ${bob.token}`);
      expect(removeAlice.status).toBe(200);
    });
  });

  describe('Away mode & Phase 1 migration', () => {
    it('tracks away periods, blocks cross-house access, skips chore/task notifications, and migrates idempotently', async () => {
      const alice = await createUserAndLogin({ name: 'Alice', username: 'a_away', email: 'aaway@test.com' });
      const bob = await createUserAndLogin({ name: 'Bob', username: 'b_away', email: 'baway@test.com' });
      const outsider = await createUserAndLogin({ name: 'Out', username: 'o_away', email: 'oaway@test.com' });

      const houseA = await createHouseFor(alice.user, 'Away House');
      await createHouseFor(outsider.user, 'Other House');
      await House.findByIdAndUpdate(houseA._id, {
        $push: { members: bob.user._id, memberRoles: { userId: bob.user._id, role: 'member' } },
      });
      await User.findByIdAndUpdate(bob.user._id, { houseId: houseA._id });

      const yesterday = new Date(Date.now() - 86400_000).toISOString().slice(0, 10);
      const nextWeek = new Date(Date.now() + 7 * 86400_000).toISOString().slice(0, 10);

      // Invalid range rejected
      const badAway = await request(app)
        .post('/api/away')
        .set('Authorization', `Bearer ${bob.token}`)
        .send({ from: nextWeek, to: yesterday });
      expect(badAway.status).toBe(400);

      // Bob sets active away period
      const addAway = await request(app)
        .post('/api/away')
        .set('Authorization', `Bearer ${bob.token}`)
        .send({ from: yesterday, to: nextWeek, note: 'Visiting family' });
      expect(addAway.status).toBe(201);
      const periodId = addAway.body.period._id;

      // House A members see Bob is away; House B outsider gets 403
      const crossAway = await request(app)
        .get(`/api/houses/${houseA._id}/away`)
        .set('Authorization', `Bearer ${outsider.token}`);
      expect(crossAway.status).toBe(403);

      const houseAway = await request(app)
        .get(`/api/houses/${houseA._id}/away`)
        .set('Authorization', `Bearer ${alice.token}`);
      expect(houseAway.status).toBe(200);
      expect(houseAway.body.awayPeriods.some((p) => p.isActive && p.note === 'Visiting family')).toBe(true);

      // Away utilities + notification skip
      const freshBob = await User.findById(bob.user._id).lean();
      expect(isUserAway(freshBob)).toBe(true);
      expect(filterNonAwayUsers([alice.user, freshBob])).toHaveLength(1);

      const notifRes = await notify([bob.user._id], {
        houseId: houseA._id,
        actorId: alice.user._id,
        type: 'task_assigned',
        title: 'Clean kitchen',
      });
      expect(notifRes.created).toBe(0);
      expect(notifRes.skippedAway).toBe(1);

      // Delete away period
      const delAway = await request(app)
        .delete(`/api/away/${periodId}`)
        .set('Authorization', `Bearer ${bob.token}`);
      expect(delAway.status).toBe(200);
      expect(delAway.body.awayPeriods).toHaveLength(0);

      // Idempotent migration test
      await House.updateOne({ _id: houseA._id }, { $set: { memberRoles: [] } });
      const m1 = await migratePhase1();
      expect(m1.housesUpdated).toBe(1);
      const m2 = await migratePhase1();
      expect(m2.housesUpdated).toBe(0);
    });
  });
});
