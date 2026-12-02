import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcrypt';
import app from '../app.js';
import User from '../models/User.js';
import House from '../models/House.js';
import Community from '../models/Community.js';
import Notification from '../models/Notification.js';
import { setupTestDb, clearTestDb, teardownTestDb } from './setup.js';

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

async function createHouseWithMembers(adminUser, otherUsers = [], houseName = 'House') {
  const members = [adminUser._id, ...otherUsers.map((u) => u._id)];
  const memberRoles = [
    { userId: adminUser._id, role: 'admin' },
    ...otherUsers.map((u) => ({ userId: u._id, role: 'member' })),
  ];
  const house = await House.create({
    houseName,
    address: '1 Colony Rd',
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

describe('Phase 6 — Colony and community', () => {
  beforeAll(async () => {
    await setupTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
  });

  afterAll(async () => {
    await teardownTestDb();
  });

  it('enforces colony membership, rep/admin permissions, one-vote-per-house, expense splits, marketplace, events, and complaints', async () => {
    const colAdmin = await createUserAndLogin({ name: 'ColAdmin', username: 'ca6', email: 'ca6@test.com' });
    const h2Admin = await createUserAndLogin({ name: 'H2Admin', username: 'h2a6', email: 'h2a6@test.com' });
    const h2Member = await createUserAndLogin({ name: 'H2Member', username: 'h2m6', email: 'h2m6@test.com' });
    const outsider = await createUserAndLogin({ name: 'Outsider', username: 'out6', email: 'out6@test.com' });

    const house1 = await createHouseWithMembers(colAdmin.user, [], 'House One'); // 1 resident
    const house2 = await createHouseWithMembers(h2Admin.user, [h2Member.user], 'House Two'); // 2 residents
    const otherHouse = await createHouseWithMembers(outsider.user, [], 'Other House');

    const community = await Community.create({
      communityName: 'Oak Colony',
      address: 'Oak Ave',
      uniqueCode: 'OAK123',
      adminId: colAdmin.user._id,
      houses: [house1._id, house2._id],
    });
    await House.updateMany({ _id: { $in: [house1._id, house2._id] } }, { $set: { communityId: community._id } });

    // 1. Cross-colony isolation: outsider gets 403 on all colony routes
    for (const path of ['roles', 'shared-expenses', 'board', 'polls', 'marketplace', 'events', 'complaints']) {
      const r = await request(app)
        .get(`/api/community/${community._id}/${path}`)
        .set('Authorization', `Bearer ${outsider.token}`);
      expect(r.status).toBe(403);
    }

    // 2. Rep vs regular member rules
    // Regular member (h2Member) cannot post colony expense or announcement
    const memExp = await request(app)
      .post(`/api/community/${community._id}/shared-expenses`)
      .set('Authorization', `Bearer ${h2Member.token}`)
      .send({ title: 'Gate', amountMinor: 30000 });
    expect(memExp.status).toBe(403);

    const memBoard = await request(app)
      .post(`/api/community/${community._id}/board`)
      .set('Authorization', `Bearer ${h2Member.token}`)
      .send({ title: 'Official', message: 'Test' });
    expect(memBoard.status).toBe(403);

    // Colony admin posts announcement -> every member of every house notified
    const annRes = await request(app)
      .post(`/api/community/${community._id}/board`)
      .set('Authorization', `Bearer ${colAdmin.token}`)
      .send({ title: 'Water tank cleaning', message: 'Tomorrow 9 AM', pinned: true });
    expect(annRes.status).toBe(201);
    expect(await Notification.countDocuments({ userId: h2Member.user._id, type: 'colony_announcement' })).toBe(1);

    // 3. Colony expense split by number of residents (1 : 2 -> 10000 and 20000)
    const expRes = await request(app)
      .post(`/api/community/${community._id}/shared-expenses`)
      .set('Authorization', `Bearer ${colAdmin.token}`)
      .send({
        title: 'Guard Salary',
        amountMinor: 30000,
        paidByHouseId: String(house1._id),
        splitType: 'residents',
      });
    expect(expRes.status).toBe(201);

    const balRes = await request(app)
      .get(`/api/community/${community._id}/shared-expenses`)
      .set('Authorization', `Bearer ${h2Member.token}`);
    expect(balRes.status).toBe(200);
    expect(balRes.body.netBalances[String(house1._id)]).toBe(20000);
    expect(balRes.body.netBalances[String(house2._id)]).toBe(-20000);
    expect(balRes.body.simplifiedDebts).toEqual([
      { from: String(house2._id), to: String(house1._id), amountMinor: 20000 },
    ]);

    // 4. One-vote-per-house poll
    const pollRes = await request(app)
      .post(`/api/community/${community._id}/polls`)
      .set('Authorization', `Bearer ${colAdmin.token}`)
      .send({ question: 'New gate code?', options: ['Yes', 'No'], unitMode: 'house' });
    expect(pollRes.status).toBe(201);
    const pollId = pollRes.body._id;

    // Regular member blocked from casting house vote (403)
    const nonRepVote = await request(app)
      .post(`/api/community/${community._id}/polls/${pollId}/vote`)
      .set('Authorization', `Bearer ${h2Member.token}`)
      .send({ optionIndices: [0] });
    expect(nonRepVote.status).toBe(403);

    // Assign h2Member as house_rep for house2
    await request(app)
      .post(`/api/community/${community._id}/roles/reps`)
      .set('Authorization', `Bearer ${colAdmin.token}`)
      .send({ houseId: String(house2._id), userId: String(h2Member.user._id), action: 'add' });

    // h2Admin votes 0, then h2Member (now house_rep of same house2) changes vote to 1 -> totalVotes stays 1!
    await request(app)
      .post(`/api/community/${community._id}/polls/${pollId}/vote`)
      .set('Authorization', `Bearer ${h2Admin.token}`)
      .send({ optionIndices: [0] });
    const changedHouseVote = await request(app)
      .post(`/api/community/${community._id}/polls/${pollId}/vote`)
      .set('Authorization', `Bearer ${h2Member.token}`)
      .send({ optionIndices: [1] });
    expect(changedHouseVote.status).toBe(200);
    expect(changedHouseVote.body.totalVotes).toBe(1);
    expect(changedHouseVote.body.options[0].voteCount).toBe(0);
    expect(changedHouseVote.body.options[1].voteCount).toBe(1);

    // 5. Marketplace listing & request notification
    const mktRes = await request(app)
      .post(`/api/community/${community._id}/marketplace`)
      .set('Authorization', `Bearer ${h2Member.token}`)
      .send({ type: 'lend', title: 'Ladder', description: '6ft aluminum' });
    expect(mktRes.status).toBe(201);

    const reqRes = await request(app)
      .post(`/api/community/${community._id}/marketplace/${mktRes.body._id}/request`)
      .set('Authorization', `Bearer ${colAdmin.token}`)
      .send({ message: 'Can I borrow today?' });
    expect(reqRes.status).toBe(200);
    expect(reqRes.body.status).toBe('requested');
    expect(await Notification.countDocuments({ userId: h2Member.user._id, type: 'marketplace_request' })).toBe(1);

    // 6. Colony event appears as overlay on house calendar
    const now = new Date();
    const evRes = await request(app)
      .post(`/api/community/${community._id}/events`)
      .set('Authorization', `Bearer ${colAdmin.token}`)
      .send({ title: 'Diwali Meetup', startAt: now.toISOString(), location: 'Courtyard' });
    expect(evRes.status).toBe(201);

    const houseCal = await request(app)
      .get(`/api/houses/${house2._id}/events`)
      .set('Authorization', `Bearer ${h2Member.token}`);
    expect(houseCal.status).toBe(200);
    expect(houseCal.body.colonyEventOverlays.some((e) => e.title === 'Diwali Meetup')).toBe(true);

    // 7. Complaint status flow + complaint_update notification
    const compRes = await request(app)
      .post(`/api/community/${community._id}/complaints`)
      .set('Authorization', `Bearer ${h2Member.token}`)
      .send({ category: 'electricity', title: 'Streetlight out', description: 'Near gate 2' });
    expect(compRes.status).toBe(201);

    // Non-admin cannot change complaint status
    expect(
      (await request(app)
        .patch(`/api/community/${community._id}/complaints/${compRes.body._id}/status`)
        .set('Authorization', `Bearer ${h2Admin.token}`)
        .send({ status: 'resolved' })).status
    ).toBe(403);

    const updComp = await request(app)
      .patch(`/api/community/${community._id}/complaints/${compRes.body._id}/status`)
      .set('Authorization', `Bearer ${colAdmin.token}`)
      .send({ status: 'resolved', resolutionNote: 'Bulb replaced' });
    expect(updComp.status).toBe(200);
    expect(updComp.body.status).toBe('resolved');
    expect(await Notification.countDocuments({ userId: h2Member.user._id, type: 'complaint_update' })).toBe(1);

    // Keep otherHouse referenced cleanly
    expect(otherHouse._id).toBeTruthy();
  });
});
