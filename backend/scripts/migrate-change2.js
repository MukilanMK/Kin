/**
 * Change 2 Migration — idempotent
 *
 * For each house, aggregates distinct category values used in its Expenses
 * that are not already in `house.expenseCategories`, then adds them.
 * Safe to run multiple times.
 */
import mongoose from 'mongoose';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import House from '../models/House.js';
import Expense from '../models/Expense.js';

const DEFAULT_CATEGORIES = [
  'rent', 'groceries', 'utilities', 'maintenance', 'internet', 'other',
];

export async function migrateChange2() {
  const houses = await House.find({}).select('_id expenseCategories').lean();
  let totalAdded = 0;

  for (const house of houses) {
    // Distinct categories used in expenses for this house
    const usedCats = await Expense.distinct('category', {
      houseId: house._id,
      deletedAt: null,
      category: { $nin: ['', null] },
    });

    const existing = new Set((house.expenseCategories || []).map((c) => c.toLowerCase()));
    const toAdd = usedCats
      .map((c) => String(c).trim().toLowerCase())
      .filter((c) => c && !existing.has(c) && !DEFAULT_CATEGORIES.includes(c));

    if (toAdd.length === 0) continue;

    await House.findByIdAndUpdate(house._id, {
      $addToSet: { expenseCategories: { $each: toAdd } },
    });
    totalAdded += toAdd.length;
  }

  return { housesProcessed: houses.length, categoriesAdded: totalAdded };
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun) {
  dotenv.config();
  if (!process.env.MONGO_URI) { console.error('MONGO_URI required'); process.exit(1); }
  mongoose.connect(process.env.MONGO_URI)
    .then(async () => {
      const result = await migrateChange2();
      console.log('Change 2 migration complete:', result);
      await mongoose.disconnect();
      process.exit(0);
    })
    .catch((err) => { console.error(err); process.exit(1); });
}
