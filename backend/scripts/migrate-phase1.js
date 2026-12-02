import mongoose from 'mongoose';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import House from '../models/House.js';

/**
 * Idempotent migration for Phase 1:
 * Backfills `memberRoles` on existing Houses from `adminId` and `members`,
 * and sets `requireInviteApproval: false` if missing.
 */
export async function migratePhase1() {
  const houses = await House.find({});
  let housesUpdated = 0;

  for (const house of houses) {
    let changed = false;

    if (typeof house.requireInviteApproval !== 'boolean') {
      house.requireInviteApproval = false;
      changed = true;
    }

    const existingMap = new Map(
      (house.memberRoles || []).map((r) => [String(r.userId), r.role])
    );

    const adminStr = house.adminId ? String(house.adminId) : null;
    if (adminStr && existingMap.get(adminStr) !== 'admin') {
      existingMap.set(adminStr, 'admin');
      changed = true;
    }

    for (const memberId of house.members || []) {
      const mStr = String(memberId);
      if (!existingMap.has(mStr)) {
        existingMap.set(mStr, mStr === adminStr ? 'admin' : 'member');
        changed = true;
      }
    }

    if (changed) {
      house.memberRoles = Array.from(existingMap.entries()).map(([userId, role]) => ({
        userId,
        role,
      }));
      await house.save();
      housesUpdated += 1;
    }
  }

  return { housesUpdated };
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
      const result = await migratePhase1();
      console.log('Phase 1 migration complete:', result);
      await mongoose.disconnect();
      process.exit(0);
    })
    .catch((err) => {
      console.error('Phase 1 migration failed:', err);
      process.exit(1);
    });
}
