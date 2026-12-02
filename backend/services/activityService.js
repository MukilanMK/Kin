import Activity from '../models/Activity.js';

/**
 * Record an entry in the house activity feed.
 * Never throws on non-critical logging failures if caller wishes, or returns created doc.
 */
export async function log(houseId, actorId, type, entity = {}, summary = '', meta = {}) {
  if (!houseId || !actorId || !type || !summary) {
    return null;
  }

  return Activity.create({
    houseId,
    actorId,
    type,
    entity: {
      entityType: entity?.entityType || '',
      entityId: entity?.entityId ? String(entity.entityId) : '',
      label: entity?.label || '',
    },
    summary,
    meta,
  });
}

export default { log };
