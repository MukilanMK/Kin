import express from 'express';
import { z } from 'zod';
import authMiddleware from '../middleware/authMiddleware.js';
import { requireHouseMember, requireHouseAdmin } from '../middleware/houseAccess.js';
import { validate, objectIdSchema } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ROLES, PERMISSION_MATRIX, resolveHouseRole } from '../utils/permissions.js';
import { getActiveAwayPeriod } from '../utils/away.js';
import { CURRENCY_CODES } from '../config/currencies.js';
import House from '../models/House.js';
import User from '../models/User.js';
import { notify } from '../services/notificationService.js';
import activityService from '../services/activityService.js';

const router = express.Router({ mergeParams: true });

const memberParamsSchema = z.object({
  houseId: objectIdSchema,
  memberId: objectIdSchema,
});

const roleBodySchema = z.object({
  role: z.enum(ROLES),
});

const transferBodySchema = z.object({
  newAdminId: objectIdSchema,
  keepPreviousAsAdmin: z.boolean().optional().default(true),
});

const settingsBodySchema = z.object({
  requireInviteApproval: z.boolean().optional(),
  defaultSplitType: z.enum(['equal', 'none']).optional(),
  baseCurrency: z
    .string()
    .trim()
    .transform((v) => v.toUpperCase())
    .refine((v) => CURRENCY_CODES.includes(v), { message: 'Unsupported currency' })
    .optional(),
});

function countHouseAdmins(house) {
  const adminIds = new Set();
  if (house.adminId) adminIds.add(String(house.adminId));
  for (const mId of house.members || []) {
    const role = resolveHouseRole({ _id: mId }, house);
    if (role === 'admin') adminIds.add(String(mId));
  }
  return adminIds.size;
}

function setMemberRoleEntry(house, memberId, role) {
  const idStr = String(memberId);
  const filtered = (house.memberRoles || []).filter((r) => String(r.userId) !== idStr);
  filtered.push({ userId: memberId, role });
  house.memberRoles = filtered;
}

// GET /api/houses/:houseId/members — list members with roles, away status, and permission matrix
router.get(
  '/',
  authMiddleware,
  requireHouseMember('houseId'),
  asyncHandler(async (req, res) => {
    const house = await House.findById(req.house._id)
      .populate('members', 'name username email awayPeriods preferredCurrency')
      .lean();

    const now = new Date();
    const members = (house.members || []).map((m) => {
      const role = resolveHouseRole(m, house);
      const activeAway = getActiveAwayPeriod(m, now);
      return {
        _id: m._id,
        name: m.name,
        username: m.username,
        email: m.email,
        role,
        isOwner: String(house.adminId) === String(m._id),
        isAway: Boolean(activeAway),
        activeAwayPeriod: activeAway,
        awayPeriods: m.awayPeriods || [],
      };
    });

    res.json({
      houseId: house._id,
      adminId: house.adminId,
      myRole: req.houseRole,
      requireInviteApproval: Boolean(house.requireInviteApproval),
      defaultSplitType: house.defaultSplitType || 'equal',
      baseCurrency: house.baseCurrency || 'INR',
      members,
      permissionMatrix: PERMISSION_MATRIX,
    });
  })
);

// PATCH /api/houses/:houseId/members/:memberId/role — admin changes member role
router.patch(
  '/:memberId/role',
  authMiddleware,
  requireHouseAdmin('houseId'),
  validate({ params: memberParamsSchema, body: roleBodySchema }),
  asyncHandler(async (req, res) => {
    const { memberId } = req.validatedParams;
    const { role: nextRole } = req.validatedBody;
    const house = req.house;

    const isMember = String(house.adminId) === memberId
      || house.members.some((m) => String(m) === memberId);
    if (!isMember) {
      return res.status(404).json({ message: 'Member not found in this house' });
    }

    if (String(house.adminId) === memberId && nextRole !== 'admin') {
      return res.status(400).json({
        message: 'Transfer house ownership before changing the primary owner role.',
      });
    }

    const currentRole = resolveHouseRole({ _id: memberId }, house);
    if (currentRole === 'admin' && nextRole !== 'admin' && countHouseAdmins(house) <= 1) {
      return res.status(400).json({
        message: 'House must always keep at least one admin.',
      });
    }

    setMemberRoleEntry(house, memberId, nextRole);
    await house.save();

    await User.findByIdAndUpdate(memberId, {
      $set: { role: nextRole === 'admin' ? 'Admin' : 'Member' },
    });

    await notify([memberId], {
      houseId: house._id,
      actorId: req.user._id,
      type: 'role_changed',
      title: `Your role in ${house.houseName} is now ${nextRole}`,
      body: `Updated by a house admin.`,
      link: { route: '/', entityType: 'house', entityId: house._id },
    });

    const targetUser = await User.findById(memberId).select('name').lean();
    await activityService.log(
      house._id,
      req.user._id,
      'role_changed',
      { entityType: 'user', entityId: memberId, label: targetUser?.name || 'Member' },
      `Changed ${targetUser?.name || 'a member'}'s role to ${nextRole}`
    );

    return res.json({ memberId, role: nextRole });
  })
);

