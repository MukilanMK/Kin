import mongoose from 'mongoose';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import Expense from '../models/Expense.js';
import House from '../models/House.js';
import { toMinor } from '../utils/money.js';
import { distributeMinor } from '../utils/money.js';

/**
 * Idempotent migration for Phase 2:
 * Backfills `amountMinor`, `currency`, `fxRate`, `baseAmountMinor`, `splitType`,
 * and equal `splits` on existing house Expense docs, plus default `expenseCategories` on Houses.
 */
export async function migratePhase2() {
  const houses = await House.find({}).lean();
  const houseMap = new Map(houses.map((h) => [String(h._id), h]));

  const houseUpdate = await House.updateMany(
    { $or: [{ expenseCategories: { $exists: false } }, { expenseCategories: { $size: 0 } }] },
    { $set: { expenseCategories: ['rent', 'groceries', 'utilities', 'maintenance', 'internet', 'other'] } }
  );

  const expenses = await Expense.find({
    $or: [{ amountMinor: null }, { amountMinor: { $exists: false } }, { baseAmountMinor: null }],
  });

  let expensesUpdated = 0;
  for (const exp of expenses) {
    const house = exp.houseId ? houseMap.get(String(exp.houseId)) : null;
    const baseCurrency = house?.baseCurrency || 'INR';
    const minor = toMinor(exp.amount || 0, baseCurrency);

    exp.currency = exp.currency || baseCurrency;
    exp.fxRate = exp.fxRate || 1;
    exp.amountMinor = minor;
    exp.baseAmountMinor = minor;
    exp.splitType = exp.splitType || 'equal';
    if (!exp.createdBy && exp.paidBy) {
      exp.createdBy = exp.paidBy;
    }

    if ((!exp.splits || exp.splits.length === 0) && house?.members?.length > 0) {
      const shares = distributeMinor(minor, house.members.length);
      exp.splits = house.members.map((mId, idx) => ({
        userId: mId,
        amountMinor: shares[idx],
        shareValue: 1,
      }));
    }

    await exp.save();
    expensesUpdated += 1;
  }

  return {
    housesUpdated: houseUpdate.modifiedCount ?? 0,
    expensesUpdated,
  };
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun) {
  dotenv.config();
  if (!process.env.MONGO_URI) {
    console.error('MONGO_URI is required to run migration');
    process.exit(1);
  }
  mongoose
    .connect(process.env.MONGO_URI)
    .then(async () => {
      const result = await migratePhase2();
      console.log('Phase 2 migration complete:', result);
      await mongoose.disconnect();
      process.exit(0);
    })
    .catch((err) => {
      console.error('Phase 2 migration failed:', err);
      process.exit(1);
    });
}
