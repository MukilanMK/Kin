import crypto from 'crypto';
import express from 'express';
import { z } from 'zod';
import authMiddleware from '../middleware/authMiddleware.js';
import { requireHouseAdmin } from '../middleware/houseAccess.js';
import { validate, objectIdSchema } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import House from '../models/House.js';
import HouseInvite from '../models/HouseInvite.js';
import User from '../models/User.js';
import { notify } from '../services/notificationService.js';
import activityService from '../services/activityService.js';

const router = express.Router();

function hashToken(rawToken) {
  return crypto.createHash('sha256').update(String(rawToken)).digest('hex');
}

function getDefaultExpiryDays() {
  const days = Number(process.env.INVITE_DEFAULT_EXPIRY_DAYS || 7);
  return Number.isFinite(days) && days > 0 ? days : 7;
}

function getInviteStatus(invite) {
  if (invite.revokedAt) return 'revoked';
  if (new Date(invite.expiresAt) <= new Date()) return 'expired';
  if (invite.maxUses !== null && invite.usedCount >= invite.maxUses) return 'exhausted';
  return 'active';
}

const createInviteSchema = z.object({
  label: z.string().trim().max(80).optional().default(''),
  expiresInDays: z.number().int().min(1).max(90).optional(),
  maxUses: z.number().int().min(1).max(100).nullable().optional().default(null),
});

const houseInviteParams = z.object({
  houseId: objectIdSchema,
  inviteId: objectIdSchema,
});

const tokenParams = z.object({
  token: z.string().trim().min(16).max(128),
});

// POST /api/houses/:houseId/invites — admin only
router.post(
  '/houses/:houseId/invites',
  authMiddleware,
  requireHouseAdmin('houseId'),
  validate({ body: createInviteSchema }),
  asyncHandler(async (req, res) => {
    const { label, expiresInDays, maxUses } = req.validatedBody;
    const days = expiresInDays ?? getDefaultExpiryDays();
    const expiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000);

    const rawToken = crypto.randomBytes(24).toString('base64url');
    const tokenHash = hashToken(rawToken);

    const invite = await HouseInvite.create({
      houseId: req.house._id,
      tokenHash,
      createdBy: req.user._id,
      label,
      expiresAt,
      maxUses: maxUses ?? null,
    });

    await activityService.log(
      req.house._id,
      req.user._id,
      'invite_created',
      { entityType: 'invite', entityId: invite._id, label: label || 'Invite link' },
      'Created a house invite link'
    );

    return res.status(201).json({
      _id: invite._id,
      houseId: invite.houseId,
      label: invite.label,
      expiresAt: invite.expiresAt,
      maxUses: invite.maxUses,
      usedCount: invite.usedCount,
      status: 'active',
      token: rawToken, // returned once on creation; only tokenHash is stored
      joinPath: `/join/${rawToken}`,
      createdAt: invite.createdAt,
    });
  })
);

// GET /api/houses/:houseId/invites — admin only
router.get(
  '/houses/:houseId/invites',
  authMiddleware,
  requireHouseAdmin('houseId'),
  asyncHandler(async (req, res) => {
    const invites = await HouseInvite.find({ houseId: req.house._id })
      .sort({ createdAt: -1 })
      .limit(50)
      .select('-tokenHash')
      .populate('createdBy', 'name username')
      .lean();

    res.json({
      invites: invites.map((inv) => ({
        ...inv,
        status: getInviteStatus(inv),
      })),
    });
  })
);

// DELETE /api/houses/:houseId/invites/:inviteId — admin revokes invite
router.delete(
  '/houses/:houseId/invites/:inviteId',
  authMiddleware,
  requireHouseAdmin('houseId'),
  validate({ params: houseInviteParams }),
  asyncHandler(async (req, res) => {
    const invite = await HouseInvite.findOneAndUpdate(
      { _id: req.validatedParams.inviteId, houseId: req.house._id, revokedAt: null },
      { $set: { revokedAt: new Date() } },
      { returnDocument: 'after' }
    ).select('-tokenHash');

    if (!invite) {
      return res.status(404).json({ message: 'Active invite not found' });
    }

    return res.json({ revoked: true, invite: { ...invite.toObject(), status: 'revoked' } });
  })
);

