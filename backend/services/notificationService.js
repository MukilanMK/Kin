import mongoose from 'mongoose';
import Notification from '../models/Notification.js';
import User from '../models/User.js';

const AWAY_SKIPPED_TYPES = new Set([
  'task_assigned',
  'task_due_soon',
  'task_overdue',
  'task_nudge',
]);

function isUserAwayAt(user, now = new Date()) {
  if (!user || !Array.isArray(user.awayPeriods) || user.awayPeriods.length === 0) {
    return false;
  }
  const ts = now.getTime();
  return user.awayPeriods.some((period) => {
    const from = period?.from ? new Date(period.from).getTime() : NaN;
    const to = period?.to ? new Date(period.to).getTime() : NaN;
    return Number.isFinite(from) && Number.isFinite(to) && ts >= from && ts <= to;
  });
}

/**
 * Shared in-app notification emitter.
 * - Never notifies the actor (`actorId`).
 * - Respects away mode for task/chore reminders (or when `skipAway` is true).
 * - Deduplicates via unique index on (userId, dedupeKey) when dedupeKey is provided.
 */
export async function notify(userIds, payload) {
  const list = Array.isArray(userIds) ? userIds : [userIds];
  const actorStr = payload?.actorId ? String(payload.actorId) : null;

  // Deduplicate and exclude actor
  const uniqueIds = [];
  const seen = new Set();
  for (const rawId of list) {
    if (!rawId) continue;
    const str = String(rawId);
    if (!mongoose.Types.ObjectId.isValid(str)) continue;
    if (actorStr && str === actorStr) continue;
    if (seen.has(str)) continue;
    seen.add(str);
    uniqueIds.push(str);
  }

  if (uniqueIds.length === 0) {
    return { created: 0, skippedAway: 0, deduped: 0 };
  }

  const shouldCheckAway = Boolean(payload?.skipAway) || AWAY_SKIPPED_TYPES.has(payload?.type);
  let targetIds = uniqueIds;
  let skippedAway = 0;

  if (shouldCheckAway) {
    const now = new Date();
    const users = await User.find({ _id: { $in: uniqueIds } })
      .select('_id awayPeriods')
      .lean();
    const awaySet = new Set(
      users.filter((u) => isUserAwayAt(u, now)).map((u) => String(u._id))
    );
    targetIds = uniqueIds.filter((id) => !awaySet.has(id));
    skippedAway = uniqueIds.length - targetIds.length;
  }

  if (targetIds.length === 0) {
    return { created: 0, skippedAway, deduped: 0 };
  }

  const dedupeKey = typeof payload?.dedupeKey === 'string' && payload.dedupeKey.trim()
    ? payload.dedupeKey.trim()
    : null;

  const docs = targetIds.map((userId) => ({
    userId,
    houseId: payload.houseId || null,
    type: payload.type,
    title: payload.title,
    body: payload.body || '',
    link: {
      route: payload.link?.route || '/',
      entityType: payload.link?.entityType || '',
      entityId: payload.link?.entityId ? String(payload.link.entityId) : '',
    },
    dedupeKey,
  }));

  try {
    const inserted = await Notification.insertMany(docs, { ordered: false });
    return { created: inserted.length, skippedAway, deduped: 0 };
  } catch (err) {
    // Ignore duplicate key errors (code 11000) when dedupeKey already exists for a user
    const rawErrors = Array.isArray(err?.writeErrors)
      ? err.writeErrors
      : (err?.writeErrors ? [err.writeErrors] : []);
    const isDuplicateOnly =
      err?.code === 11000
      || (rawErrors.length > 0 && rawErrors.every((we) => (we?.code ?? we?.err?.code) === 11000));

    if (isDuplicateOnly) {
      const insertedCount = err?.insertedDocs?.length
        ?? err?.result?.insertedCount
        ?? Math.max(0, docs.length - (rawErrors.length || 1));
      return { created: insertedCount, skippedAway, deduped: docs.length - insertedCount };
    }
    throw err;
  }
}

export default { notify };