// DELETE /api/houses/:houseId/members/:memberId — admin removes member
router.delete(
  '/:memberId',
  authMiddleware,
  requireHouseAdmin('houseId'),
  validate({ params: memberParamsSchema }),
  asyncHandler(async (req, res) => {
    const { memberId } = req.validatedParams;
    const house = req.house;

    const isMember = String(house.adminId) === memberId
      || house.members.some((m) => String(m) === memberId);
    if (!isMember) {
      return res.status(404).json({ message: 'Member not found in this house' });
    }

    if (String(house.adminId) === memberId) {
      return res.status(400).json({
        message: 'Cannot remove the house owner. Transfer ownership first.',
      });
    }

    const currentRole = resolveHouseRole({ _id: memberId }, house);
    if (currentRole === 'admin' && countHouseAdmins(house) <= 1) {
      return res.status(400).json({
        message: 'House must always keep at least one admin.',
      });
    }

    house.members = house.members.filter((m) => String(m) !== memberId);
    house.memberRoles = (house.memberRoles || []).filter((r) => String(r.userId) !== memberId);
    await house.save();

    await User.findByIdAndUpdate(memberId, {
      $set: { houseId: null, role: 'Member' },
    });

    const targetUser = await User.findById(memberId).select('name').lean();
    await activityService.log(
      house._id,
      req.user._id,
      'member_removed',
      { entityType: 'user', entityId: memberId, label: targetUser?.name || 'Member' },
      `Removed ${targetUser?.name || 'a member'} from ${house.houseName}`
    );

    return res.json({ removed: true, memberId });
  })
);

// POST /api/houses/:houseId/members/transfer-ownership — admin transfers adminId
router.post(
  '/transfer-ownership',
  authMiddleware,
  requireHouseAdmin('houseId'),
  validate({ body: transferBodySchema }),
  asyncHandler(async (req, res) => {
    const { newAdminId, keepPreviousAsAdmin } = req.validatedBody;
    const house = req.house;

    const isMember = house.members.some((m) => String(m) === newAdminId);
    if (!isMember) {
      return res.status(404).json({ message: 'Target user must already be a member of this house' });
    }

    if (String(house.adminId) === newAdminId) {
      return res.status(400).json({ message: 'This user is already the house owner' });
    }

    const previousAdminId = String(house.adminId);
    house.adminId = newAdminId;
    setMemberRoleEntry(house, newAdminId, 'admin');
    setMemberRoleEntry(house, previousAdminId, keepPreviousAsAdmin ? 'admin' : 'member');
    await house.save();

    await User.findByIdAndUpdate(newAdminId, { $set: { role: 'Admin' } });
    if (!keepPreviousAsAdmin) {
      await User.findByIdAndUpdate(previousAdminId, { $set: { role: 'Member' } });
    }

    await notify([newAdminId], {
      houseId: house._id,
      actorId: req.user._id,
      type: 'role_changed',
      title: `You are now the owner of ${house.houseName}`,
      body: 'House ownership was transferred to you.',
      link: { route: '/', entityType: 'house', entityId: house._id },
    });

    const newOwner = await User.findById(newAdminId).select('name').lean();
    await activityService.log(
      house._id,
      req.user._id,
      'ownership_transferred',
      { entityType: 'user', entityId: newAdminId, label: newOwner?.name || 'Member' },
      `Transferred house ownership to ${newOwner?.name || 'a member'}`
    );

    return res.json({ adminId: house.adminId, newAdminId });
  })
);

// PATCH /api/houses/:houseId/members/settings — admin updates house access/currency settings
router.patch(
  '/settings',
  authMiddleware,
  requireHouseAdmin('houseId'),
  validate({ body: settingsBodySchema }),
  asyncHandler(async (req, res) => {
    const { requireInviteApproval, baseCurrency, defaultSplitType } = req.validatedBody;
    const house = req.house;

    if (typeof requireInviteApproval === 'boolean') {
      house.requireInviteApproval = requireInviteApproval;
    }
    if (baseCurrency) {
      house.baseCurrency = baseCurrency;
    }
    if (defaultSplitType) {
      house.defaultSplitType = defaultSplitType;
    }
    await house.save();

    return res.json({
      requireInviteApproval: Boolean(house.requireInviteApproval),
      defaultSplitType: house.defaultSplitType || 'equal',
      baseCurrency: house.baseCurrency,
    });
  })
);

export default router;
