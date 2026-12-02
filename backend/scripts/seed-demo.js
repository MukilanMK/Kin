import mongoose from 'mongoose';
import bcrypt from 'bcrypt';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import User from '../models/User.js';
import House from '../models/House.js';
import Community from '../models/Community.js';
import Expense from '../models/Expense.js';
import Task from '../models/Task.js';
import ChoreTemplate from '../models/ChoreTemplate.js';
import RecurringBill from '../models/RecurringBill.js';
import Notice from '../models/Notice.js';
import Poll from '../models/Poll.js';

async function upsertUser({ name, username, email, role, preferredCurrency, passwordHash }) {
  let user = await User.findOne({ email });
  if (!user) {
    user = await User.create({
      name,
      username,
      email,
      passwordHash,
      dob: new Date('1996-05-15'),
      age: 29,
      gender: 'Other',
      role,
      preferredCurrency,
    });
  }
  return user;
}

/**
 * Idempotent demo dataset seeder:
 * 2 houses (Maple House in INR, Cedar Loft in USD), 4 users, 1 colony,
 * INR + USD expenses, tasks, rotating chore, recurring bill, pinned notice, and open poll.
 */
export async function seedDemo() {
  const passwordHash = await bcrypt.hash('Password123!', 10);

  const anu = await upsertUser({
    name: 'Anu',
    username: 'anu',
    email: 'anu@kin.demo',
    role: 'Admin',
    preferredCurrency: 'INR',
    passwordHash,
  });
  const ravi = await upsertUser({
    name: 'Ravi',
    username: 'ravi',
    email: 'ravi@kin.demo',
    role: 'Member',
    preferredCurrency: 'INR',
    passwordHash,
  });
  const sara = await upsertUser({
    name: 'Sara',
    username: 'sara',
    email: 'sara@kin.demo',
    role: 'Admin',
    preferredCurrency: 'USD',
    passwordHash,
  });
  const kabir = await upsertUser({
    name: 'Kabir',
    username: 'kabir',
    email: 'kabir@kin.demo',
    role: 'Member',
    preferredCurrency: 'USD',
    passwordHash,
  });

  let maple = await House.findOne({ uniqueCode: 'DEMO01' });
  if (!maple) {
    maple = await House.create({
      houseName: 'Maple House',
      address: '12 Oakwood Lane, Bengaluru',
      uniqueCode: 'DEMO01',
      adminId: anu._id,
      baseCurrency: 'INR',
      members: [anu._id, ravi._id],
      memberRoles: [
        { userId: anu._id, role: 'admin' },
        { userId: ravi._id, role: 'member' },
      ],
    });
  }

  let cedar = await House.findOne({ uniqueCode: 'DEMO02' });
  if (!cedar) {
    cedar = await House.create({
      houseName: 'Cedar Loft',
      address: '45 Cedar Ave, Seattle',
      uniqueCode: 'DEMO02',
      adminId: sara._id,
      baseCurrency: 'USD',
      members: [sara._id, kabir._id],
      memberRoles: [
        { userId: sara._id, role: 'admin' },
        { userId: kabir._id, role: 'member' },
      ],
    });
  }

  let colony = await Community.findOne({ uniqueCode: 'COLONY01' });
  if (!colony) {
    colony = await Community.create({
      communityName: 'Oakwood Colony',
      address: 'Oakwood Residential Enclave',
      uniqueCode: 'COLONY01',
      adminId: anu._id,
      baseCurrency: 'INR',
      houses: [maple._id, cedar._id],
      houseReps: [
        { houseId: maple._id, userId: anu._id },
        { houseId: cedar._id, userId: sara._id },
      ],
      announcements: [
        {
          title: 'Sunday Courtyard Cleanup',
          message: 'Meet near Block A gate at 9 AM with gloves.',
          postedBy: anu._id,
          pinned: true,
        },
      ],
    });
  }

  await User.updateOne({ _id: anu._id }, { $set: { houseId: maple._id, role: 'Admin' } });
  await User.updateOne({ _id: ravi._id }, { $set: { houseId: maple._id, role: 'Member' } });
  await User.updateOne({ _id: sara._id }, { $set: { houseId: cedar._id, role: 'Admin' } });
  await User.updateOne({ _id: kabir._id }, { $set: { houseId: cedar._id, role: 'Member' } });
  await House.updateOne({ _id: maple._id }, { $set: { communityId: colony._id } });
  await House.updateOne({ _id: cedar._id }, { $set: { communityId: colony._id } });

  // Expenses in INR (Maple House) & USD (Cedar Loft)
  const existingMapleExp = await Expense.findOne({ houseId: maple._id, title: 'Weekly Vegetables & Milk' });
  if (!existingMapleExp) {
    await Expense.create({
      title: 'Weekly Vegetables & Milk',
      amount: 1200,
      amountMinor: 120000,
      currency: 'INR',
      fxRate: 1,
      baseAmountMinor: 120000,
      splitType: 'equal',
      splits: [
        { userId: anu._id, amountMinor: 60000, shareValue: 1 },
        { userId: ravi._id, amountMinor: 60000, shareValue: 1 },
      ],
      paidBy: anu._id,
      createdBy: anu._id,
      houseId: maple._id,
      category: 'groceries',
    });
  }

  const existingCedarExp = await Expense.findOne({ houseId: cedar._id, title: 'Utility & Electricity' });
  if (!existingCedarExp) {
    await Expense.create({
      title: 'Utility & Electricity',
      amount: 84,
      amountMinor: 8400,
      currency: 'USD',
      fxRate: 1,
      baseAmountMinor: 8400,
      splitType: 'equal',
      splits: [
        { userId: sara._id, amountMinor: 4200, shareValue: 1 },
        { userId: kabir._id, amountMinor: 4200, shareValue: 1 },
      ],
      paidBy: sara._id,
      createdBy: sara._id,
      houseId: cedar._id,
      category: 'utilities',
    });
  }

  // Tasks & rotating chore
  const tomorrow = new Date(Date.now() + 24 * 3600_000);
  const existingTask = await Task.findOne({ houseId: maple._id, title: 'Clean kitchen counters' });
  if (!existingTask) {
    await Task.create({
      title: 'Clean kitchen counters',
      description: 'Wipe stove and sink before evening',
      status: 'todo',
      priority: 'medium',
      assignedTo: anu._id,
      assignees: [anu._id],
      labels: ['kitchen'],
      dueAt: tomorrow,
      createdBy: anu._id,
      houseId: maple._id,
    });
  }

  const existingDoneTask = await Task.findOne({ houseId: maple._id, title: 'Restock dish soap' });
  if (!existingDoneTask) {
    await Task.create({
      title: 'Restock dish soap',
      status: 'done',
      priority: 'low',
      assignedTo: ravi._id,
      assignees: [ravi._id],
      labels: ['errands'],
      completedAt: new Date(),
      completedBy: ravi._id,
      createdBy: ravi._id,
      houseId: maple._id,
    });
  }

  const existingChore = await ChoreTemplate.findOne({ houseId: maple._id, name: 'Take out trash' });
  if (!existingChore) {
    await ChoreTemplate.create({
      houseId: maple._id,
      name: 'Take out trash',
      description: 'Separate dry and wet waste bins',
      frequency: 'weekly',
      intervalDays: 7,
      priority: 'medium',
      rotationOrder: [anu._id, ravi._id],
      currentIndex: 0,
      nextRunDate: tomorrow,
      active: true,
      createdBy: anu._id,
    });
  }

  // Recurring bill
  const existingBill = await RecurringBill.findOne({ houseId: maple._id, name: 'Fiber Internet' });
  if (!existingBill) {
    await RecurringBill.create({
      houseId: maple._id,
      name: 'Fiber Internet',
      amountMinor: 99900,
      currency: 'INR',
      category: 'internet',
      frequency: 'monthly',
      intervalDays: 30,
      nextDueDate: new Date(Date.now() + 3 * 24 * 3600_000),
      splitType: 'equal',
      participants: [anu._id, ravi._id],
      payerRotation: [anu._id, ravi._id],
      createdBy: anu._id,
      instances: [{ dueDate: new Date(Date.now() + 3 * 24 * 3600_000), amountMinor: 99900, status: 'upcoming' }],
    });
  }

  // Pinned notice
  const existingNotice = await Notice.findOne({ houseId: maple._id, title: 'Welcome to Maple House' });
  if (!existingNotice) {
    await Notice.create({
      houseId: maple._id,
      authorId: anu._id,
      title: 'Welcome to Maple House',
      body: 'Wi-Fi password is on the fridge magnet. Log shared expenses in Ledger.',
      pinned: true,
      pinnedAt: new Date(),
      pinnedBy: anu._id,
    });
  }

  // Open poll
  const existingPoll = await Poll.findOne({ houseId: maple._id, question: 'Weekend house dinner?' });
  if (!existingPoll) {
    await Poll.create({
      houseId: maple._id,
      createdBy: anu._id,
      question: 'Weekend house dinner?',
      options: [
        { text: 'Saturday 8 PM', votes: [anu._id] },
        { text: 'Sunday 7 PM', votes: [] },
      ],
      unitMode: 'member',
    });
  }

  return {
    houses: [maple.houseName, cedar.houseName],
    colony: colony.communityName,
    users: [anu.email, ravi.email, sara.email, kabir.email],
    demoPassword: 'Password123!',
  };
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun) {
  dotenv.config();
  if (!process.env.MONGO_URI) {
    console.error('MONGO_URI is required to run seed-demo');
    process.exit(1);
  }
  mongoose
    .connect(process.env.MONGO_URI)
    .then(async () => {
      const result = await seedDemo();
      console.log('Demo seed complete:', result);
      await mongoose.disconnect();
      process.exit(0);
    })
    .catch((err) => {
      console.error('Demo seed failed:', err);
      process.exit(1);
    });
}
