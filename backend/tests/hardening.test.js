import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcrypt';
import app from '../app.js';
import User from '../models/User.js';
import House from '../models/House.js';
import Expense from '../models/Expense.js';
import RecurringBill from '../models/RecurringBill.js';
import Budget from '../models/Budget.js';
import { migrateEmailLowercase } from '../scripts/migrate-email-lowercase.js';
import { migrateDedupeCategories } from '../scripts/migrate-dedupe-categories.js';
import { setupTestDb, clearTestDb, teardownTestDb } from './setup.js';

describe('Hardening — Sessions, Email Case-Insensitivity, and Category Deduplication', () => {
  beforeAll(async () => {
    await setupTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
  });

  afterAll(async () => {
    await teardownTestDb();
  });

  it('authMiddleware returns 401 INVALID_TOKEN on missing/malformed/expired tokens and 401 USER_NOT_FOUND for deleted users', async () => {
    // Missing token
    const rMissing = await request(app).get('/api/auth/profile');
    expect(rMissing.status).toBe(401);
    expect(rMissing.body.code).toBe('INVALID_TOKEN');

    // Malformed token
    const rBad = await request(app)
      .get('/api/auth/profile')
      .set('Authorization', 'Bearer not.a.jwt');
    expect(rBad.status).toBe(401);
    expect(rBad.body.code).toBe('INVALID_TOKEN');

    // Expired token
    const expiredToken = jwt.sign(
      { _id: '507f1f77bcf86cd799439011', role: 'Member' },
      process.env.JWT_SECRET,
      { expiresIn: -10 }
    );
    const rExpired = await request(app)
      .get('/api/auth/profile')
      .set('Authorization', `Bearer ${expiredToken}`);
    expect(rExpired.status).toBe(401);
    expect(rExpired.body.code).toBe('INVALID_TOKEN');

    // Register & login -> 7d expiry
    await request(app).post('/api/auth/register').send({
      name: 'Session User',
      username: 'sessuser',
      email: 'sess@example.com',
      password: 'Password123!',
      dob: '1998-01-01',
      age: 28,
      gender: 'Other',
    });
    const loginRes = await request(app).post('/api/auth/login').send({
      email: 'sess@example.com',
      password: 'Password123!',
    });
    expect(loginRes.status).toBe(200);
    const decoded = jwt.decode(loginRes.body.token);
    expect(decoded.exp - decoded.iat).toBe(7 * 24 * 3600);

    // Delete user from DB -> 401 USER_NOT_FOUND
    await User.deleteOne({ email: 'sess@example.com' });
    const rDeleted = await request(app)
      .get('/api/auth/profile')
      .set('Authorization', `Bearer ${loginRes.body.token}`);
    expect(rDeleted.status).toBe(401);
    expect(rDeleted.body.code).toBe('USER_NOT_FOUND');
  });

  it('normalizes email case on register/login, blocks case-variant duplicate signup, and migrates safely', async () => {
    // Invalid email rejected
    const badEmail = await request(app).post('/api/auth/register').send({
      name: 'Bad',
      username: 'badmail',
      email: 'not-an-email',
      password: 'Password123!',
      dob: '1998-01-01',
      age: 28,
      gender: 'Other',
    });
    expect(badEmail.status).toBe(400);

    // Register with mixed case
    const reg = await request(app).post('/api/auth/register').send({
      name: 'Alice',
      username: 'AliceUser',
      email: '  Alice.Smith@Example.COM ',
      password: 'Password123!',
      dob: '1998-01-01',
      age: 28,
      gender: 'Female',
    });
    expect(reg.status).toBe(201);

    // Case-variant registration fails
    const dup = await request(app).post('/api/auth/register').send({
      name: 'Alice 2',
      username: 'alice2',
      email: 'alice.smith@example.com',
      password: 'Password123!',
      dob: '1998-01-01',
      age: 28,
      gender: 'Female',
    });
    expect(dup.status).toBe(400);

    // Login with different casing works
    const login = await request(app).post('/api/auth/login').send({
      email: 'ALICE.SMITH@example.com',
      password: 'Password123!',
    });
    expect(login.status).toBe(200);
    expect(login.body.user.email).toBe('alice.smith@example.com');

    // Migration: insert raw uppercase & colliding emails directly into collection
    const hash = await bcrypt.hash('pass', 10);
    await User.collection.insertMany([
      {
        name: 'Legacy',
        username: 'legacy1',
        email: 'Legacy@Example.COM',
        passwordHash: hash,
        dob: new Date('1995-01-01'),
        age: 30,
        gender: 'Other',
      },
      {
        name: 'Col1',
        username: 'col1',
        email: 'Dup@Test.com',
        passwordHash: hash,
        dob: new Date('1995-01-01'),
        age: 30,
        gender: 'Other',
      },
      {
        name: 'Col2',
        username: 'col2',
        email: 'dup@test.com',
        passwordHash: hash,
        dob: new Date('1995-01-01'),
        age: 30,
        gender: 'Other',
      },
    ]);

    const res = await migrateEmailLowercase();
    expect(res.updated).toBe(1);
    expect(res.collisions).toHaveLength(1);
    expect(res.collisions[0].normalizedEmail).toBe('dup@test.com');
    // Colliding accounts were NOT merged or deleted
    expect(await User.countDocuments({ username: { $in: ['col1', 'col2'] } })).toBe(2);
    // Idempotent second run
    const res2 = await migrateEmailLowercase();
    expect(res2.updated).toBe(0);
  });

  it('deduplicates categories case-insensitively on server and migrates duplicate house categories', async () => {
    const hash = await bcrypt.hash('Password123!', 10);
    const admin = await User.create({
      name: 'CatAdmin',
      username: 'catadmin',
      email: 'catadmin@test.com',
      passwordHash: hash,
      dob: new Date('1998-01-01'),
      age: 28,
      gender: 'Other',
    });

    const house = await House.create({
      houseName: 'Cat House',
      address: '10 Cat Rd',
      uniqueCode: 'CAT001',
      adminId: admin._id,
      members: [admin._id],
      memberRoles: [{ userId: admin._id, role: 'admin' }],
      expenseCategories: ['rent', 'Groceries', 'groceries', 'Other', 'other', 'PETS', 'pets'],
    });
    await User.findByIdAndUpdate(admin._id, { houseId: house._id, role: 'Admin' });

    await Expense.create({
      title: 'Cat food',
      amount: 500,
      amountMinor: 50000,
      currency: 'INR',
      baseAmountMinor: 50000,
      paidBy: admin._id,
      createdBy: admin._id,
      houseId: house._id,
      category: 'PETS',
    });

    await RecurringBill.create({
      houseId: house._id,
      name: 'Internet',
      amountMinor: 100000,
      currency: 'INR',
      category: 'Other',
      nextDueDate: new Date(),
      createdBy: admin._id,
    });

    await Budget.collection.insertMany([
      { houseId: house._id, category: 'Groceries', limitMinor: 50000, updatedAt: new Date('2026-01-01') },
      { houseId: house._id, category: 'groceries', limitMinor: 60000, updatedAt: new Date('2026-01-02') },
    ]);

    const loginRes = await request(app).post('/api/auth/login').send({
      email: 'catadmin@test.com',
      password: 'Password123!',
    });

    // Server GET /categories deduplicates case-insensitively
    const catsRes = await request(app)
      .get(`/api/houses/${house._id}/categories`)
      .set('Authorization', `Bearer ${loginRes.body.token}`);
    expect(catsRes.status).toBe(200);
    expect(catsRes.body.categories).toEqual(['rent', 'groceries', 'other', 'pets']);

    // Migration cleans up DB records idempotently
    const mig1 = await migrateDedupeCategories();
    expect(mig1.housesUpdated).toBe(1);
    expect(mig1.budgetsMerged).toBe(1);

    const updatedHouse = await House.findById(house._id).lean();
    expect(updatedHouse.expenseCategories).toEqual(['rent', 'groceries', 'other', 'pets']);
    expect(await Budget.countDocuments({ houseId: house._id })).toBe(1);

    const mig2 = await migrateDedupeCategories();
    expect(mig2.housesUpdated).toBe(0);
    expect(mig2.budgetsMerged).toBe(0);
  });
});
