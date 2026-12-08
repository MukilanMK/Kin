/**
 * migrate-dedupe-categories.js
 *
 * Idempotent migration that merges duplicate category names per house
 * (case-insensitive, trimmed, lowercased) across:
 *   - House.expenseCategories
 *   - Expense.category
 *   - RecurringBill.category
 *   - Budget.category (merges duplicate Budget docs per house if any exist)
 *
 * Usage:
 *   node backend/scripts/migrate-dedupe-categories.js
 */
import mongoose from 'mongoose';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import House from '../models/House.js';
import Expense from '../models/Expense.js';
import RecurringBill from '../models/RecurringBill.js';
import Budget from '../models/Budget.js';
import { dedupeCategories } from '../routes/categories.js';

export async function migrateDedupeCategories() {
  const houses = await House.find({}).select('_id expenseCategories').lean();
  let housesUpdated = 0;
  let expensesUpdated = 0;
  let billsUpdated = 0;
  let budgetsMerged = 0;

  for (const h of houses) {
    const raw = h.expenseCategories || [];
    const deduped = dedupeCategories(raw);
    const changed =
      deduped.length !== raw.length ||
      deduped.some((c, i) => c !== raw[i]);

    if (changed) {
      await House.updateOne({ _id: h._id }, { $set: { expenseCategories: deduped } });
      housesUpdated += 1;
    }

    // Normalize Expense.category
    const expenses = await Expense.find({ houseId: h._id }).select('_id category').lean();
    for (const exp of expenses) {
      const norm = String(exp.category || 'other').trim().toLowerCase() || 'other';
      if (exp.category !== norm) {
        await Expense.updateOne({ _id: exp._id }, { $set: { category: norm } });
        expensesUpdated += 1;
      }
    }

    // Normalize RecurringBill.category
    const bills = await RecurringBill.find({ houseId: h._id }).select('_id category').lean();
    for (const bill of bills) {
      const norm = String(bill.category || 'utilities').trim().toLowerCase() || 'utilities';
      if (bill.category !== norm) {
        await RecurringBill.updateOne({ _id: bill._id }, { $set: { category: norm } });
        billsUpdated += 1;
      }
    }

    // Merge duplicate Budget documents per house
    const budgets = await Budget.find({ houseId: h._id }).sort({ updatedAt: -1 }).lean();
    const seenBudgets = new Map();
    for (const b of budgets) {
      const norm = String(b.category || '').trim().toLowerCase();
      if (!seenBudgets.has(norm)) {
        seenBudgets.set(norm, b);
        if (b.category !== norm) {
          await Budget.updateOne({ _id: b._id }, { $set: { category: norm } });
        }
      } else {
        await Budget.deleteOne({ _id: b._id });
        budgetsMerged += 1;
      }
    }
  }

  return { houses: houses.length, housesUpdated, expensesUpdated, billsUpdated, budgetsMerged };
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
      const result = await migrateDedupeCategories();
      console.log('Category deduplication migration complete:', result);
      await mongoose.disconnect();
      process.exit(0);
    })
    .catch((err) => {
      console.error('Category deduplication migration failed:', err);
      process.exit(1);
    });
}
