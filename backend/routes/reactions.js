import express from 'express';
import { z } from 'zod';
import authMiddleware from '../middleware/authMiddleware.js';
import { requireHouseMember, requirePermission } from '../middleware/houseAccess.js';
import { validate } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import Reaction from '../models/Reaction.js';
import { COMMENT_ENTITY_TYPES } from '../models/Comment.js';

const router = express.Router({ mergeParams: true });

const listQuerySchema = z.object({
  entityType: z.enum(COMMENT_ENTITY_TYPES),
  entityId: z.string().trim().min(1).max(80),
});

const toggleBodySchema = z.object({
  entityType: z.enum(COMMENT_ENTITY_TYPES),
  entityId: z.string().trim().min(1).max(80),
  emoji: z.string().trim().min(1).max(16),
});

async function getReactionSummary(houseId, entityType, entityId, currentUserId) {
  const rows = await Reaction.find({ houseId, entityType, entityId }).lean();
  const grouped = new Map();
  for (const r of rows) {
    if (!grouped.has(r.emoji)) {
      grouped.set(r.emoji, { emoji: r.emoji, count: 0, reactedByMe: false, userIds: [] });
    }
    const entry = grouped.get(r.emoji);
    entry.count += 1;
    entry.userIds.push(String(r.userId));
    if (String(r.userId) === String(currentUserId)) {
      entry.reactedByMe = true;
    }
  }
  return Array.from(grouped.values());
}

// GET /api/houses/:houseId/reactions?entityType=...&entityId=...
router.get(
  '/',
  authMiddleware,
  requireHouseMember('houseId'),
  validate({ query: listQuerySchema }),
  asyncHandler(async (req, res) => {
    const { entityType, entityId } = req.validatedQuery;
    const summary = await getReactionSummary(req.house._id, entityType, entityId, req.user._id);
    res.json({ reactions: summary });
  })
);

// POST /api/houses/:houseId/reactions/toggle
router.post(
  '/toggle',
  authMiddleware,
  requireHouseMember('houseId'),
  requirePermission('reaction:toggle'),
  validate({ body: toggleBodySchema }),
  asyncHandler(async (req, res) => {
    const { entityType, entityId, emoji } = req.validatedBody;
    const existing = await Reaction.findOne({
      houseId: req.house._id,
      entityType,
      entityId,
      userId: req.user._id,
      emoji,
    });

    let action = 'added';
    if (existing) {
      await existing.deleteOne();
      action = 'removed';
    } else {
      await Reaction.create({
        houseId: req.house._id,
        entityType,
        entityId,
        userId: req.user._id,
        emoji,
      });
    }

    const reactions = await getReactionSummary(req.house._id, entityType, entityId, req.user._id);
    res.json({ action, reactions });
  })
);

export default router;
