/**
 * Central role & permission matrix for Kin (new code only).
 * Roles: 'admin' | 'member' | 'guest'
 * Guests are read-only except they can comment and react.
 */

export const ROLES = ['admin', 'member', 'guest'];

export const PERMISSION_MATRIX = {
  // Read access
  'house:read': ['admin', 'member', 'guest'],
  'upload:read': ['admin', 'member', 'guest'],
  'document:read_all': ['admin', 'member', 'guest'],
  'document:read_admin': ['admin'],

  // Comments & reactions (guests allowed)
  'comment:create': ['admin', 'member', 'guest'],
  'comment:delete_own': ['admin', 'member', 'guest'],
  'comment:delete_any': ['admin'],
  'reaction:toggle': ['admin', 'member', 'guest'],

  // Household day-to-day writes (members & admins; guests blocked)
  'upload:create': ['admin', 'member'],
  'expense:create': ['admin', 'member'],
  'expense:edit_own': ['admin', 'member'],
  'expense:edit_any': ['admin'],
  'expense:payment': ['admin', 'member'],
  'settlement:create': ['admin', 'member'],
  'bill:manage': ['admin', 'member'],
  'budget:manage': ['admin', 'member'],
  'task:create': ['admin', 'member'],
  'task:update': ['admin', 'member'],
  'task:nudge': ['admin', 'member'],
  'chore:manage': ['admin', 'member'],
  'notice:create': ['admin', 'member'],
  'notice:pin': ['admin'],
  'poll:create': ['admin', 'member'],
  'poll:vote': ['admin', 'member'],
  'poll:close_own': ['admin', 'member'],
  'poll:close_any': ['admin'],
  'event:create': ['admin', 'member'],
  'event:rsvp': ['admin', 'member'],
  'chat:send': ['admin', 'member'],
  'chat:delete_own': ['admin', 'member'],
  'chat:delete_any': ['admin'],
  'document:create': ['admin', 'member'],
  'maintenance:manage': ['admin', 'member'],
  'inventory:manage': ['admin', 'member'],
  'meter:manage': ['admin', 'member'],
  'away:set_own': ['admin', 'member'],

  // Admin-only house management
  'house:manage': ['admin'],
  'member:approve': ['admin'],
  'member:role_change': ['admin'],
  'member:remove': ['admin'],
  'ownership:transfer': ['admin'],
  'invite:create': ['admin'],
  'invite:revoke': ['admin'],
};

/**
 * Resolve a user's normalized role within a specific House document.
 */
export function resolveHouseRole(user, house) {
  if (!user || !house) return null;
  const userId = String(user._id || user.id || '');
  if (!userId) return null;

  if (house.adminId && String(house.adminId) === userId) {
    return 'admin';
  }

  // Support Phase 1 per-house memberRoles map/array if present
  if (Array.isArray(house.memberRoles)) {
    const entry = house.memberRoles.find((r) => String(r.userId) === userId);
    if (entry && ROLES.includes(String(entry.role).toLowerCase())) {
      return String(entry.role).toLowerCase();
    }
  } else if (house.memberRoles instanceof Map) {
    const role = house.memberRoles.get(userId);
    if (role && ROLES.includes(String(role).toLowerCase())) {
      return String(role).toLowerCase();
    }
  } else if (house.memberRoles && typeof house.memberRoles === 'object') {
    const role = house.memberRoles[userId];
    if (role && ROLES.includes(String(role).toLowerCase())) {
      return String(role).toLowerCase();
    }
  }

  const isMember = Array.isArray(house.members)
    && house.members.some((m) => String(m._id || m) === userId);
  if (!isMember) return null;

  return 'member';
}

/**
 * Check whether `user` (a role string or `{ _id, role, houseRole }`) can perform `action`.
 * For ownership-gated actions (like `comment:delete`), pass `{ resourceOwnerId }` in `context`
 * or pass the specific action (e.g. `'comment:delete_own'`).
 */
export function can(user, action, context = {}) {
  if (!user) return false;
  const rawRole = typeof user === 'string'
    ? user
    : (user.houseRole || user.role || '');
  const role = String(rawRole).toLowerCase();
  if (!ROLES.includes(role)) return false;

  // Compound owner/any convenience checks
  if (action === 'comment:delete' || action === 'expense:edit' || action === 'poll:close' || action === 'chat:delete') {
    const anyAllowed = PERMISSION_MATRIX[`${action}_any`]?.includes(role);
    if (anyAllowed) return true;
    const ownAllowed = PERMISSION_MATRIX[`${action}_own`]?.includes(role);
    const actorId = String(user._id || user.id || '');
    const ownerId = context.resourceOwnerId ? String(context.resourceOwnerId) : '';
    return Boolean(ownAllowed && actorId && ownerId && actorId === ownerId);
  }

  const allowedRoles = PERMISSION_MATRIX[action];
  if (!allowedRoles) return false;
  return allowedRoles.includes(role);
}
