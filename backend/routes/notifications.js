import express from 'express';
import { z } from 'zod';
import authMiddleware from '../middleware/authMiddleware.js';
import { validate, objectIdSchema } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { parsePagination, buildPaginatedResult } from '../utils/pagination.js';
import Notification from '../models/Notification.js';

const router = express.Router();

const listQuerySchema = z.object({
  status: z.enum(['all', 'unread']).optional().default('all'),
  limit: z.string().optional(),
  cursor: z.string().optional(),
});

const idParamSchema = z.object({
  id: objectIdSchema,
});

// GET /api/notifications?status=all|unread&limit&cursor
router.get(
  '/',
  authMiddleware,
  validate({ query: listQuerySchema }),
  asyncHandler(async (req, res) => {
    const { status } = req.validatedQuery;
    const { limit, cursorFilter } = parsePagination(req.query, { defaultLimit: 20, maxLimit: 50 });

    const baseFilter = { userId: req.user._id };
    if (status === 'unread') {
      baseFilter.readAt = null;
    }

    const queryFilter = cursorFilter
      ? { $and: [baseFilter, cursorFilter] }
      : baseFilter;

    const docs = await Notification.find(queryFilter)
      .sort({ createdAt: -1, _id: -1 })
      .limit(limit + 1)
      .lean();

    const result = buildPaginatedResult(docs, limit);
    res.json(result);
  })
);

// GET /api/notifications/unread-count
router.get(
  '/unread-count',
  authMiddleware,
  asyncHandler(async (req, res) => {
    const count = await Notification.countDocuments({
      userId: req.user._id,
      readAt: null,
    });
    res.json({ count });
  })
);

// PATCH /api/notifications/:id/read
router.patch(
  '/:id/read',
  authMiddleware,
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => {
    const notif = await Notification.findOneAndUpdate(
      { _id: req.validatedParams.id, userId: req.user._id },
      { $set: { readAt: new Date() } },
      { returnDocument: 'after' }
    );
    if (!notif) {
      return res.status(404).json({ message: 'Notification not found' });
    }
    return res.json(notif);
  })
);

// POST /api/notifications/read-all
router.post(
  '/read-all',
  authMiddleware,
  asyncHandler(async (req, res) => {
    const result = await Notification.updateMany(
      { userId: req.user._id, readAt: null },
      { $set: { readAt: new Date() } }
    );
    res.json({ updated: result.modifiedCount ?? 0 });
  })
);

// DELETE /api/notifications/:id
router.delete(
  '/:id',
  authMiddleware,
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => {
    const deleted = await Notification.findOneAndDelete({
      _id: req.validatedParams.id,
      userId: req.user._id,
    });
    if (!deleted) {
      return res.status(404).json({ message: 'Notification not found' });
    }
    return res.json({ deleted: true, id: req.validatedParams.id });
  })
);

export default router;
