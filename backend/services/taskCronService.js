import ChoreTemplate from '../models/ChoreTemplate.js';
import Task from '../models/Task.js';
import House from '../models/House.js';
import User from '../models/User.js';
import { isUserAway } from '../utils/away.js';
import { isTaskDone } from '../config/gamification.js';
import { notify } from './notificationService.js';
import activityService from './activityService.js';

export function advanceChoreDate(dateInput, frequency, intervalDays = 7) {
  const d = new Date(dateInput);
  if (frequency === 'daily') {
    d.setUTCDate(d.getUTCDate() + 1);
  } else if (frequency === 'weekly') {
    d.setUTCDate(d.getUTCDate() + 7);
  } else {
    d.setUTCDate(d.getUTCDate() + Math.max(1, Number(intervalDays) || 7));
  }
  return d;
}

/**
 * Generates due instances for active auto-rotating chore templates,
 * skipping any away members and recording skips in `skipHistory`.
 */
export async function runChoreRotationCron(now = new Date()) {
  const templates = await ChoreTemplate.find({
    active: true,
    nextRunDate: { $lte: now },
  });

  let createdCount = 0;
  let skippedCount = 0;

  for (const tpl of templates) {
    if (!tpl.rotationOrder || tpl.rotationOrder.length === 0) continue;

    const users = await User.find({ _id: { $in: tpl.rotationOrder } })
      .select('_id name awayPeriods')
      .lean();
    const userMap = new Map(users.map((u) => [String(u._id), u]));

    const len = tpl.rotationOrder.length;
    const startIdx = tpl.currentIndex % len;
    let chosenUser = null;
    let chosenIdx = startIdx;

    for (let offset = 0; offset < len; offset += 1) {
      const idx = (startIdx + offset) % len;
      const candidateId = String(tpl.rotationOrder[idx]);
      const candidate = userMap.get(candidateId);
      if (!candidate) continue;

      if (isUserAway(candidate, now)) {
        tpl.skipHistory.push({
          skippedUserId: candidate._id,
          reason: 'away',
          date: now,
        });
        skippedCount += 1;
      } else {
        chosenUser = candidate;
        chosenIdx = idx;
        break;
      }
    }

    // Advance nextRunDate even if everyone was away so we don't spin infinitely
    const dueAt = new Date(tpl.nextRunDate);
    tpl.nextRunDate = advanceChoreDate(tpl.nextRunDate, tpl.frequency, tpl.intervalDays);

    if (chosenUser) {
      const task = await Task.create({
        title: tpl.name,
        description: tpl.description || 'Auto-rotated chore',
        status: 'todo',
        priority: tpl.priority || 'medium',
        assignedTo: chosenUser._id,
        assignees: [chosenUser._id],
        dueAt,
        houseId: tpl.houseId,
        createdBy: tpl.createdBy,
        choreTemplateId: tpl._id,
      });

      await House.findByIdAndUpdate(tpl.houseId, { $addToSet: { tasks: task._id } });

      tpl.currentIndex = (chosenIdx + 1) % len;
      createdCount += 1;

      await notify([chosenUser._id], {
        houseId: tpl.houseId,
        type: 'task_assigned',
        title: `Chore assigned: ${tpl.name}`,
        body: `Your turn in the rotation (due ${dueAt.toLocaleDateString()}).`,
        link: { route: '/tasks', entityType: 'task', entityId: task._id },
        dedupeKey: `chore_assigned:${tpl._id}:${dueAt.toISOString().slice(0, 10)}`,
      });

      await activityService.log(
        tpl.houseId,
        chosenUser._id,
        'chore_assigned',
        { entityType: 'task', entityId: task._id, label: tpl.name },
        `Rotated chore "${tpl.name}" assigned to ${chosenUser.name}`
      );
    }

    await tpl.save();
  }

  return { createdCount, skippedCount };
}

/**
 * Sends deduped `task_due_soon` (configurable lead time + 1h) and `task_overdue`
 * notifications, automatically skipping away members via notificationService.
 */
export async function runTaskRemindersCron(now = new Date()) {
  const openTasks = await Task.find({
    status: { $nin: ['done', 'Done'] },
    dueAt: { $ne: null },
  }).lean();

  if (openTasks.length === 0) return { dueSoon: 0, overdue: 0 };

  const houseIds = [...new Set(openTasks.map((t) => String(t.houseId)).filter(Boolean))];
  const houses = await House.find({ _id: { $in: houseIds } })
    .select('_id taskReminderLeadHours')
    .lean();
  const leadMap = new Map(houses.map((h) => [String(h._id), h.taskReminderLeadHours || 24]));

  const dayKey = now.toISOString().slice(0, 10);
  let dueSoon = 0;
  let overdue = 0;

  for (const task of openTasks) {
    if (isTaskDone(task)) continue;
    const assigneeIds = [
      ...(task.assignees || []).map(String),
      ...(task.assignedTo ? [String(task.assignedTo)] : []),
    ];
    if (assigneeIds.length === 0) continue;

    const dueMs = new Date(task.dueAt).getTime();
    const diffMs = dueMs - now.getTime();
    const leadHours = leadMap.get(String(task.houseId)) || 24;

    if (diffMs < 0) {
      const res = await notify(assigneeIds, {
        houseId: task.houseId,
        type: 'task_overdue',
        title: `Overdue: ${task.title}`,
        body: `Was due ${new Date(task.dueAt).toLocaleString()}`,
        link: { route: '/tasks', entityType: 'task', entityId: task._id },
        dedupeKey: `task_overdue:${task._id}:${dayKey}`,
      });
      overdue += res.created || 0;
    } else {
      // Configurable lead time window (e.g. 24h) and 1h window
      const windows = [
        { key: `${leadHours}h`, ms: leadHours * 3600_000, label: `${leadHours}h` },
        { key: '1h', ms: 3600_000, label: '1 hour' },
      ];
      for (const w of windows) {
        if (diffMs <= w.ms) {
          const res = await notify(assigneeIds, {
            houseId: task.houseId,
            type: 'task_due_soon',
            title: `Due soon (${w.label}): ${task.title}`,
            body: `Due ${new Date(task.dueAt).toLocaleString()}`,
            link: { route: '/tasks', entityType: 'task', entityId: task._id },
            dedupeKey: `task_due_soon:${task._id}:${w.key}`,
          });
          dueSoon += res.created || 0;
        }
      }
    }
  }

  return { dueSoon, overdue };
}
