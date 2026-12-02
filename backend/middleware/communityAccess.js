import mongoose from 'mongoose';
import Community from '../models/Community.js';
import House from '../models/House.js';

export function resolveCommunityRole(userId, community, userHouse) {
  const uidStr = String(userId);
  if (String(community.adminId) === uidStr) {
    return 'colony_admin';
  }
  if (!userHouse) return null;

  const isRep = (community.houseReps || []).some(
    (r) => String(r.houseId) === String(userHouse._id) && String(r.userId) === uidStr
  );
  if (isRep || String(userHouse.adminId) === uidStr) {
    return 'house_rep';
  }
  return 'member';
}

/**
 * Verify req.user belongs to a house in the target Community (or is community.adminId).
 * Attaches `req.community`, `req.userHouse` (their house in the community, if any),
 * and `req.communityRole` ('colony_admin' | 'house_rep' | 'member').
 */
export const requireColonyMember = (paramName = 'communityId') => async (req, res, next) => {
  try {
    const communityId = req.params[paramName];
    if (!communityId || !mongoose.Types.ObjectId.isValid(communityId)) {
      return res.status(400).json({ message: 'Invalid community ID' });
    }

    const community = await Community.findById(communityId);
    if (!community) {
      return res.status(404).json({ message: 'Community not found' });
    }

    const userHouse = await House.findOne({
      _id: { $in: community.houses || [] },
      $or: [{ adminId: req.user._id }, { members: req.user._id }],
    });

    const isColonyAdmin = String(community.adminId) === String(req.user._id);
    if (!isColonyAdmin && !userHouse) {
      return res.status(403).json({ message: 'Forbidden: your house is not a member of this community' });
    }

    req.community = community;
    req.userHouse = userHouse || null;
    req.communityRole = resolveCommunityRole(req.user._id, community, userHouse);
    next();
  } catch (err) {
    next(err);
  }
};

export const requireColonyAdmin = (paramName = 'communityId') => async (req, res, next) => {
  const check = () => {
    if (req.communityRole !== 'colony_admin') {
      return res.status(403).json({ message: 'Forbidden: colony_admin access required' });
    }
    return next();
  };

  if (req.community && req.communityRole) return check();
  return requireColonyMember(paramName)(req, res, (err) => {
    if (err) return next(err);
    return check();
  });
};

export const requireColonyRepOrAdmin = (paramName = 'communityId') => async (req, res, next) => {
  const check = () => {
    if (req.communityRole !== 'colony_admin' && req.communityRole !== 'house_rep') {
      return res.status(403).json({ message: 'Forbidden: house_rep or colony_admin access required' });
    }
    return next();
  };

  if (req.community && req.communityRole) return check();
  return requireColonyMember(paramName)(req, res, (err) => {
    if (err) return next(err);
    return check();
  });
};

export async function getAllCommunityMemberIds(community) {
  const houses = await House.find({ _id: { $in: community.houses || [] } })
    .select('adminId members')
    .lean();
  const ids = new Set([String(community.adminId)]);
  for (const h of houses) {
    if (h.adminId) ids.add(String(h.adminId));
    for (const m of h.members || []) ids.add(String(m));
  }
  return Array.from(ids);
}
