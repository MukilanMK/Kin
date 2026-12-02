import mongoose from 'mongoose';

/**
 * Parse cursor-based pagination params from req.query.
 * Supports `limit` (clamped) and opaque `cursor` (base64url `{ createdAt, id }` or ObjectId).
 */
export function parsePagination(query = {}, { defaultLimit = 20, maxLimit = 100 } = {}) {
  const rawLimit = Number.parseInt(query.limit, 10);
  const limit = Number.isFinite(rawLimit) && rawLimit > 0
    ? Math.min(rawLimit, maxLimit)
    : defaultLimit;

  let cursorFilter = null;
  if (typeof query.cursor === 'string' && query.cursor.trim()) {
    const raw = query.cursor.trim();
    if (mongoose.Types.ObjectId.isValid(raw)) {
      cursorFilter = { _id: { $lt: new mongoose.Types.ObjectId(raw) } };
    } else {
      try {
        const decoded = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8'));
        if (decoded?.createdAt && decoded?.id && mongoose.Types.ObjectId.isValid(decoded.id)) {
          const dt = new Date(decoded.createdAt);
          const oid = new mongoose.Types.ObjectId(decoded.id);
          if (!Number.isNaN(dt.getTime())) {
            cursorFilter = {
              $or: [
                { createdAt: { $lt: dt } },
                { createdAt: dt, _id: { $lt: oid } },
              ],
            };
          }
        }
      } catch {
        // Ignore malformed cursor; caller or validator can reject if needed
      }
    }
  }

  return { limit, cursorFilter };
}

export function encodeCursor(doc) {
  if (!doc || !doc._id) return null;
  if (doc.createdAt) {
    const payload = JSON.stringify({
      createdAt: new Date(doc.createdAt).toISOString(),
      id: String(doc._id),
    });
    return Buffer.from(payload, 'utf8').toString('base64url');
  }
  return String(doc._id);
}

/**
 * Given docs fetched with `.limit(limit + 1)`, return `{ items, nextCursor, hasMore }`.
 */
export function buildPaginatedResult(docs, limit) {
  const hasMore = docs.length > limit;
  const items = hasMore ? docs.slice(0, limit) : docs;
  const last = items[items.length - 1];
  const nextCursor = hasMore && last ? encodeCursor(last) : null;
  return { items, nextCursor, hasMore };
}
