import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcrypt';
import app from '../app.js';
import User from '../models/User.js';
import House from '../models/House.js';
import Task from '../models/Task.js';
import ChoreTemplate from '../models/ChoreTemplate.js';
import Notification from '../models/Notification.js';
import { setupTestDb, clearTestDb, teardownTestDb } from './setup.js';
import { suggestFairAssignee } from '../utils/fairAssignment.js';
import { computeLeaderboard, computeOnTimeStreak } from '../utils/leaderboard.js';
import { runChoreRotationCron, runTaskRemindersCron } from '../services/taskCronService.js';
import { migratePhase3 } from '../scripts/migrate-phase3.js';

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

async function createHouseWithMembers(adminUser, otherUsers = []) {
  const members = [adminUser._id, ...otherUsers.map((u) => u._id)];
  const memberRoles = [
    { userId: adminUser._id, role: 'admin' },
    ...otherUsers.map((u) => ({ userId: u._id, role: 'member' })),
  ];
  const house = await House.create({
    houseName: 'Tasks House',
    address: '99 Chore St',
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

describe('Phase 3 — Tasks and Chores', () => {
  beforeAll(async () => {
    await setupTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
  });

  afterAll(async () => {
    await teardownTestDb();
  });

  describe('Fair assignment & Leaderboard', () => {
    it('suggests non-away member with fewest open tasks, then lowest 30d weight', () => {
      const now = new Date();
      const members = [
        { _id: 'u1', name: 'Anu', username: 'anu', awayPeriods: [] },
        { _id: 'u2', name: 'Bob', username: 'bob', awayPeriods: [] },
        {
          _id: 'u3',
          name: 'Cara',
          username: 'cara',
          awayPeriods: [{ from: new Date(now - 3600_000), to: new Date(now.getTime() + 3600_000) }],
        },
      ];
      const tasks = [
        { status: 'todo', priority: 'medium', assignees: ['u2'], createdAt: now },
        { status: 'done', priority: 'high', assignees: ['u1'], completedAt: now, createdAt: now },
      ];

      const res = suggestFairAssignee({ members, tasks, now });
      expect(res.suggested.userId).toBe('u1'); // Cara is away; Anu has 0 open vs Bob's 1 open
      expect(res.suggested.reason).toContain('Anu');
      expect(res.candidates.map((c) => c.userId)).toEqual(['u1', 'u2']);
    });

    it('calculates priority points, on-time bonus, and consecutive streaks', () => {
      const now = new Date();
      const t1 = {
        status: 'done',
        priority: 'high', // 35 + 10 = 45
        dueAt: new Date(now.getTime() + 3600_000),
        completedAt: now,
        completedBy: 'u1',
      };
      const t2 = {
        status: 'done',
        priority: 'low', // 10 + 0 (late) = 10
        dueAt: new Date(now.getTime() - 7200_000),
        completedAt: new Date(now.getTime() - 3600_000),
        completedBy: 'u1',
      };
      expect(computeOnTimeStreak([t1, t2])).toBe(1); // t1 is newest & on time; t2 was late so streak stops at 1

      const lb = computeLeaderboard({
        members: [{ _id: 'u1', name: 'Anu', username: 'anu' }],
        tasks: [t1, t2],
        now,
      });
      expect(lb.weekly[0].weekPoints).toBe(55);
      expect(lb.weekly[0].streak).toBe(1);
    });
  });

  describe('Chore rotation with away skipping & Admin reassign', () => {
    it('skips away member, records skipHistory, assigns next member, and restricts reassign to admin', async () => {
      const admin = await createUserAndLogin({ name: 'Alice', username: 'al_c', email: 'alc@test.com' });
      const bob = await createUserAndLogin({ name: 'Bob', username: 'bo_c', email: 'boc@test.com' });
      const cara = await createUserAndLogin({ name: 'Cara', username: 'ca_c', email: 'cac@test.com' });
      const house = await createHouseWithMembers(admin.user, [bob.user, cara.user]);

      const now = new Date();
      // Mark Alice (first in rotation) as away
      await User.findByIdAndUpdate(admin.user._id, {
        $set: {
          awayPeriods: [{ from: new Date(now.getTime() - 3600_000), to: new Date(now.getTime() + 86400_000) }],
        },
      });

      const choreRes = await request(app)
        .post(`/api/houses/${house._id}/chores`)
        .set('Authorization', `Bearer ${admin.token}`)
        .send({
          name: 'Mop Floors',
          frequency: 'weekly',
          rotationOrder: [String(admin.user._id), String(bob.user._id), String(cara.user._id)],
          startDate: new Date(now.getTime() - 1000).toISOString(),
        });
      expect(choreRes.status).toBe(201);

      const cronOut = await runChoreRotationCron(now);
      expect(cronOut.createdCount).toBe(1);
      expect(cronOut.skippedCount).toBe(1);

      const updatedChore = await ChoreTemplate.findById(choreRes.body._id).lean();
      expect(updatedChore.skipHistory).toHaveLength(1);
      expect(String(updatedChore.skipHistory[0].skippedUserId)).toBe(String(admin.user._id));

      const createdTask = await Task.findOne({ choreTemplateId: choreRes.body._id }).lean();
      expect(String(createdTask.assignedTo)).toBe(String(bob.user._id));

      // Non-admin (Bob) cannot call admin reassign
      const bobReassign = await request(app)
        .post(`/api/houses/${house._id}/chores/${choreRes.body._id}/reassign`)
        .set('Authorization', `Bearer ${bob.token}`)
        .send({ taskId: String(createdTask._id), newAssigneeId: String(cara.user._id) });
      expect(bobReassign.status).toBe(403);

      // Admin reassigns to Cara
      const adminReassign = await request(app)
        .post(`/api/houses/${house._id}/chores/${choreRes.body._id}/reassign`)
        .set('Authorization', `Bearer ${admin.token}`)
        .send({ taskId: String(createdTask._id), newAssigneeId: String(cara.user._id) });
      expect(adminReassign.status).toBe(200);
      expect(String(adminReassign.body.assignedTo._id)).toBe(String(cara.user._id));
    });
  });

  describe('Nudge rate limit, Reminder dedupe, Photo proof, Cross-house, Migration', () => {
    it('enforces 24h nudge limit, dedupes reminders, requires photo proof, and isolates houses', async () => {
      const alice = await createUserAndLogin({ name: 'Alice', username: 'al_t', email: 'alt@test.com' });
      const bob = await createUserAndLogin({ name: 'Bob', username: 'bo_t', email: 'bot@test.com' });
      const eve = await createUserAndLogin({ name: 'Eve', username: 'ev_t', email: 'evt@test.com' });

      const houseA = await createHouseWithMembers(alice.user, [bob.user]);
      await createHouseWithMembers(eve.user, []);

      const soon = new Date(Date.now() + 2 * 3600_000).toISOString();

      // Create task requiring photo proof, assigned to Bob
      const taskRes = await request(app)
        .post(`/api/houses/${houseA._id}/tasks`)
        .set('Authorization', `Bearer ${alice.token}`)
        .send({
          title: 'Fix Sink',
          priority: 'urgent',
          assignees: [String(bob.user._id)],
          dueAt: soon,
          requirePhotoProof: true,
          subtasks: [{ title: 'Turn off valve' }],
        });
      expect(taskRes.status).toBe(201);
      const taskId = taskRes.body._id;

      // Cross-house Eve gets 403 on tasks, suggest-assignee, leaderboard, chores
      expect((await request(app).get(`/api/houses/${houseA._id}/tasks`).set('Authorization', `Bearer ${eve.token}`)).status).toBe(403);
      expect((await request(app).get(`/api/houses/${houseA._id}/tasks/suggest-assignee`).set('Authorization', `Bearer ${eve.token}`)).status).toBe(403);
      expect((await request(app).get(`/api/houses/${houseA._id}/tasks/leaderboard`).set('Authorization', `Bearer ${eve.token}`)).status).toBe(403);

      // Reminder cron emits task_due_soon once (deduped on repeat)
      await runTaskRemindersCron();
      const dueCount = await Notification.countDocuments({ userId: bob.user._id, type: 'task_due_soon' });
      expect(dueCount).toBe(1);
      await runTaskRemindersCron();
      expect(await Notification.countDocuments({ userId: bob.user._id, type: 'task_due_soon' })).toBe(1);

      // Alice nudges Bob -> succeeds; second nudge within 24h -> 429
      const nudge1 = await request(app)
        .post(`/api/houses/${houseA._id}/tasks/${taskId}/nudge`)
        .set('Authorization', `Bearer ${alice.token}`);
      expect(nudge1.status).toBe(200);
      expect(await Notification.countDocuments({ userId: bob.user._id, type: 'task_nudge' })).toBe(1);

      const nudge2 = await request(app)
        .post(`/api/houses/${houseA._id}/tasks/${taskId}/nudge`)
        .set('Authorization', `Bearer ${alice.token}`);
      expect(nudge2.status).toBe(429);

      // Completing without photo proof fails (400)
      const failDone = await request(app)
        .patch(`/api/houses/${houseA._id}/tasks/${taskId}`)
        .set('Authorization', `Bearer ${bob.token}`)
        .send({ status: 'done' });
      expect(failDone.status).toBe(400);

      // Upload proof and complete -> 200
      const upRes = await request(app)
        .post(`/api/houses/${houseA._id}/uploads`)
        .set('Authorization', `Bearer ${bob.token}`)
        .attach('file', VALID_PNG_BUFFER, { filename: 'sink.png', contentType: 'image/png' });
      expect(upRes.status).toBe(201);

      const okDone = await request(app)
        .patch(`/api/houses/${houseA._id}/tasks/${taskId}`)
        .set('Authorization', `Bearer ${bob.token}`)
        .send({ status: 'done', proofUploadId: upRes.body._id });
      expect(okDone.status).toBe(200);
      expect(okDone.body.status).toBe('done');
      expect(okDone.body.completedAt).toBeTruthy();

      // Idempotent migration on legacy Task
      await Task.create({
        title: 'Legacy Task',
        status: 'Pending',
        priority: 'High',
        assignedTo: alice.user._id,
        houseId: houseA._id,
      });
      const m1 = await migratePhase3();
      expect(m1.tasksUpdated).toBe(1);
      const m2 = await migratePhase3();
      expect(m2.tasksUpdated).toBe(0);
    });
  });
});
