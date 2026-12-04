/**
 * Change 1 Migration — idempotent
 *
 * For every existing Expense that has `paidBy` set but an empty `payments` array,
 * create one payment entry covering the full baseAmountMinor.
 *
 * Also sets `defaultSplitType: 'equal'` on any House that lacks it (i.e. all
 * existing houses keep equal split as default).
 *
 * Safe to run multiple times — skips expenses that already have payments.
 */
import mongoose from 'mongoose';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import Expense from '../models/Expense.js';
import House from '../models/House.js';

export async function migrateChange1() {
  // 1. Backfill payments[] on existing expenses
  const expenses = await Expense.find({
    deletedAt: null,
    paidBy: { $exists: true, $ne: null },
    $or: [
      { payments: { $exists: false } },
      { payments: { $size: 0 } },
    ],
  });

  let expensesUpdated = 0;
  for (const exp of expenses) {
    const total = Number.isFinite(exp.baseAmountMinor) && exp.baseAmountMinor !== null
      ? exp.baseAmountMinor
      : 0;

    if (total <= 0) continue; // skip zero-amount edge cases

    exp.payments = [{
      userId: exp.paidBy,
      amountMinor: total,
      note: '',
      paidAt: exp.date || exp.createdAt || new Date(),
    }];

    // paidBy already set — no need to call syncPaidBy()
    await exp.save();
    expensesUpdated += 1;
  }

  // 2. Ensure all houses have defaultSplitType
  const housesUpdated = await House.updateMany(
    { $or: [{ defaultSplitType: { $exists: false } }, { defaultSplitType: null }] },
    { $set: { defaultSplitType: 'equal' } }
  );

  return {
    expensesUpdated,
    housesDefaultSplitTypeSet: housesUpdated.modifiedCount ?? 0,
  };
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun) {
  dotenv.config();
  if (!process.env.MONGO_URI) {
    console.error('MONGO_URI is required');
    process.exit(1);
  }
  mongoose
    .connect(process.env.MONGO_URI)
    .then(async () => {
      const result = await migrateChange1();
      console.log('Change 1 migration complete:', result);
      await mongoose.disconnect();
      process.exit(0);
    })
    .catch((err) => {
      console.error('Change 1 migration failed:', err);
      process.exit(1);
    });
}
