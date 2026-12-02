/**
 * Shared helpers for checking active/upcoming member away periods.
 * Used across Phase 1 (calendar/badges), Phase 2 (default splits),
 * Phase 3 (chore rotation & fair assignment), and notifications.
 */

export function getActiveAwayPeriod(user, atDate = new Date()) {
  if (!user || !Array.isArray(user.awayPeriods) || user.awayPeriods.length === 0) {
    return null;
  }
  const ts = new Date(atDate).getTime();
  if (!Number.isFinite(ts)) return null;

  return user.awayPeriods.find((period) => {
    const from = period?.from ? new Date(period.from).getTime() : NaN;
    const to = period?.to ? new Date(period.to).getTime() : NaN;
    return Number.isFinite(from) && Number.isFinite(to) && ts >= from && ts <= to;
  }) || null;
}

export function isUserAway(user, atDate = new Date()) {
  return Boolean(getActiveAwayPeriod(user, atDate));
}

export function filterNonAwayUsers(users = [], atDate = new Date()) {
  return users.filter((u) => !isUserAway(u, atDate));
}
