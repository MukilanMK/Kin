import express from 'express';
import { z } from 'zod';
import authMiddleware from '../middleware/authMiddleware.js';
import { requireHouseMember, requirePermission } from '../middleware/houseAccess.js';
import { validate, objectIdSchema } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { can } from '../utils/permissions.js';
import { parsePagination, buildPaginatedResult } from '../utils/pagination.js';
import ChatMessage from '../models/ChatMessage.js';
import User from '../models/User.js';
import { notify } from '../services/notificationService.js';

const router = express.Router({ mergeParams: true });

const sendMessageSchema = z.object({
  body: z.string().trim().min(1).max(2000),
  mentions: z.array(objectIdSchema).max(25).optional().default([]),
  replyToId: objectIdSchema.nullable().optional().default(null),
});

const messageParamsSchema = z.object({
  houseId: objectIdSchema,
  messageId: objectIdSchema,
});

// GET /api/houses/:houseId/chat?limit&cursor&after=ISO
router.get(
  '/',
  authMiddleware,
  requireHouseMember('houseId'),
  asyncHandler(async (req, res) => {
    // Polling incremental fetch (`?after=ISO`)
    if (typeof req.query.after === 'string' && !Number.isNaN(new Date(req.query.after).getTime())) {
      const newer = await ChatMessage.find({
        houseId: req.house._id,
        deletedAt: null,
        createdAt: { $gt: new Date(req.query.after) },
      })
        .sort({ createdAt: 1, _id: 1 })
        .limit(50)
        .populate('authorId', 'name username')
        .populate('mentions', 'name username')
        .populate({ path: 'replyToId', select: 'body authorId', populate: { path: 'authorId', select: 'name' } })
        .lean();

      return res.json({ items: newer, nextCursor: null, hasMore: false });
    }

    const { limit, cursorFilter } = parsePagination(req.query, { defaultLimit: 30, maxLimit: 100 });
    const baseFilter = { houseId: req.house._id, deletedAt: null };
    const filter = cursorFilter ? { $and: [baseFilter, cursorFilter] } : baseFilter;

    const docs = await ChatMessage.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .limit(limit + 1)
      .populate('authorId', 'name username')
      .populate('mentions', 'name username')
      .populate({ path: 'replyToId', select: 'body authorId', populate: { path: 'authorId', select: 'name' } })
      .lean();

    return res.json(buildPaginatedResult(docs, limit));
  })
);

// POST /api/houses/:houseId/chat
router.post(
  '/',
  authMiddleware,
  requireHouseMember('houseId'),
  requirePermission('chat:send'),
  validate({ body: sendMessageSchema }),
  asyncHandler(async (req, res) => {
    const { body, mentions, replyToId } = req.validatedBody;

    let verifiedReplyTo = null;
    if (replyToId) {
      const target = await ChatMessage.findOne({ _id: replyToId, houseId: req.house._id, deletedAt: null }).lean();
      if (!target) {
        return res.status(400).json({ message: 'Reply target message not found in this house' });
      }
      verifiedReplyTo = target._id;
    }

    const memberSet = new Set([
      String(req.house.adminId),
      ...(req.house.members || []).map(String),
    ]);
    const validMentions = [...new Set(mentions.filter((id) => memberSet.has(String(id))))];

    const msg = await ChatMessage.create({
      houseId: req.house._id,
      authorId: req.user._id,
      body,
      mentions: validMentions,
      replyToId: verifiedReplyTo,
    });

    const populated = await ChatMessage.findById(msg._id)
      .populate('authorId', 'name username')
      .populate('mentions', 'name username')
      .populate({ path: 'replyToId', select: 'body authorId', populate: { path: 'authorId', select: 'name' } })
      .lean();

    if (validMentions.length > 0) {
      const actor = await User.findById(req.user._id).select('name').lean();
      await notify(validMentions, {
        houseId: req.house._id,
        actorId: req.user._id,
        type: 'chat_mention',
        title: `${actor?.name || 'Someone'} mentioned you in chat`,
        body: body.slice(0, 140),
        link: { route: '/house', entityType: 'chat', entityId: msg._id },
      });
    }

    return res.status(201).json(populated);
  })
);

// DELETE /api/houses/:houseId/chat/:messageId — author or admin
router.delete(
  '/:messageId',
  authMiddleware,
  requireHouseMember('houseId'),
  validate({ params: messageParamsSchema }),
  asyncHandler(async (req, res) => {
    const msg = await ChatMessage.findOne({
      _id: req.validatedParams.messageId,
      houseId: req.house._id,
      deletedAt: null,
    });
    if (!msg) return res.status(404).json({ message: 'Message not found' });

    if (!can({ _id: req.user._id, role: req.houseRole }, 'chat:delete', { resourceOwnerId: msg.authorId })) {
      return res.status(403).json({ message: 'Forbidden: only the author or an admin can delete this message' });
    }

    msg.deletedAt = new Date();
    msg.deletedBy = req.user._id;
    await msg.save();

    return res.json({ deleted: true, id: String(msg._id) });
  })
);

export default router;
