import mongoose from 'mongoose';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import User from '../models/User.js';
import House from '../models/House.js';
import { DEFAULT_CURRENCY } from '../config/currencies.js';

/**
 * Idempotent migration: ensures all existing Users have `preferredCurrency`
 * and all existing Houses have `baseCurrency` defaulting to INR.
 */
export async function migrateCurrency() {
  const userResult = await User.updateMany(
    { $or: [{ preferredCurrency: { $exists: false } }, { preferredCurrency: null }, { preferredCurrency: '' }] },
    { $set: { preferredCurrency: DEFAULT_CURRENCY } }
  );

  const houseResult = await House.updateMany(
    { $or: [{ baseCurrency: { $exists: false } }, { baseCurrency: null }, { baseCurrency: '' }] },
    { $set: { baseCurrency: DEFAULT_CURRENCY } }
  );

  return {
    usersModified: userResult.modifiedCount ?? 0,
    housesModified: houseResult.modifiedCount ?? 0,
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
      const result = await migrateCurrency();
      console.log('Currency migration complete:', result);
      await mongoose.disconnect();
      process.exit(0);
    })
    .catch((err) => {
      console.error('Currency migration failed:', err);
      process.exit(1);
    });
}
