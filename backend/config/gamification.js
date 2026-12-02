/**
 * Single configuration file for task points, on-time bonuses,
 * streaks, and fair-assignment priority weights.
 */
export const PRIORITY_POINTS = {
  low: 10,
  medium: 20,
  high: 35,
  urgent: 50,
};

export const ON_TIME_BONUS_POINTS = 10;

export const PRIORITY_FAIRNESS_WEIGHTS = {
  low: 1,
  medium: 2,
  high: 3,
  urgent: 4,
};

export function normalizePriority(raw) {
  const lower = String(raw || 'medium').toLowerCase();
  return PRIORITY_POINTS[lower] ? lower : 'medium';
}

export function normalizeStatus(raw) {
  const s = String(raw || 'todo').trim();
  if (s === 'Pending' || s === 'todo') return 'todo';
  if (s === 'In-Progress' || s === 'in_progress') return 'in_progress';
  if (s === 'Done' || s === 'done') return 'done';
  return 'todo';
}

export function isTaskDone(task) {
  return normalizeStatus(task?.status) === 'done';
}

export function computeTaskPoints(task) {
  if (!isTaskDone(task)) return 0;
  const prio = normalizePriority(task.priority);
  const base = PRIORITY_POINTS[prio] || PRIORITY_POINTS.medium;
  const completedAt = task.completedAt || task.updatedAt;
  const onTime = !task.dueAt || (completedAt && new Date(completedAt) <= new Date(task.dueAt));
  return base + (onTime ? ON_TIME_BONUS_POINTS : 0);
}
