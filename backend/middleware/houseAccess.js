import mongoose from 'mongoose';
import House from '../models/House.js';
import Community from '../models/Community.js';
import { can, resolveHouseRole } from '../utils/permissions.js';

/**
 * Load house from route param and verify req.user is a member (or admin).
 * Attaches `req.house` and `req.houseRole` ('admin' | 'member' | 'guest').
 * Used ONLY by new routes (existing routes are left untouched).
 */
export const requireHouseMember = (paramName = 'houseId') => async (req, res, next) => {
  try {
    const houseId = req.params[paramName];
    if (!houseId || !mongoose.Types.ObjectId.isValid(houseId)) {
      return res.status(400).json({ message: 'Invalid house ID' });
    }

    const house = await House.findById(houseId);
    if (!house) {
      return res.status(404).json({ message: 'House not found' });
    }

    const role = resolveHouseRole(req.user, house);
    if (!role) {
      return res.status(403).json({ message: 'Forbidden: not a member of this house' });
    }

    req.house = house;
    req.houseRole = role;
    next();
  } catch (err) {
    next(err);
  }
};

/**
 * Require req.user to be an admin of the house in route param (or already attached req.house).
 */
export const requireHouseAdmin = (paramName = 'houseId') => async (req, res, next) => {
  const verifyAdmin = () => {
    if (req.houseRole !== 'admin') {
      return res.status(403).json({ message: 'Forbidden: house admin access required' });
    }
    return next();
  };

  if (req.house && req.houseRole) {
    return verifyAdmin();
  }

  return requireHouseMember(paramName)(req, res, (err) => {
    if (err) return next(err);
    return verifyAdmin();
  });
};

/**
 * Middleware factory checking `can({ _id: req.user._id, role: req.houseRole }, action)`.
 * Must run after `requireHouseMember`.
 */
export const requirePermission = (action) => (req, res, next) => {
  if (!req.user || !req.houseRole) {
    return res.status(403).json({ message: 'Forbidden' });
  }
  if (!can({ _id: req.user._id, role: req.houseRole }, action)) {
    return res.status(403).json({ message: 'Forbidden: insufficient permissions' });
  }
  return next();
};

/**
 * Verify req.user belongs to a house in the target Community (or is community.adminId).
 */
export const requireCommunityMember = (paramName = 'communityId') => async (req, res, next) => {
  try {
    const communityId = req.params[paramName];
    if (!communityId || !mongoose.Types.ObjectId.isValid(communityId)) {
      return res.status(400).json({ message: 'Invalid community ID' });
    }

    const community = await Community.findById(communityId);
    if (!community) {
      return res.status(404).json({ message: 'Community not found' });
    }

    const userId = String(req.user._id);
    const isAdmin = String(community.adminId) === userId;
    const userHouses = await House.find({
      _id: { $in: community.houses },
      $or: [{ adminId: req.user._id }, { members: req.user._id }],
    }).select('_id');

    if (!isAdmin && userHouses.length === 0) {
      return res.status(403).json({ message: 'Forbidden: not a member of this community' });
    }

    req.community = community;
    req.communityUserHouseIds = userHouses.map((h) => h._id);
    next();
  } catch (err) {
    next(err);
  }
};
