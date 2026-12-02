import { computeTaskPoints, isTaskDone } from '../config/gamification.js';

function getCompletedActors(task) {
  if (task.completedBy) return [String(task.completedBy._id || task.completedBy)];
  const set = new Set();
  if (task.assignedTo) set.add(String(task.assignedTo._id || task.assignedTo));
  for (const a of task.assignees || []) set.add(String(a._id || a));
  return Array.from(set);
}

/**
 * Compute consecutive on-time completion streak (newest-first).
 */
export function computeOnTimeStreak(completedTasks = []) {
  const sorted = [...completedTasks].sort(
    (a, b) => new Date(b.completedAt || b.updatedAt) - new Date(a.completedAt || a.updatedAt)
  );
  let streak = 0;
  for (const t of sorted) {
    const finished = new Date(t.completedAt || t.updatedAt);
    const onTime = !t.dueAt || finished <= new Date(t.dueAt);
    if (!onTime) break;
    streak += 1;
  }
  return streak;
}

/**
 * Compute weekly & monthly house leaderboard with friendly points and streaks.
 */
export function computeLeaderboard({ members = [], tasks = [], now = new Date() }) {
  const weekStart = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));

  const perUserTasks = new Map();
  const weekPoints = new Map();
  const monthPoints = new Map();
  const weekCompleted = new Map();
  const monthCompleted = new Map();

  for (const m of members) {
    const id = String(m._id);
    perUserTasks.set(id, []);
    weekPoints.set(id, 0);
    monthPoints.set(id, 0);
    weekCompleted.set(id, 0);
    monthCompleted.set(id, 0);
  }

  for (const t of tasks) {
    if (!isTaskDone(t)) continue;
    const finishedAt = new Date(t.completedAt || t.updatedAt);
    const pts = computeTaskPoints(t);

    for (const uid of getCompletedActors(t)) {
      if (!perUserTasks.has(uid)) continue;
      perUserTasks.get(uid).push(t);
      if (finishedAt >= weekStart) {
        weekPoints.set(uid, weekPoints.get(uid) + pts);
        weekCompleted.set(uid, weekCompleted.get(uid) + 1);
      }
      if (finishedAt >= monthStart) {
        monthPoints.set(uid, monthPoints.get(uid) + pts);
        monthCompleted.set(uid, monthCompleted.get(uid) + 1);
      }
    }
  }

  const rows = members.map((m) => {
    const id = String(m._id);
    return {
      userId: id,
      name: m.name,
      username: m.username,
      weekPoints: weekPoints.get(id) || 0,
      monthPoints: monthPoints.get(id) || 0,
      weekCompleted: weekCompleted.get(id) || 0,
      monthCompleted: monthCompleted.get(id) || 0,
      streak: computeOnTimeStreak(perUserTasks.get(id) || []),
    };
  });

  const weekly = [...rows].sort((a, b) => b.weekPoints - a.weekPoints || b.streak - a.streak);
  const monthly = [...rows].sort((a, b) => b.monthPoints - a.monthPoints || b.streak - a.streak);

  return { weekly, monthly };
}
