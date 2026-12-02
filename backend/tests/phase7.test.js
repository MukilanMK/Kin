import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcrypt';
import app from '../app.js';
import User from '../models/User.js';
import House from '../models/House.js';
import Community from '../models/Community.js';
import Task from '../models/Task.js';
import Expense from '../models/Expense.js';
import RecurringBill from '../models/RecurringBill.js';
import Notice from '../models/Notice.js';
import HouseEvent from '../models/HouseEvent.js';
import HouseholdAsset from '../models/HouseholdAsset.js';
import ServiceReminder from '../models/ServiceReminder.js';
import Notification, { NOTIFICATION_TYPES } from '../models/Notification.js';
import { notify } from '../services/notificationService.js';
import { seedDemo } from '../scripts/seed-demo.js';
import { setupTestDb, clearTestDb, teardownTestDb } from './setup.js';

async function createUserAndLogin({ name, username, email, password = 'password123', awayPeriods = [] }) {
  const passwordHash = await bcrypt.hash(password, 10);
  const user = await User.create({
    name,
    username,
    email,
    passwordHash,
    dob: new Date('1998-01-01'),
    age: 28,
    gender: 'Other',
    awayPeriods,
  });
  const loginRes = await request(app).post('/api/auth/login').send({ email, password });
  return { user, token: loginRes.body.token };
}

