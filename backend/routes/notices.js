import express from 'express';
import { z } from 'zod';
import authMiddleware from '../middleware/authMiddleware.js';
import { requireHouseMember, requirePermission } from '../middleware/houseAccess.js';
import { validate, objectIdSchema } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { parsePagination, buildPaginatedResult } from '../utils/pagination.js';
import Notice from '../models/Notice.js';
import Upload from '../models/Upload.js';
import User from '../models/User.js';
import { notify } from '../services/notificationService.js';
import activityService from '../services/activityService.js';

const router = express.Router({ mergeParams: true });

const createNoticeSchema = z.object({
  title: z.string().trim().min(1).max(160),
  body: z.string().trim().min(1).max(3000),
  attachmentUploadId: objectIdSchema.nullable().optional().default(null),
});

const noticeParamsSchema = z.object({
  houseId: objectIdSchema,
  noticeId: objectIdSchema,
});

// GET /api/houses/:houseId/notices
router.get(
  '/',
  authMiddleware,
  requireHouseMember('houseId'),
  asyncHandler(async (req, res) => {
    const { limit, cursorFilter } = parsePagination(req.query, { defaultLimit: 20, maxLimit: 50 });
    const baseFilter = { houseId: req.house._id };
    const filter = cursorFilter ? { $and: [baseFilter, cursorFilter] } : baseFilter;

    const docs = await Notice.find(filter)
      .sort({ pinned: -1, createdAt: -1, _id: -1 })
      .limit(limit + 1)
      .populate('authorId', 'name username')
      .populate('attachmentUploadId', '_id originalName mimeType')
      .lean();

    res.json(buildPaginatedResult(docs, limit));
  })
);

// POST /api/houses/:houseId/notices
router.post(
  '/',
  authMiddleware,
  requireHouseMember('houseId'),
  requirePermission('notice:create'),
  validate({ body: createNoticeSchema }),
  asyncHandler(async (req, res) => {
    const { title, body, attachmentUploadId } = req.validatedBody;
    let verifiedAttachment = null;

    if (attachmentUploadId) {
      const upload = await Upload.findOne({ _id: attachmentUploadId, houseId: req.house._id }).lean();
      if (!upload) {
        return res.status(400).json({ message: 'Attachment does not belong to this house' });
      }
      verifiedAttachment = upload._id;
    }

    const notice = await Notice.create({
      houseId: req.house._id,
      authorId: req.user._id,
      title,
      body,
      attachmentUploadId: verifiedAttachment,
    });

    const populated = await Notice.findById(notice._id)
      .populate('authorId', 'name username')
      .populate('attachmentUploadId', '_id originalName mimeType')
      .lean();

    const actor = await User.findById(req.user._id).select('name').lean();
    const recipientIds = [req.house.adminId, ...(req.house.members || [])];
    await notify(recipientIds, {
      houseId: req.house._id,
      actorId: req.user._id,
      type: 'notice_posted',
      title: `New notice: ${title}`,
      body: body.slice(0, 140),
      link: { route: '/house', entityType: 'notice', entityId: notice._id },
    });

    await activityService.log(
      req.house._id,
      req.user._id,
      'notice_posted',
      { entityType: 'notice', entityId: notice._id, label: title },
      `${actor?.name || 'Someone'} posted notice "${title}"`
    );

    return res.status(201).json(populated);
  })
);

// PATCH /api/houses/:houseId/notices/:noticeId/pin — admin only
router.patch(
  '/:noticeId/pin',
  authMiddleware,
  requireHouseMember('houseId'),
  requirePermission('notice:pin'),
  validate({ params: noticeParamsSchema }),
  asyncHandler(async (req, res) => {
    const existing = await Notice.findOne({
      _id: req.validatedParams.noticeId,
      houseId: req.house._id,
    });
    if (!existing) return res.status(404).json({ message: 'Notice not found' });

    existing.pinned = !existing.pinned;
    existing.pinnedAt = existing.pinned ? new Date() : null;
    existing.pinnedBy = existing.pinned ? req.user._id : null;
    await existing.save();

    const populated = await Notice.findById(existing._id)
      .populate('authorId', 'name username')
      .populate('attachmentUploadId', '_id originalName mimeType')
      .lean();
    return res.json(populated);
  })
);

// DELETE /api/houses/:houseId/notices/:noticeId — author or admin
router.delete(
  '/:noticeId',
  authMiddleware,
  requireHouseMember('houseId'),
  validate({ params: noticeParamsSchema }),
  asyncHandler(async (req, res) => {
    const notice = await Notice.findOne({
      _id: req.validatedParams.noticeId,
      houseId: req.house._id,
    });
    if (!notice) return res.status(404).json({ message: 'Notice not found' });

    const isAuthor = String(notice.authorId) === String(req.user._id);
    if (req.houseRole !== 'admin' && !(isAuthor && req.houseRole === 'member')) {
      return res.status(403).json({ message: 'Forbidden: only the author or an admin can delete this notice' });
    }

    await notice.deleteOne();
    return res.json({ deleted: true, id: String(notice._id) });
  })
);

export default router;
