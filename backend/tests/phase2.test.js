import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcrypt';
import app from '../app.js';
import User from '../models/User.js';
import House from '../models/House.js';
import Expense from '../models/Expense.js';
import Notification from '../models/Notification.js';
import { setupTestDb, clearTestDb, teardownTestDb } from './setup.js';
import { computeExpenseSplits, computeNetBalances, simplifyDebts } from '../utils/settlementMath.js';
import { runBillCron } from '../services/billCronService.js';
import { migratePhase2 } from '../scripts/migrate-phase2.js';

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

async function createHouseWithMembers(adminUser, otherUsers = [], baseCurrency = 'INR') {
  const members = [adminUser._id, ...otherUsers.map((u) => u._id)];
  const memberRoles = [
    { userId: adminUser._id, role: 'admin' },
    ...otherUsers.map((u) => ({ userId: u._id, role: 'member' })),
  ];
  const house = await House.create({
    houseName: 'Money House',
    address: '42 Ledger Ave',
    uniqueCode: Math.random().toString(36).slice(2, 8).toUpperCase(),
    baseCurrency,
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

describe('Phase 2 — Money', () => {
  beforeAll(async () => {
    await setupTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
  });

  afterAll(async () => {
    await teardownTestDb();
  });

  describe('Split math & Debt simplification', () => {
    it('computes equal, percentage, shares, and custom splits with exact rounding', () => {
      const equal = computeExpenseSplits(100, 'equal', [
        { userId: 'u1' },
        { userId: 'u2' },
        { userId: 'u3' },
      ]);
      expect(equal.map((s) => s.amountMinor)).toEqual([34, 33, 33]);
      expect(equal.reduce((a, b) => a + b.amountMinor, 0)).toBe(100);

      const pct = computeExpenseSplits(1000, 'percentage', [
        { userId: 'u1', percentage: 50 },
        { userId: 'u2', percentage: 30 },
        { userId: 'u3', percentage: 20 },
      ]);
      expect(pct.map((s) => s.amountMinor)).toEqual([500, 300, 200]);

      const shares = computeExpenseSplits(1000, 'shares', [
        { userId: 'u1', shares: 2 },
        { userId: 'u2', shares: 1 },
        { userId: 'u3', shares: 1 },
      ]);
      expect(shares.map((s) => s.amountMinor)).toEqual([500, 250, 250]);

      const custom = computeExpenseSplits(500, 'custom', [
        { userId: 'u1', amountMinor: 300 },
        { userId: 'u2', amountMinor: 200 },
      ]);
      expect(custom.map((s) => s.amountMinor)).toEqual([300, 200]);

      expect(() =>
        computeExpenseSplits(500, 'custom', [
          { userId: 'u1', amountMinor: 300 },
          { userId: 'u2', amountMinor: 100 },
        ])
      ).toThrow();
    });

    it('simplifies multi-member debts into minimum greedy transfers', () => {
      // Alice paid 3000 split equally among A, B, C -> A +2000, B -1000, C -1000
      // Bob paid 1500 split equally -> A -500, B +1000, C -500
      // Net: A +1500, B 0, C -1500
      const net = computeNetBalances({
        memberIds: ['A', 'B', 'C'],
        expenses: [
          {
            paidBy: 'A',
            baseAmountMinor: 3000,
            splits: [
              { userId: 'A', amountMinor: 1000 },
              { userId: 'B', amountMinor: 1000 },
              { userId: 'C', amountMinor: 1000 },
            ],
          },
          {
            paidBy: 'B',
            baseAmountMinor: 1500,
            splits: [
              { userId: 'A', amountMinor: 500 },
              { userId: 'B', amountMinor: 500 },
              { userId: 'C', amountMinor: 500 },
            ],
          },
        ],
        settlements: [],
      });

      expect(net).toEqual({ A: 1500, B: 0, C: -1500 });
      expect(simplifyDebts(net)).toEqual([{ from: 'C', to: 'A', amountMinor: 1500 }]);
    });
  });

  describe('Expenses, currency snapshotting, edit/soft-delete, and settlements', () => {
    it('snapshots FX rate, enforces creator/admin edit rules, settles atomically, and blocks cross-house', async () => {
      const alice = await createUserAndLogin({ name: 'Alice', username: 'al2', email: 'al2@test.com' });
      const bob = await createUserAndLogin({ name: 'Bob', username: 'bo2', email: 'bo2@test.com' });
      const eve = await createUserAndLogin({ name: 'Eve', username: 'ev2', email: 'ev2@test.com' });

      const houseA = await createHouseWithMembers(alice.user, [bob.user], 'INR');
      await createHouseWithMembers(eve.user, [], 'INR');

      // Eve (House B) cannot read or create House A expenses or balances
      const crossExp = await request(app)
        .get(`/api/houses/${houseA._id}/expenses`)
        .set('Authorization', `Bearer ${eve.token}`);
      expect(crossExp.status).toBe(403);

      const crossBal = await request(app)
        .get(`/api/houses/${houseA._id}/settlements/balances`)
        .set('Authorization', `Bearer ${eve.token}`);
      expect(crossBal.status).toBe(403);

      // Alice adds USD 10 expense with override fxRate=85 -> baseAmountMinor=85000 INR paise
      const createRes = await request(app)
        .post(`/api/houses/${houseA._id}/expenses`)
        .set('Authorization', `Bearer ${alice.token}`)
        .send({
          title: 'Cloud Storage',
          amountMinor: 1000,
          currency: 'USD',
          fxRate: 85,
          splitType: 'equal',
          category: 'utilities',
        });
      expect(createRes.status).toBe(201);
      expect(createRes.body.baseAmountMinor).toBe(85000);
      expect(createRes.body.fxRate).toBe(85);
      expect(createRes.body.splits).toHaveLength(2);
      const expenseId = createRes.body._id;

      // Bob received expense_added notification; Alice (actor) did not
      expect(await Notification.countDocuments({ userId: bob.user._id, type: 'expense_added' })).toBe(1);
      expect(await Notification.countDocuments({ userId: alice.user._id, type: 'expense_added' })).toBe(0);

      // Bob (not creator, not admin) CANNOT edit Alice's expense
      const bobEdit = await request(app)
        .patch(`/api/houses/${houseA._id}/expenses/${expenseId}`)
        .set('Authorization', `Bearer ${bob.token}`)
        .send({ title: 'Hacked' });
      expect(bobEdit.status).toBe(403);

      // Alice edits expense -> editHistory recorded
      const aliceEdit = await request(app)
        .patch(`/api/houses/${houseA._id}/expenses/${expenseId}`)
        .set('Authorization', `Bearer ${alice.token}`)
        .send({ title: 'Cloud Storage Pro' });
      expect(aliceEdit.status).toBe(200);
      expect(aliceEdit.body.editHistory).toHaveLength(1);

      // Check balances before settlement: Alice +42500, Bob -42500
      const bal1 = await request(app)
        .get(`/api/houses/${houseA._id}/settlements/balances`)
        .set('Authorization', `Bearer ${bob.token}`);
      expect(bal1.status).toBe(200);
      expect(bal1.body.simplifiedDebts).toEqual([
        { from: String(bob.user._id), to: String(alice.user._id), amountMinor: 42500 },
      ]);

      // Bob records settlement of 42500 paise
      const settleRes = await request(app)
        .post(`/api/houses/${houseA._id}/settlements`)
        .set('Authorization', `Bearer ${bob.token}`)
        .send({ receiverId: String(alice.user._id), amountMinor: 42500, note: 'Paid via bank' });
      expect(settleRes.status).toBe(201);

      // Balances now zeroed
      const bal2 = await request(app)
        .get(`/api/houses/${houseA._id}/settlements/balances`)
        .set('Authorization', `Bearer ${alice.token}`);
      expect(bal2.body.simplifiedDebts).toHaveLength(0);

      // Soft delete expense
      const delRes = await request(app)
        .delete(`/api/houses/${houseA._id}/expenses/${expenseId}`)
        .set('Authorization', `Bearer ${alice.token}`);
      expect(delRes.status).toBe(200);
      const listAfterDel = await request(app)
        .get(`/api/houses/${houseA._id}/expenses`)
        .set('Authorization', `Bearer ${alice.token}`);
      expect(listAfterDel.body.items).toHaveLength(0);
    });
  });

  describe('Recurring bills, Budgets, Exports, and Migration', () => {
    it('handles bill cron reminders, atomic pay, 80%/100% budget alerts, CSV/PDF exports, and migration', async () => {
      const alice = await createUserAndLogin({ name: 'Alice', username: 'al3', email: 'al3@test.com' });
      const bob = await createUserAndLogin({ name: 'Bob', username: 'bo3', email: 'bo3@test.com' });
      const eve = await createUserAndLogin({ name: 'Eve', username: 'ev3', email: 'ev3@test.com' });

      const houseA = await createHouseWithMembers(alice.user, [bob.user], 'INR');
      await createHouseWithMembers(eve.user, [], 'INR');

      // Budget: 10000 paise (₹100) for utilities
      const budRes = await request(app)
        .put(`/api/houses/${houseA._id}/budgets`)
        .set('Authorization', `Bearer ${alice.token}`)
        .send({ category: 'utilities', limitMinor: 10000 });
      expect(budRes.status).toBe(200);

      // Spend 8500 paise -> triggers 80% warning once
      await request(app)
        .post(`/api/houses/${houseA._id}/expenses`)
        .set('Authorization', `Bearer ${alice.token}`)
        .send({ title: 'Water', amountMinor: 8500, category: 'utilities' });
      expect(await Notification.countDocuments({ userId: alice.user._id, type: 'budget_warning' })).toBe(1);

      // Spend another 2000 paise -> crosses 100%, triggers 100% warning (now 2 total, 80% not duplicated)
      await request(app)
        .post(`/api/houses/${houseA._id}/expenses`)
        .set('Authorization', `Bearer ${alice.token}`)
        .send({ title: 'Power', amountMinor: 2000, category: 'utilities' });
      expect(await Notification.countDocuments({ userId: alice.user._id, type: 'budget_warning' })).toBe(2);

      // Recurring bill due in 1 day
      const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
      const billRes = await request(app)
        .post(`/api/houses/${houseA._id}/bills`)
        .set('Authorization', `Bearer ${alice.token}`)
        .send({ name: 'Fiber Net', amountMinor: 50000, frequency: 'monthly', nextDueDate: tomorrow });
      expect(billRes.status).toBe(201);
      const billId = billRes.body._id;
      const instId = billRes.body.instances[0]._id;

      // Run bill cron twice -> deduped bill_due_soon notifications
      await runBillCron();
      const firstBillNotifs = await Notification.countDocuments({ userId: alice.user._id, type: 'bill_due_soon' });
      expect(firstBillNotifs).toBeGreaterThanOrEqual(1);
      await runBillCron();
      expect(await Notification.countDocuments({ userId: alice.user._id, type: 'bill_due_soon' })).toBe(firstBillNotifs);

      // Pay bill instance atomically -> creates expense; second pay rejected
      const pay1 = await request(app)
        .post(`/api/houses/${houseA._id}/bills/${billId}/instances/${instId}/pay`)
        .set('Authorization', `Bearer ${bob.token}`)
        .send({ createExpense: true });
      expect(pay1.status).toBe(200);
      expect(pay1.body.expense).toBeTruthy();

      const pay2 = await request(app)
        .post(`/api/houses/${houseA._id}/bills/${billId}/instances/${instId}/pay`)
        .set('Authorization', `Bearer ${bob.token}`)
        .send({ createExpense: true });
      expect(pay2.status).toBe(400);

      // Summary + CSV + PDF exports (auth-checked)
      const crossExport = await request(app)
        .get(`/api/houses/${houseA._id}/ledger/export?format=csv`)
        .set('Authorization', `Bearer ${eve.token}`);
      expect(crossExport.status).toBe(403);

      const csvRes = await request(app)
        .get(`/api/houses/${houseA._id}/ledger/export?format=csv`)
        .set('Authorization', `Bearer ${alice.token}`);
      expect(csvRes.status).toBe(200);
      expect(csvRes.text).toContain('Base Currency: INR');
      expect(csvRes.text).toContain('Fiber Net (Bill)');

      const pdfRes = await request(app)
        .get(`/api/houses/${houseA._id}/ledger/export?format=pdf`)
        .set('Authorization', `Bearer ${alice.token}`);
      expect(pdfRes.status).toBe(200);
      expect(pdfRes.headers['content-type']).toContain('application/pdf');
      expect(Buffer.from(pdfRes.body).subarray(0, 4).toString('ascii')).toBe('%PDF');

      // Idempotent migration on legacy Expense
      await Expense.create({
        title: 'Legacy item',
        amount: 250,
        paidBy: alice.user._id,
        houseId: houseA._id,
      });
      const m1 = await migratePhase2();
      expect(m1.expensesUpdated).toBe(1);
      const m2 = await migratePhase2();
      expect(m2.expensesUpdated).toBe(0);
    });
  });
});
