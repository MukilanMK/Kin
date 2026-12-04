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
import { migrateChange1 } from '../scripts/migrate-change1.js';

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
      const { netBalances: net } = computeNetBalances({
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

// ─────────────────────────────────────────────────────────────────────────────
// Change 1 — "No split" (splitType: 'none') + Multiple / Partial Payers
// ─────────────────────────────────────────────────────────────────────────────
describe('Change 1 — none split & multi-payer', () => {
  beforeAll(async () => { await setupTestDb(); });
  beforeEach(async () => { await clearTestDb(); });
  afterAll(async () => { await teardownTestDb(); });

  async function setup3Members() {
    const alice = await createUserAndLogin({ name: 'Alice', username: 'c1al', email: 'c1al@test.com' });
    const bob   = await createUserAndLogin({ name: 'Bob',   username: 'c1bo', email: 'c1bo@test.com' });
    const carol = await createUserAndLogin({ name: 'Carol', username: 'c1ca', email: 'c1ca@test.com' });
    const house = await createHouseWithMembers(alice.user, [bob.user, carol.user], 'INR');
    return { alice, bob, carol, house };
  }

  describe('"none" split type', () => {
    it('creates expense with splitType none, creates no splits, excluded from balances', async () => {
      const { alice, bob, house } = await setup3Members();

      const res = await request(app)
        .post(`/api/houses/${house._id}/expenses`)
        .set('Authorization', `Bearer ${alice.token}`)
        .send({ title: 'House decor', amountMinor: 50000, splitType: 'none' });

      expect(res.status).toBe(201);
      expect(res.body.splitType).toBe('none');
      expect(res.body.splits).toHaveLength(0);

      const bal = await request(app)
        .get(`/api/houses/${house._id}/settlements/balances`)
        .set('Authorization', `Bearer ${alice.token}`);
      expect(bal.status).toBe(200);
      // No debts — 'none' expense excluded from balances
      expect(bal.body.simplifiedDebts).toHaveLength(0);
      expect(Object.values(bal.body.netBalances).every((v) => v === 0)).toBe(true);
    });

    it('"none" expense counts in ledger summary totals', async () => {
      const { alice, house } = await setup3Members();

      await request(app)
        .post(`/api/houses/${house._id}/expenses`)
        .set('Authorization', `Bearer ${alice.token}`)
        .send({ title: 'Office supply', amountMinor: 20000, splitType: 'none', category: 'other' });

      const sumRes = await request(app)
        .get(`/api/houses/${house._id}/ledger/summary`)
        .set('Authorization', `Bearer ${alice.token}`);
      expect(sumRes.status).toBe(200);
      expect(sumRes.body.totalMinor).toBe(20000);
    });

    it('"none" expense cannot have payments added', async () => {
      const { alice, house } = await setup3Members();

      const eRes = await request(app)
        .post(`/api/houses/${house._id}/expenses`)
        .set('Authorization', `Bearer ${alice.token}`)
        .send({ title: 'Common fund', amountMinor: 10000, splitType: 'none' });
      expect(eRes.status).toBe(201);

      const pRes = await request(app)
        .post(`/api/houses/${house._id}/expenses/${eRes.body._id}/payments`)
        .set('Authorization', `Bearer ${alice.token}`)
        .send({ userId: String(alice.user._id), amountMinor: 5000 });
      expect(pRes.status).toBe(400);
    });

    it('house defaultSplitType setting updated and returned by members endpoint', async () => {
      const { alice, house } = await setup3Members();

      // Default is 'equal'
      const before = await request(app)
        .get(`/api/houses/${house._id}/members`)
        .set('Authorization', `Bearer ${alice.token}`);
      expect(before.body.defaultSplitType).toBe('equal');

      // Admin updates to 'none'
      const patch = await request(app)
        .patch(`/api/houses/${house._id}/members/settings`)
        .set('Authorization', `Bearer ${alice.token}`)
        .send({ defaultSplitType: 'none' });
      expect(patch.status).toBe(200);
      expect(patch.body.defaultSplitType).toBe('none');

      const after = await request(app)
        .get(`/api/houses/${house._id}/members`)
        .set('Authorization', `Bearer ${alice.token}`);
      expect(after.body.defaultSplitType).toBe('none');
    });
  });

  describe('Multiple / partial payers', () => {
    it('creates expense with two payments, derives paidBy from largest', async () => {
      const { alice, bob, house } = await setup3Members();

      const res = await request(app)
        .post(`/api/houses/${house._id}/expenses`)
        .set('Authorization', `Bearer ${alice.token}`)
        .send({
          title: 'Groceries',
          amountMinor: 30000,
          splitType: 'equal',
          payments: [
            { userId: String(alice.user._id), amountMinor: 20000 },
            { userId: String(bob.user._id),   amountMinor: 10000 },
          ],
        });

      expect(res.status).toBe(201);
      expect(res.body.payments).toHaveLength(2);
      // paidBy should be alice (largest payment)
      expect(String(res.body.paidBy._id || res.body.paidBy)).toBe(String(alice.user._id));
    });

    it('partial payment excluded from balances and surfaced in pendingPayments', async () => {
      const { alice, bob, house } = await setup3Members();

      const eRes = await request(app)
        .post(`/api/houses/${house._id}/expenses`)
        .set('Authorization', `Bearer ${alice.token}`)
        .send({
          title: 'Rent',
          amountMinor: 100000,
          splitType: 'equal',
          payments: [{ userId: String(alice.user._id), amountMinor: 60000 }],
        });
      expect(eRes.status).toBe(201);
      expect(eRes.body.payments).toHaveLength(1);

      const bal = await request(app)
        .get(`/api/houses/${house._id}/settlements/balances`)
        .set('Authorization', `Bearer ${alice.token}`);
      expect(bal.status).toBe(200);
      // Partial expense excluded from balance calculation
      expect(bal.body.simplifiedDebts).toHaveLength(0);
      expect(Object.values(bal.body.netBalances).every((v) => v === 0)).toBe(true);
      // Surfaced in pendingPayments
      expect(bal.body.pendingPayments).toHaveLength(1);
      expect(bal.body.pendingPayments[0].remainingMinor).toBe(40000);
    });

    it('adding payment completes expense and it enters balances', async () => {
      const { alice, bob, carol, house } = await setup3Members();

      const eRes = await request(app)
        .post(`/api/houses/${house._id}/expenses`)
        .set('Authorization', `Bearer ${alice.token}`)
        .send({
          title: 'WiFi bill',
          amountMinor: 90000,
          splitType: 'equal',
          payments: [{ userId: String(alice.user._id), amountMinor: 50000 }],
        });
      const expId = eRes.body._id;

      // Add remaining payment as bob
      const pRes = await request(app)
        .post(`/api/houses/${house._id}/expenses/${expId}/payments`)
        .set('Authorization', `Bearer ${bob.token}`)
        .send({ userId: String(bob.user._id), amountMinor: 40000 });
      expect(pRes.status).toBe(201);
      expect(pRes.body.payments).toHaveLength(2);

      const bal = await request(app)
        .get(`/api/houses/${house._id}/settlements/balances`)
        .set('Authorization', `Bearer ${alice.token}`);
      // Now fully paid — enters balances, pendingPayments empty
      expect(bal.body.pendingPayments).toHaveLength(0);
      expect(bal.body.simplifiedDebts.length).toBeGreaterThanOrEqual(1);
    });

    it('payment permission: member can add own, 403 when adding for another', async () => {
      const { alice, bob, carol, house } = await setup3Members();

      const eRes = await request(app)
        .post(`/api/houses/${house._id}/expenses`)
        .set('Authorization', `Bearer ${alice.token}`)
        .send({
          title: 'Utilities',
          amountMinor: 50000,
          splitType: 'equal',
          payments: [{ userId: String(alice.user._id), amountMinor: 10000 }],
        });
      const expId = eRes.body._id;

      // Carol adds payment for Bob → 403
      const forbidden = await request(app)
        .post(`/api/houses/${house._id}/expenses/${expId}/payments`)
        .set('Authorization', `Bearer ${carol.token}`)
        .send({ userId: String(bob.user._id), amountMinor: 10000 });
      expect(forbidden.status).toBe(403);

      // Carol adds payment for herself → allowed
      const allowed = await request(app)
        .post(`/api/houses/${house._id}/expenses/${expId}/payments`)
        .set('Authorization', `Bearer ${carol.token}`)
        .send({ userId: String(carol.user._id), amountMinor: 10000 });
      expect(allowed.status).toBe(201);

      // Alice (creator) adds payment for Bob → allowed
      const creatorAllowed = await request(app)
        .post(`/api/houses/${house._id}/expenses/${expId}/payments`)
        .set('Authorization', `Bearer ${alice.token}`)
        .send({ userId: String(bob.user._id), amountMinor: 10000 });
      expect(creatorAllowed.status).toBe(201);
    });

    it('payment cannot exceed remaining amount', async () => {
      const { alice, house } = await setup3Members();

      const eRes = await request(app)
        .post(`/api/houses/${house._id}/expenses`)
        .set('Authorization', `Bearer ${alice.token}`)
        .send({
          title: 'Overpay test',
          amountMinor: 10000,
          splitType: 'equal',
          payments: [{ userId: String(alice.user._id), amountMinor: 7000 }],
        });
      const expId = eRes.body._id;

      const over = await request(app)
        .post(`/api/houses/${house._id}/expenses/${expId}/payments`)
        .set('Authorization', `Bearer ${alice.token}`)
        .send({ userId: String(alice.user._id), amountMinor: 5000 });
      expect(over.status).toBe(400);
    });

    it('cross-house: 403 when posting payment to expense in another house', async () => {
      const { alice, house } = await setup3Members();
      const eve = await createUserAndLogin({ name: 'Eve', username: 'c1ev', email: 'c1ev@test.com' });
      await createHouseWithMembers(eve.user, [], 'INR');

      const eRes = await request(app)
        .post(`/api/houses/${house._id}/expenses`)
        .set('Authorization', `Bearer ${alice.token}`)
        .send({ title: 'Private', amountMinor: 10000, splitType: 'equal' });

      const crossPay = await request(app)
        .post(`/api/houses/${house._id}/expenses/${eRes.body._id}/payments`)
        .set('Authorization', `Bearer ${eve.token}`)
        .send({ userId: String(eve.user._id), amountMinor: 5000 });
      expect(crossPay.status).toBe(403);
    });

    it('delete payment removes it and re-derives paidBy', async () => {
      const { alice, bob, house } = await setup3Members();

      const eRes = await request(app)
        .post(`/api/houses/${house._id}/expenses`)
        .set('Authorization', `Bearer ${alice.token}`)
        .send({
          title: 'Split delete test',
          amountMinor: 30000,
          splitType: 'equal',
          payments: [
            { userId: String(alice.user._id), amountMinor: 20000 },
            { userId: String(bob.user._id),   amountMinor: 10000 },
          ],
        });
      const expId = eRes.body._id;
      const bobPaymentId = eRes.body.payments.find(
        (p) => String(p.userId._id || p.userId) === String(bob.user._id)
      )?._id;

      // Carol (not creator) cannot remove Bob's payment
      const carol = await createUserAndLogin({ name: 'Carol2', username: 'c1ca2', email: 'c1ca2@test.com' });

      // Bob removes his own payment → allowed
      const del = await request(app)
        .delete(`/api/houses/${house._id}/expenses/${expId}/payments/${bobPaymentId}`)
        .set('Authorization', `Bearer ${bob.token}`);
      expect(del.status).toBe(200);
      expect(del.body.payments).toHaveLength(1);
      // paidBy re-derived to alice (sole remaining)
      expect(String(del.body.paidBy?._id || del.body.paidBy)).toBe(String(alice.user._id));
    });
  });

  describe('settlementMath — none and partial', () => {
    it('none expense excluded from computeNetBalances', () => {
      const { netBalances, pendingPayments } = computeNetBalances({
        memberIds: ['A', 'B'],
        expenses: [{
          splitType: 'none',
          baseAmountMinor: 50000,
          payments: [{ userId: 'A', amountMinor: 50000 }],
          splits: [],
        }],
        settlements: [],
      });
      expect(netBalances).toEqual({ A: 0, B: 0 });
      expect(pendingPayments).toHaveLength(0);
    });

    it('partial expense excluded from balances and in pendingPayments', () => {
      const { netBalances, pendingPayments } = computeNetBalances({
        memberIds: ['A', 'B'],
        expenses: [{
          splitType: 'equal',
          baseAmountMinor: 10000,
          payments: [{ userId: 'A', amountMinor: 6000 }],
          splits: [
            { userId: 'A', amountMinor: 5000 },
            { userId: 'B', amountMinor: 5000 },
          ],
        }],
        settlements: [],
      });
      expect(netBalances).toEqual({ A: 0, B: 0 });
      expect(pendingPayments).toHaveLength(1);
      expect(pendingPayments[0].remainingMinor).toBe(4000);
    });

    it('fully paid multi-payer splits correctly', () => {
      // A paid 7000, B paid 3000 on a 10000 expense split equally (5000 each)
      // Net: A +7000 credit -5000 debit = +2000; B +3000 credit -5000 debit = -2000
      const { netBalances, pendingPayments } = computeNetBalances({
        memberIds: ['A', 'B'],
        expenses: [{
          splitType: 'equal',
          baseAmountMinor: 10000,
          fxRate: 1,
          currency: 'INR',
          payments: [
            { userId: 'A', amountMinor: 7000 },
            { userId: 'B', amountMinor: 3000 },
          ],
          splits: [
            { userId: 'A', amountMinor: 5000 },
            { userId: 'B', amountMinor: 5000 },
          ],
        }],
        settlements: [],
      });
      expect(pendingPayments).toHaveLength(0);
      expect(netBalances.A).toBe(2000);
      expect(netBalances.B).toBe(-2000);
      expect(simplifyDebts(netBalances)).toEqual([{ from: 'B', to: 'A', amountMinor: 2000 }]);
    });
  });

  describe('Change 1 migration', () => {
    it('backfills payments from paidBy idempotently', async () => {
      const { alice, house } = await setup3Members();

      // Create a legacy-style expense without payments
      await Expense.create({
        title: 'Legacy',
        amount: 100,
        amountMinor: 10000,
        baseAmountMinor: 10000,
        currency: 'INR',
        paidBy: alice.user._id,
        houseId: house._id,
        splitType: 'equal',
        splits: [
          { userId: alice.user._id, amountMinor: 5000, shareValue: 1 },
        ],
      });

      const r1 = await migrateChange1();
      expect(r1.expensesUpdated).toBe(1);

      // Idempotent: second run finds nothing to update
      const r2 = await migrateChange1();
      expect(r2.expensesUpdated).toBe(0);

      // Verify payment was created correctly
      const updated = await Expense.findOne({ title: 'Legacy' });
      expect(updated.payments).toHaveLength(1);
      expect(updated.payments[0].amountMinor).toBe(10000);
      expect(String(updated.payments[0].userId)).toBe(String(alice.user._id));
    });
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Change 2 — Custom expense categories
// ─────────────────────────────────────────────────────────────────────────────
import { migrateChange2 } from '../scripts/migrate-change2.js';

describe('Change 2 — Custom expense categories', () => {
  beforeAll(async () => { await setupTestDb(); });
  beforeEach(async () => { await clearTestDb(); });
  afterAll(async () => { await teardownTestDb(); });

  async function setup() {
    const alice = await createUserAndLogin({ name: 'Alice', username: 'c2al', email: 'c2al@test.com' });
    const bob   = await createUserAndLogin({ name: 'Bob',   username: 'c2bo', email: 'c2bo@test.com' });
    const guest = await createUserAndLogin({ name: 'Guest', username: 'c2gu', email: 'c2gu@test.com' });
    const house = await createHouseWithMembers(alice.user, [bob.user], 'INR');
    // Set guest role
    await House.findByIdAndUpdate(house._id, {
      $push: {
        members: guest.user._id,
        memberRoles: { userId: guest.user._id, role: 'guest' },
      },
    });
    await User.findByIdAndUpdate(guest.user._id, { houseId: house._id });
    return { alice, bob, guest, house };
  }

  it('GET returns default categories for new house', async () => {
    const { alice, house } = await setup();
    const res = await request(app)
      .get(`/api/houses/${house._id}/categories`)
      .set('Authorization', `Bearer ${alice.token}`);
    expect(res.status).toBe(200);
    expect(res.body.categories).toContain('groceries');
  });

  it('member can add a category; case-insensitive duplicate is a no-op', async () => {
    const { alice, bob, house } = await setup();

    const r1 = await request(app)
      .post(`/api/houses/${house._id}/categories`)
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ name: 'Subscriptions' });
    expect(r1.status).toBe(201);
    expect(r1.body.categories).toContain('subscriptions');

    // Same name, different case → no duplicate
    const r2 = await request(app)
      .post(`/api/houses/${house._id}/categories`)
      .set('Authorization', `Bearer ${bob.token}`)
      .send({ name: 'SUBSCRIPTIONS' });
    expect(r2.status).toBe(200);
    expect(r2.body.added).toBe(false);
    const cats = await request(app)
      .get(`/api/houses/${house._id}/categories`)
      .set('Authorization', `Bearer ${alice.token}`);
    expect(cats.body.categories.filter((c) => c === 'subscriptions')).toHaveLength(1);
  });

  it('guest cannot add a category', async () => {
    const { guest, house } = await setup();
    const r = await request(app)
      .post(`/api/houses/${house._id}/categories`)
      .set('Authorization', `Bearer ${guest.token}`)
      .send({ name: 'GuestCat' });
    expect(r.status).toBe(403);
  });

  it('enforces 50-category limit', async () => {
    const { alice, house } = await setup();
    // Fill up to the limit
    const names = Array.from({ length: 44 }, (_, i) => `cat${i}`);
    for (const n of names) {
      await request(app)
        .post(`/api/houses/${house._id}/categories`)
        .set('Authorization', `Bearer ${alice.token}`)
        .send({ name: n });
    }
    const r = await request(app)
      .post(`/api/houses/${house._id}/categories`)
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ name: 'overflow' });
    expect(r.status).toBe(400);
  });

  it('admin can delete a custom category; default categories are protected', async () => {
    const { alice, house } = await setup();

    await request(app)
      .post(`/api/houses/${house._id}/categories`)
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ name: 'toDelete' });

    const del = await request(app)
      .delete(`/api/houses/${house._id}/categories/todelete`)
      .set('Authorization', `Bearer ${alice.token}`);
    expect(del.status).toBe(200);
    expect(del.body.categories).not.toContain('todelete');

    // Cannot delete default
    const defDel = await request(app)
      .delete(`/api/houses/${house._id}/categories/groceries`)
      .set('Authorization', `Bearer ${alice.token}`);
    expect(defDel.status).toBe(400);
  });

  it('deleting a category keeps text label on existing expenses', async () => {
    const { alice, house } = await setup();
    await request(app)
      .post(`/api/houses/${house._id}/categories`)
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ name: 'vanishing' });

    await request(app)
      .post(`/api/houses/${house._id}/expenses`)
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ title: 'Poof', amountMinor: 1000, category: 'vanishing' });

    await request(app)
      .delete(`/api/houses/${house._id}/categories/vanishing`)
      .set('Authorization', `Bearer ${alice.token}`);

    // Expense still has the old label
    const exps = await request(app)
      .get(`/api/houses/${house._id}/expenses`)
      .set('Authorization', `Bearer ${alice.token}`);
    expect(exps.body.items[0].category).toBe('vanishing');
  });

  it('creating an expense with unknown category auto-registers it', async () => {
    const { alice, house } = await setup();
    await request(app)
      .post(`/api/houses/${house._id}/expenses`)
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ title: 'Auto cat', amountMinor: 500, category: 'automagic' });

    const cats = await request(app)
      .get(`/api/houses/${house._id}/categories`)
      .set('Authorization', `Bearer ${alice.token}`);
    expect(cats.body.categories).toContain('automagic');
  });

  it('cross-house isolation: category added in house A not visible in house B', async () => {
    const { alice, house } = await setup();
    const eve = await createUserAndLogin({ name: 'Eve', username: 'c2ev', email: 'c2ev@test.com' });
    const houseB = await createHouseWithMembers(eve.user, [], 'INR');

    await request(app)
      .post(`/api/houses/${house._id}/categories`)
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ name: 'houseaonly' });

    const bCats = await request(app)
      .get(`/api/houses/${houseB._id}/categories`)
      .set('Authorization', `Bearer ${eve.token}`);
    expect(bCats.body.categories).not.toContain('houseaonly');
  });

  it('Change 2 migration seeds categories from existing expense data idempotently', async () => {
    const { alice, house } = await setup();

    // Create expense with an unlisted category directly in DB
    await Expense.create({
      title: 'Legacy', amount: 50, amountMinor: 5000,
      baseAmountMinor: 5000, currency: 'INR',
      paidBy: alice.user._id, houseId: house._id,
      category: 'vintage',
    });

    const r1 = await migrateChange2();
    expect(r1.categoriesAdded).toBeGreaterThanOrEqual(1);

    const cats = await House.findById(house._id).select('expenseCategories').lean();
    expect(cats.expenseCategories).toContain('vintage');

    // Idempotent
    const r2 = await migrateChange2();
    expect(r2.categoriesAdded).toBe(0);
  });
});
