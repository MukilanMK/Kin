import express from 'express';
import authMiddleware from '../middleware/authMiddleware.js';
import { requireHouseMember } from '../middleware/houseAccess.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { parsePagination, buildPaginatedResult } from '../utils/pagination.js';
import Activity from '../models/Activity.js';

const router = express.Router({ mergeParams: true });

// GET /api/houses/:houseId/activity?limit&cursor
router.get(
  '/',
  authMiddleware,
  requireHouseMember('houseId'),
  asyncHandler(async (req, res) => {
    const { limit, cursorFilter } = parsePagination(req.query, { defaultLimit: 20, maxLimit: 50 });
    const baseFilter = { houseId: req.house._id };
    const filter = cursorFilter ? { $and: [baseFilter, cursorFilter] } : baseFilter;

    const docs = await Activity.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .limit(limit + 1)
      .populate('actorId', 'name username')
      .lean();

    res.json(buildPaginatedResult(docs, limit));
  })
);

export default router;
