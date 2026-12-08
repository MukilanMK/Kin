/**
 * migrate-email-lowercase.js
 *
 * Idempotent migration to trim and lowercase existing user emails.
 * If two or more accounts would collide after lowercasing, does NOT merge or delete them;
 * prints the colliding accounts so an operator can resolve them manually.
 *
 * Usage:
 *   node backend/scripts/migrate-email-lowercase.js
 */
import mongoose from 'mongoose';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import User from '../models/User.js';

export async function migrateEmailLowercase() {
  const users = await User.find({}).select('_id name username email').lean();

  // Group by normalized email to detect collisions before writing
  const groups = new Map();
  for (const u of users) {
    const norm = String(u.email || '').trim().toLowerCase();
    if (!groups.has(norm)) groups.set(norm, []);
    groups.get(norm).push(u);
  }

  const collisions = [];
  let updated = 0;
  let skipped = 0;

  for (const [normEmail, list] of groups.entries()) {
    if (list.length > 1) {
      collisions.push({ normalizedEmail: normEmail, accounts: list });
      console.warn(
        `[COLLISION] ${list.length} accounts map to "${normEmail}" — skipping (resolve manually):`,
        list.map((a) => ({ _id: String(a._id), username: a.username, email: a.email }))
      );
      skipped += list.length;
      continue;
    }

    const u = list[0];
    if (u.email !== normEmail) {
      await User.updateOne({ _id: u._id }, { $set: { email: normEmail } });
      updated += 1;
    }
  }

  return { total: users.length, updated, skipped, collisions };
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
      const result = await migrateEmailLowercase();
      console.log('Email lowercase migration complete:', {
        total: result.total,
        updated: result.updated,
        skipped: result.skipped,
        collisionCount: result.collisions.length,
      });
      await mongoose.disconnect();
      process.exit(result.collisions.length > 0 ? 1 : 0);
    })
    .catch((err) => {
      console.error('Email lowercase migration failed:', err);
      process.exit(1);
    });
}