// GET /api/invites/:token — public landing preview (no auth required)
router.get(
  '/invites/:token',
  validate({ params: tokenParams }),
  asyncHandler(async (req, res) => {
    const tokenHash = hashToken(req.validatedParams.token);
    const invite = await HouseInvite.findOne({ tokenHash }).lean();
    if (!invite) {
      return res.status(404).json({ message: 'Invite link not found' });
    }

    const status = getInviteStatus(invite);
    if (status !== 'active') {
      return res.status(410).json({ message: `This invite link is ${status}`, status });
    }

    const house = await House.findById(invite.houseId)
      .select('houseName members requireInviteApproval baseCurrency')
      .lean();
    if (!house) {
      return res.status(404).json({ message: 'House not found' });
    }

    return res.json({
      valid: true,
      houseId: house._id,
      houseName: house.houseName,
      memberCount: house.members?.length || 0,
      requireInviteApproval: Boolean(house.requireInviteApproval),
      expiresAt: invite.expiresAt,
      label: invite.label,
    });
  })
);

// POST /api/invites/:token/accept — authenticated user accepts invite
router.post(
  '/invites/:token/accept',
  authMiddleware,
  validate({ params: tokenParams }),
  asyncHandler(async (req, res) => {
    const tokenHash = hashToken(req.validatedParams.token);
    const invite = await HouseInvite.findOne({ tokenHash });
    if (!invite) {
      return res.status(404).json({ message: 'Invite link not found' });
    }

    const status = getInviteStatus(invite);
    if (status !== 'active') {
      return res.status(410).json({ message: `This invite link is ${status}`, status });
    }

    const house = await House.findById(invite.houseId);
    if (!house) {
      return res.status(404).json({ message: 'House not found' });
    }

    const user = await User.findById(req.user._id);
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    const userIdStr = String(user._id);
    const isAlreadyMember = String(house.adminId) === userIdStr
      || house.members.some((m) => String(m) === userIdStr);
    if (isAlreadyMember) {
      return res.status(400).json({ message: 'You are already a member of this house' });
    }

    if (user.houseId && String(user.houseId) !== String(house._id)) {
      return res.status(400).json({ message: 'You already belong to another house' });
    }

    // Atomically claim one use of the invite
    const claimed = await HouseInvite.findOneAndUpdate(
      {
        _id: invite._id,
        revokedAt: null,
        expiresAt: { $gt: new Date() },
        $or: [
          { maxUses: null },
          { $expr: { $lt: ['$usedCount', '$maxUses'] } },
        ],
      },
      { $inc: { usedCount: 1 } },
      { returnDocument: 'after' }
    );

    if (!claimed) {
      return res.status(410).json({ message: 'This invite link is no longer valid' });
    }

    // Collect house admins to notify
    const adminIds = new Set([String(house.adminId)]);
    for (const r of house.memberRoles || []) {
      if (r.role === 'admin') adminIds.add(String(r.userId));
    }

    if (house.requireInviteApproval) {
      await House.findByIdAndUpdate(house._id, {
        $addToSet: { pendingMembers: user._id },
      });

      await notify(Array.from(adminIds), {
        houseId: house._id,
        actorId: user._id,
        type: 'join_request',
        title: `${user.name} requested to join`,
        body: `Used invite link to request membership in ${house.houseName}.`,
        link: { route: '/', entityType: 'house', entityId: house._id },
      });

      return res.json({
        status: 'pending',
        message: 'Join request sent to the house admin for approval.',
        houseId: house._id,
        houseName: house.houseName,
      });
    }

    await House.findByIdAndUpdate(house._id, {
      $addToSet: {
        members: user._id,
        memberRoles: { userId: user._id, role: 'member' },
      },
      $pull: { pendingMembers: user._id },
    });

    await User.findByIdAndUpdate(user._id, {
      $set: { houseId: house._id, role: 'Member' },
    });

    await notify(Array.from(adminIds), {
      houseId: house._id,
      actorId: user._id,
      type: 'member_joined',
      title: `${user.name} joined ${house.houseName}`,
      body: 'Joined via invite link.',
      link: { route: '/', entityType: 'house', entityId: house._id },
    });

    await activityService.log(
      house._id,
      user._id,
      'member_joined',
      { entityType: 'user', entityId: user._id, label: user.name },
      `${user.name} joined the house via invite`
    );

    return res.json({
      status: 'joined',
      houseId: house._id,
      houseName: house.houseName,
      role: 'member',
    });
  })
);

export default router;
