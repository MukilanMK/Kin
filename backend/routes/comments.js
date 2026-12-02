import express from 'express';
import { z } from 'zod';
import authMiddleware from '../middleware/authMiddleware.js';
import { requireHouseMember, requirePermission } from '../middleware/houseAccess.js';
import { validate, objectIdSchema } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { can } from '../utils/permissions.js';
import { parsePagination, buildPaginatedResult } from '../utils/pagination.js';
import Comment, { COMMENT_ENTITY_TYPES } from '../models/Comment.js';
import Task from '../models/Task.js';
import User from '../models/User.js';
import { notify } from '../services/notificationService.js';
import activityService from '../services/activityService.js';

const router = express.Router({ mergeParams: true });

const listQuerySchema = z.object({
  entityType: z.enum(COMMENT_ENTITY_TYPES),
  entityId: z.string().trim().min(1).max(80),
  limit: z.string().optional(),
  cursor: z.string().optional(),
});

const createBodySchema = z.object({
  entityType: z.enum(COMMENT_ENTITY_TYPES),
  entityId: z.string().trim().min(1).max(80),
  body: z.string().trim().min(1).max(2000),
  mentions: z.array(objectIdSchema).max(25).optional().default([]),
});

const commentIdParams = z.object({
  houseId: objectIdSchema,
  commentId: objectIdSchema,
});

// GET /api/houses/:houseId/comments?entityType=...&entityId=...
router.get(
  '/',
  authMiddleware,
  requireHouseMember('houseId'),
  validate({ query: listQuerySchema }),
  asyncHandler(async (req, res) => {
    const { entityType, entityId } = req.validatedQuery;
    const { limit, cursorFilter } = parsePagination(req.query, { defaultLimit: 25, maxLimit: 100 });

    const baseFilter = { houseId: req.house._id, entityType, entityId };
    const filter = cursorFilter ? { $and: [baseFilter, cursorFilter] } : baseFilter;

    const docs = await Comment.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .limit(limit + 1)
      .populate('authorId', 'name username')
      .populate('mentions', 'name username')
      .lean();

    res.json(buildPaginatedResult(docs, limit));
  })
);

// POST /api/houses/:houseId/comments
router.post(
  '/',
  authMiddleware,
  requireHouseMember('houseId'),
  requirePermission('comment:create'),
  validate({ body: createBodySchema }),
  asyncHandler(async (req, res) => {
    const { entityType, entityId, body, mentions } = req.validatedBody;

    // Only allow mentions of users who actually belong to this house
    const memberSet = new Set([
      String(req.house.adminId),
      ...req.house.members.map((m) => String(m)),
    ]);
    const validMentions = [...new Set(mentions.filter((id) => memberSet.has(String(id))))];

    const comment = await Comment.create({
      houseId: req.house._id,
      entityType,
      entityId,
      authorId: req.user._id,
      body,
      mentions: validMentions,
    });

    await comment.populate('authorId', 'name username');
    await comment.populate('mentions', 'name username');

    const actor = await User.findById(req.user._id).select('name').lean();
    const actorName = actor?.name || 'Someone';

    if (validMentions.length > 0) {
      await notify(validMentions, {
        houseId: req.house._id,
        actorId: req.user._id,
        type: 'comment_mention',
        title: `${actorName} mentioned you`,
        body: body.slice(0, 140),
        link: { route: entityType === 'task' ? '/tasks' : '/', entityType, entityId },
      });
    }

    if (entityType === 'task') {
      const task = await Task.findOne({ _id: entityId, houseId: req.house._id })
        .select('title assignees assignedTo createdBy')
        .lean()
        .catch(() => null);
      if (task) {
        const mentionedSet = new Set(validMentions.map(String));
        const taskTargets = [
          ...(task.assignees || []).map(String),
          ...(task.assignedTo ? [String(task.assignedTo)] : []),
          ...(task.createdBy ? [String(task.createdBy)] : []),
        ].filter((id) => !mentionedSet.has(id));
        if (taskTargets.length > 0) {
          await notify(taskTargets, {
            houseId: req.house._id,
            actorId: req.user._id,
            type: 'task_comment',
            title: `${actorName} commented on "${task.title}"`,
            body: body.slice(0, 140),
            link: { route: '/tasks', entityType: 'task', entityId },
          });
        }
      }
    }

    await activityService.log(
      req.house._id,
      req.user._id,
      'comment_added',
      { entityType, entityId, label: body.slice(0, 60) },
      `${actorName} commented on a ${entityType}`
    );

    return res.status(201).json(comment);
  })
);

// DELETE /api/houses/:houseId/comments/:commentId
router.delete(
  '/:commentId',
  authMiddleware,
  requireHouseMember('houseId'),
  validate({ params: commentIdParams }),
  asyncHandler(async (req, res) => {
    const comment = await Comment.findOne({
      _id: req.validatedParams.commentId,
      houseId: req.house._id,
    });

    if (!comment) {
      return res.status(404).json({ message: 'Comment not found' });
    }

    const allowed = can(
      { _id: req.user._id, role: req.houseRole },
      'comment:delete',
      { resourceOwnerId: comment.authorId }
    );
    if (!allowed) {
      return res.status(403).json({ message: 'Forbidden: cannot delete this comment' });
    }

    await comment.deleteOne();
    return res.json({ deleted: true, id: String(comment._id) });
  })
);

export default router;
