import { isUserAway } from './away.js';
import { isTaskDone, normalizePriority, PRIORITY_FAIRNESS_WEIGHTS } from '../config/gamification.js';

function getTaskAssigneeIds(task) {
  const set = new Set();
  if (task.assignedTo) set.add(String(task.assignedTo._id || task.assignedTo));
  for (const a of task.assignees || []) {
    set.add(String(a._id || a));
  }
  return Array.from(set);
}

/**
 * Rule-based fair assignment (no ML):
 * Ranks non-away members by:
 *   1. Fewest open tasks
 *   2. Lowest priority-weighted completed count in the last 30 days
 *   3. Longest time since last assigned (oldest lastAssignedAt, or never assigned first)
 */
export function suggestFairAssignee({ members = [], tasks = [], now = new Date() }) {
  const eligible = members.filter((m) => !isUserAway(m, now));
  if (eligible.length === 0) {
    return { suggested: null, candidates: [] };
  }

  const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
  const stats = new Map();

  for (const m of eligible) {
    stats.set(String(m._id), {
      userId: String(m._id),
      name: m.name,
      username: m.username,
      openTasks: 0,
      weightedCompleted30d: 0,
      lastAssignedAt: 0,
    });
  }

  for (const task of tasks) {
    const assigneeIds = getTaskAssigneeIds(task);
    const done = isTaskDone(task);
    const createdTs = task.createdAt ? new Date(task.createdAt).getTime() : 0;
    const completedTs = task.completedAt ? new Date(task.completedAt).getTime() : 0;
    const weight = PRIORITY_FAIRNESS_WEIGHTS[normalizePriority(task.priority)] || 2;

    for (const uid of assigneeIds) {
      const s = stats.get(uid);
      if (!s) continue;

      if (createdTs > s.lastAssignedAt) {
        s.lastAssignedAt = createdTs;
      }

      if (!done) {
        s.openTasks += 1;
      } else if (completedTs >= thirtyDaysAgo.getTime()) {
        s.weightedCompleted30d += weight;
      }
    }
  }

  const candidates = Array.from(stats.values()).sort((a, b) => {
    if (a.openTasks !== b.openTasks) return a.openTasks - b.openTasks;
    if (a.weightedCompleted30d !== b.weightedCompleted30d) {
      return a.weightedCompleted30d - b.weightedCompleted30d;
    }
    if (a.lastAssignedAt !== b.lastAssignedAt) return a.lastAssignedAt - b.lastAssignedAt;
    return a.name.localeCompare(b.name);
  });

  const top = candidates[0];
  const reason = top.openTasks === 0
    ? `${top.name} has 0 open tasks`
    : `${top.name} has ${top.openTasks} open task${top.openTasks === 1 ? '' : 's'}`;

  return {
    suggested: { ...top, reason },
    candidates: candidates.map((c) => ({
      ...c,
      reason: `${c.name} has ${c.openTasks} open task${c.openTasks === 1 ? '' : 's'}`,
    })),
  };
}