async function createHouseWithMembers(adminUser, otherUsers = [], houseName = 'Maple House') {
  const members = [adminUser._id, ...otherUsers.map((u) => u._id)];
  const memberRoles = [
    { userId: adminUser._id, role: 'admin' },
    ...otherUsers.map((u) => ({ userId: u._id, role: 'member' })),
  ];
  const house = await House.create({
    houseName,
    address: '10 Oak St',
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

beforeAll(async () => {
  await setupTestDb();
});

beforeEach(async () => {
  await clearTestDb();
});

afterAll(async () => {
  await teardownTestDb();
});

describe('Phase 7 — Dashboard, Notification Matrix, Seed, & Hardening', () => {
  it('returns aggregated Needs Me Today dashboard without pantry data and blocks non-members', async () => {
    const admin = await createUserAndLogin({ name: 'Admin', username: 'p7admin', email: 'p7admin@test.com' });
    const now = new Date();
    const member = await createUserAndLogin({
      name: 'AwayMember',
      username: 'p7member',
      email: 'p7member@test.com',
      awayPeriods: [{
        from: new Date(now.getTime() - 3600_000),
        to: new Date(now.getTime() + 48 * 3600_000),
        note: 'Traveling',
      }],
    });
    const outsider = await createUserAndLogin({ name: 'Outsider', username: 'p7out', email: 'p7out@test.com' });
    const house = await createHouseWithMembers(admin.user, [member.user]);

    await Task.create({
      houseId: house._id,
      title: 'Fix balcony drain',
      status: 'todo',
      priority: 'high',
      assignedTo: admin.user._id,
      assignees: [admin.user._id],
      dueAt: new Date(now.getTime() + 2 * 3600_000),
      createdBy: admin.user._id,
    });

    await Expense.create({
      houseId: house._id,
      title: 'Water filter',
      amount: 1000,
      amountMinor: 100000,
      currency: 'INR',
      baseAmountMinor: 100000,
      paidBy: admin.user._id,
      createdBy: admin.user._id,
      splits: [
        { userId: admin.user._id, amountMinor: 50000, shareValue: 1 },
        { userId: member.user._id, amountMinor: 50000, shareValue: 1 },
      ],
    });

    await RecurringBill.create({
      houseId: house._id,
      name: 'Gas Cylinder',
      amountMinor: 95000,
      currency: 'INR',
      nextDueDate: new Date(now.getTime() + 2 * 24 * 3600_000),
      createdBy: admin.user._id,
      instances: [{ dueDate: new Date(now.getTime() + 2 * 24 * 3600_000), amountMinor: 95000, status: 'upcoming' }],
    });

    await HouseEvent.create({
      houseId: house._id,
      createdBy: admin.user._id,
      title: 'Electrician visit',
      startAt: now,
      endAt: new Date(now.getTime() + 3600_000),
    });

    await Notice.create({
      houseId: house._id,
      authorId: admin.user._id,
      title: 'Gate code changed',
      body: 'Use 4412 tonight',
      pinned: true,
      pinnedAt: now,
    });

    await HouseholdAsset.create({
      houseId: house._id,
      name: 'Washing Machine',
      warrantyExpiry: new Date(now.getTime() + 10 * 24 * 3600_000),
      addedBy: admin.user._id,
    });

    await ServiceReminder.create({
      houseId: house._id,
      title: 'RO Filter Check',
      nextDueDate: new Date(now.getTime() + 2 * 24 * 3600_000),
      createdBy: admin.user._id,
    });

    const dashRes = await request(app)
      .get(`/api/houses/${house._id}/dashboard`)
      .set('Authorization', `Bearer ${admin.token}`);

    expect(dashRes.status).toBe(200);
    expect(dashRes.body.myRole).toBe('admin');
    expect(dashRes.body.needsMeToday.myTasks.length).toBe(1);
    expect(dashRes.body.needsMeToday.myNetMinor).toBe(50000);
    expect(dashRes.body.needsMeToday.myTransfers.length).toBe(1);
    expect(dashRes.body.needsMeToday.billsDueSoon.length).toBe(1);
    expect(dashRes.body.needsMeToday.eventsToday.length).toBe(1);
    expect(dashRes.body.awayMembers.length).toBe(1);
    expect(dashRes.body.pinnedNotices.length).toBe(1);
    expect(dashRes.body.alerts.expiringWarranties.length).toBe(1);
    expect(dashRes.body.alerts.dueServices.length).toBe(1);
    expect(dashRes.body.pantry).toBeUndefined();
    expect(dashRes.body.groceryList).toBeUndefined();

    const outsiderRes = await request(app)
      .get(`/api/houses/${house._id}/dashboard`)
      .set('Authorization', `Bearer ${outsider.token}`);
    expect(outsiderRes.status).toBe(403);
  });

  it('notification trigger matrix covers all 25 types, dedupe, actor exclusion, and away mode', async () => {
    const actor = await createUserAndLogin({ name: 'Actor', username: 'm_actor', email: 'm_actor@test.com' });
    const activeRecipient = await createUserAndLogin({ name: 'Active', username: 'm_active', email: 'm_active@test.com' });
    const now = new Date();
    const awayRecipient = await createUserAndLogin({
      name: 'Away',
      username: 'm_away',
      email: 'm_away@test.com',
      awayPeriods: [{
        from: new Date(now.getTime() - 3600_000),
        to: new Date(now.getTime() + 24 * 3600_000),
        note: 'On leave',
      }],
    });
    const house = await createHouseWithMembers(actor.user, [activeRecipient.user, awayRecipient.user]);

    expect(NOTIFICATION_TYPES).toHaveLength(25);

    const awaySkippedExpected = new Set(['task_assigned', 'task_due_soon', 'task_overdue', 'task_nudge']);

    for (const type of NOTIFICATION_TYPES) {
      const res = await notify([actor.user._id, activeRecipient.user._id, awayRecipient.user._id], {
        houseId: house._id,
        actorId: actor.user._id,
        type,
        title: `Event ${type}`,
        body: `Body for ${type}`,
        dedupeKey: `matrix:${type}:1`,
      });

      if (awaySkippedExpected.has(type)) {
        expect(res.created).toBe(1);
        expect(res.skippedAway).toBe(1);
      } else {
        expect(res.created).toBe(2);
        expect(res.skippedAway).toBe(0);
      }

      // Repeating with same dedupeKey must not create duplicates
      const dupRes = await notify([activeRecipient.user._id], {
        houseId: house._id,
        actorId: actor.user._id,
        type,
        title: `Event ${type}`,
        dedupeKey: `matrix:${type}:1`,
      });
      expect(dupRes.created).toBe(0);
      expect(dupRes.deduped).toBe(1);
    }

    const actorNotifs = await Notification.countDocuments({ userId: actor.user._id });
    expect(actorNotifs).toBe(0);

    const activeNotifs = await Notification.countDocuments({ userId: activeRecipient.user._id });
    expect(activeNotifs).toBe(25);

    const awayNotifs = await Notification.countDocuments({ userId: awayRecipient.user._id });
    expect(awayNotifs).toBe(25 - 4);
  });

  it('seedDemo runs idempotently across multiple invocations', async () => {
    const first = await seedDemo();
    expect(first.users).toHaveLength(4);
    expect(first.houses).toHaveLength(2);

    const second = await seedDemo();
    expect(second.users).toHaveLength(4);

    expect(await User.countDocuments()).toBe(4);
    expect(await House.countDocuments()).toBe(2);
    expect(await Community.countDocuments()).toBe(1);
    expect(await Expense.countDocuments()).toBe(2);
    expect(await Task.countDocuments()).toBe(2);
    expect(await RecurringBill.countDocuments()).toBe(1);
    expect(await Notice.countDocuments()).toBe(1);
  });

  it('rejects malformed ObjectId params on Phase 6 routes with 400', async () => {
    const admin = await createUserAndLogin({ name: 'CAdmin', username: 'c6admin', email: 'c6admin@test.com' });
    const house = await createHouseWithMembers(admin.user, [], 'Colony House');
    const community = await Community.create({
      communityName: 'Oakwood',
      address: 'Main St',
      uniqueCode: 'OAK123',
      adminId: admin.user._id,
      houses: [house._id],
      houseReps: [{ houseId: house._id, userId: admin.user._id }],
    });
    await House.findByIdAndUpdate(house._id, { communityId: community._id });

    const r1 = await request(app)
      .patch(`/api/community/${community._id}/board/not-an-id/pin`)
      .set('Authorization', `Bearer ${admin.token}`);
    expect(r1.status).toBe(400);

    const r2 = await request(app)
      .post(`/api/community/${community._id}/marketplace/bad-id/request`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ message: 'hi' });
    expect(r2.status).toBe(400);

    const r3 = await request(app)
      .post(`/api/community/${community._id}/events/bad-id/rsvp`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ status: 'going' });
    expect(r3.status).toBe(400);
  });
});
