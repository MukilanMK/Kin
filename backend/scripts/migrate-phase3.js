import mongoose from 'mongoose';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import Task from '../models/Task.js';
import House from '../models/House.js';
import { normalizePriority, normalizeStatus } from '../config/gamification.js';

/**
 * Idempotent migration for Phase 3:
 * Normalizes legacy Task statuses/priorities, syncs `assignees` from `assignedTo`,
 * and sets default `taskLabels` on Houses.
 */
export async function migratePhase3() {
  const houseRes = await House.updateMany(
    { $or: [{ taskLabels: { $exists: false } }, { taskLabels: { $size: 0 } }] },
    {
      $set: {
        taskLabels: [
          { name: 'cleaning', color: 'accent' },
          { name: 'kitchen', color: 'warning' },
          { name: 'errands', color: 'success' },
          { name: 'repairs', color: 'danger' },
        ],
        taskReminderLeadHours: 24,
      },
    }
  );

  const tasks = await Task.find({});
  let tasksUpdated = 0;

  for (const task of tasks) {
    let changed = false;
    const normStatus = normalizeStatus(task.status);
    if (task.status !== normStatus) {
      task.status = normStatus;
      changed = true;
    }

    const normPrio = normalizePriority(task.priority);
    if (task.priority !== normPrio) {
      task.priority = normPrio;
      changed = true;
    }

    if (task.assignedTo && (!task.assignees || task.assignees.length === 0)) {
      task.assignees = [task.assignedTo];
      changed = true;
    }

    if (normStatus === 'done' && !task.completedAt) {
      task.completedAt = task.updatedAt || new Date();
      changed = true;
    }

    if (changed) {
      await task.save();
      tasksUpdated += 1;
    }
  }

  return {
    housesUpdated: houseRes.modifiedCount ?? 0,
    tasksUpdated,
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
      const result = await migratePhase3();
      console.log('Phase 3 migration complete:', result);
      await mongoose.disconnect();
      process.exit(0);
    })
    .catch((err) => {
      console.error('Phase 3 migration failed:', err);
      process.exit(1);
    });
}
