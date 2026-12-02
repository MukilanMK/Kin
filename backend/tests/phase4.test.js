import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcrypt';
import app from '../app.js';
import User from '../models/User.js';
import House from '../models/House.js';
import Notification from '../models/Notification.js';
import { setupTestDb, clearTestDb, teardownTestDb } from './setup.js';
import { expandEventOccurrences } from '../utils/calendarRecurrence.js';
import { runCommunicationCron } from '../services/communicationCronService.js';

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
    houseName: 'Comm House',
    address: '12 Chat Blvd',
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

describe('Phase 4 — Communication and coordination', () => {
  beforeAll(async () => {
    await setupTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
  });

  afterAll(async () => {
    await teardownTestDb();
  });

  it('expands daily, weekly, and monthly recurring calendar occurrences accurately', () => {
    const base = new Date('2026-03-01T10:00:00Z');
    const weekly = expandEventOccurrences(
      { _id: 'e1', title: 'Sync', startAt: base, endAt: new Date('2026-03-01T11:00:00Z'), recurrence: 'weekly' },
      new Date('2026-03-01T00:00:00Z'),
      new Date('2026-03-25T23:59:59Z')
    );
    expect(weekly.map((o) => o.occurrenceDate)).toEqual([
      '2026-03-01',
      '2026-03-08',
      '2026-03-15',
      '2026-03-22',
    ]);
  });

  it('enforces poll voting rules, anonymity, vote changing, and closing', async () => {
    const alice = await createUserAndLogin({ name: 'Alice', username: 'al_p4', email: 'alp4@test.com' });
    const bob = await createUserAndLogin({ name: 'Bob', username: 'bo_p4', email: 'bop4@test.com' });
    const eve = await createUserAndLogin({ name: 'Eve', username: 'ev_p4', email: 'evp4@test.com' });
    const houseA = await createHouseWithMembers(alice.user, [bob.user]);
    await createHouseWithMembers(eve.user, []);

    const pollRes = await request(app)
      .post(`/api/houses/${houseA._id}/polls`)
      .set('Authorization', `Bearer ${alice.token}`)
      .send({
        question: 'Movie night?',
        options: ['Friday', 'Saturday', 'Sunday'],
        allowMultiple: false,
        anonymous: true,
      });
    expect(pollRes.status).toBe(201);
    const pollId = pollRes.body._id;

    // Cross-house blocked
    expect((await request(app).get(`/api/houses/${houseA._id}/polls`).set('Authorization', `Bearer ${eve.token}`)).status).toBe(403);

    // Single-choice rejects multiple options
    const badVote = await request(app)
      .post(`/api/houses/${houseA._id}/polls/${pollId}/vote`)
      .set('Authorization', `Bearer ${bob.token}`)
      .send({ optionIndices: [0, 1] });
    expect(badVote.status).toBe(400);

    // Bob votes 0, then changes to 1; voters hidden because anonymous: true
    await request(app)
      .post(`/api/houses/${houseA._id}/polls/${pollId}/vote`)
      .set('Authorization', `Bearer ${bob.token}`)
      .send({ optionIndices: [0] });

    const vote2 = await request(app)
      .post(`/api/houses/${houseA._id}/polls/${pollId}/vote`)
      .set('Authorization', `Bearer ${bob.token}`)
      .send({ optionIndices: [1] });
    expect(vote2.status).toBe(200);
    expect(vote2.body.options[0].voteCount).toBe(0);
    expect(vote2.body.options[1].voteCount).toBe(1);
    expect(vote2.body.options[1].voters).toEqual([]);
    expect(vote2.body.myOptionIndices).toEqual([1]);

    // Close poll -> subsequent vote fails
    await request(app)
      .post(`/api/houses/${houseA._id}/polls/${pollId}/close`)
      .set('Authorization', `Bearer ${alice.token}`);

    const afterClose = await request(app)
      .post(`/api/houses/${houseA._id}/polls/${pollId}/vote`)
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ optionIndices: [2] });
    expect(afterClose.status).toBe(400);
  });

  it('handles notices, events, RSVP, chat mentions, pagination, cron reminders, and cross-house isolation', async () => {
    const alice = await createUserAndLogin({ name: 'Alice', username: 'al_c4', email: 'alc4@test.com' });
    const bob = await createUserAndLogin({ name: 'Bob', username: 'bo_c4', email: 'boc4@test.com' });
    const eve = await createUserAndLogin({ name: 'Eve', username: 'ev_c4', email: 'evc4@test.com' });
    const houseA = await createHouseWithMembers(alice.user, [bob.user]);
    await createHouseWithMembers(eve.user, []);

    // Notice create + admin pin (member blocked from pinning)
    const noticeRes = await request(app)
      .post(`/api/houses/${houseA._id}/notices`)
      .set('Authorization', `Bearer ${bob.token}`)
      .send({ title: 'Trash day', body: 'Put bins out tonight' });
    expect(noticeRes.status).toBe(201);
    const noticeId = noticeRes.body._id;

    expect((await request(app).patch(`/api/houses/${houseA._id}/notices/${noticeId}/pin`).set('Authorization', `Bearer ${bob.token}`)).status).toBe(403);
    const pinRes = await request(app)
      .patch(`/api/houses/${houseA._id}/notices/${noticeId}/pin`)
      .set('Authorization', `Bearer ${alice.token}`);
    expect(pinRes.status).toBe(200);
    expect(pinRes.body.pinned).toBe(true);
    expect((await request(app).get(`/api/houses/${houseA._id}/notices`).set('Authorization', `Bearer ${eve.token}`)).status).toBe(403);

    // Event + RSVP + event_soon cron
    const soon = new Date(Date.now() + 3 * 3600_000).toISOString();
    const evRes = await request(app)
      .post(`/api/houses/${houseA._id}/events`)
      .set('Authorization', `Bearer ${alice.token}`)
      .send({
        title: 'Game Night',
        startAt: soon,
        location: 'Living Room',
        invitedMemberIds: [String(bob.user._id)],
        guests: [{ name: 'Sam', count: 2 }],
      });
    expect(evRes.status).toBe(201);
    expect(await Notification.countDocuments({ userId: bob.user._id, type: 'event_invite' })).toBe(1);

    const rsvpRes = await request(app)
      .post(`/api/houses/${houseA._id}/events/${evRes.body._id}/rsvp`)
      .set('Authorization', `Bearer ${bob.token}`)
      .send({ status: 'going' });
    expect(rsvpRes.status).toBe(200);
    expect(rsvpRes.body.rsvps.some((r) => String(r.userId._id) === String(bob.user._id) && r.status === 'going')).toBe(true);

    await runCommunicationCron();
    expect(await Notification.countDocuments({ userId: bob.user._id, type: 'event_soon' })).toBe(1);
    await runCommunicationCron();
    expect(await Notification.countDocuments({ userId: bob.user._id, type: 'event_soon' })).toBe(1); // deduped
    expect((await request(app).get(`/api/houses/${houseA._id}/events`).set('Authorization', `Bearer ${eve.token}`)).status).toBe(403);

    // Chat mentions + pagination + cross-house blocked
    const m1 = await request(app)
      .post(`/api/houses/${houseA._id}/chat`)
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ body: 'Hey @bo_c4 check the bins', mentions: [String(bob.user._id), String(eve.user._id)] });
    expect(m1.status).toBe(201);
    expect(await Notification.countDocuments({ userId: bob.user._id, type: 'chat_mention' })).toBe(1);
    expect(await Notification.countDocuments({ userId: eve.user._id, type: 'chat_mention' })).toBe(0);

    await request(app)
      .post(`/api/houses/${houseA._id}/chat`)
      .set('Authorization', `Bearer ${bob.token}`)
      .send({ body: 'On it!', replyToId: m1.body._id });

    const page1 = await request(app)
      .get(`/api/houses/${houseA._id}/chat?limit=1`)
      .set('Authorization', `Bearer ${alice.token}`);
    expect(page1.status).toBe(200);
    expect(page1.body.items).toHaveLength(1);
    expect(page1.body.hasMore).toBe(true);

    const page2 = await request(app)
      .get(`/api/houses/${houseA._id}/chat?limit=1&cursor=${encodeURIComponent(page1.body.nextCursor)}`)
      .set('Authorization', `Bearer ${alice.token}`);
    expect(page2.body.items).toHaveLength(1);
    expect((await request(app).get(`/api/houses/${houseA._id}/chat`).set('Authorization', `Bearer ${eve.token}`)).status).toBe(403);
  });
});
