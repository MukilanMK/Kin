import express from 'express';
import multer from 'multer';
import authMiddleware from '../middleware/authMiddleware.js';
import { requireHouseMember, requirePermission } from '../middleware/houseAccess.js';
import { requireColonyMember } from '../middleware/communityAccess.js';
import { validate, objectIdSchema } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { resolveHouseRole } from '../utils/permissions.js';
import House from '../models/House.js';
import Community from '../models/Community.js';
import Upload from '../models/Upload.js';
import {
  ALLOWED_MIME_TYPES,
  generateSafeStorageKey,
  getMaxUploadBytes,
  getStorageDriver,
  matchesMagicBytes,
} from '../services/storage/index.js';
import { z } from 'zod';

const router = express.Router();

const uploadMiddleware = (req, res, next) => {
  const maxBytes = getMaxUploadBytes();
  const handler = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: maxBytes, files: 1 },
  }).single('file');

  handler(req, res, (err) => {
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({ message: `File exceeds ${Math.round(maxBytes / (1024 * 1024))} MB limit` });
      }
      return res.status(400).json({ message: err.message });
    }
    if (err) return next(err);
    return next();
  });
};

// POST /api/houses/:houseId/uploads
router.post(
  '/houses/:houseId/uploads',
  authMiddleware,
  requireHouseMember('houseId'),
  requirePermission('upload:create'),
  uploadMiddleware,
  asyncHandler(async (req, res) => {
    const file = req.file;
    if (!file) {
      return res.status(400).json({ message: 'No file uploaded' });
    }

    if (!ALLOWED_MIME_TYPES[file.mimetype]) {
      return res.status(400).json({ message: 'Unsupported file type. Only images (JPEG, PNG, WebP, GIF) and PDF are allowed.' });
    }

    if (!matchesMagicBytes(file.buffer, file.mimetype)) {
      return res.status(400).json({ message: 'File content does not match declared MIME type' });
    }

    const driver = getStorageDriver();
    const storageKey = generateSafeStorageKey(file.mimetype);
    await driver.save({ storageKey, buffer: file.buffer, mimeType: file.mimetype });

    const doc = await Upload.create({
      houseId: req.house._id,
      uploadedBy: req.user._id,
      originalName: String(file.originalname || 'file').slice(0, 255),
      storageKey,
      driver: driver.name,
      mimeType: file.mimetype,
      sizeBytes: file.size,
    });

    return res.status(201).json({
      _id: doc._id,
      houseId: doc.houseId,
      originalName: doc.originalName,
      mimeType: doc.mimeType,
      sizeBytes: doc.sizeBytes,
      url: `/api/uploads/${doc._id}`,
      createdAt: doc.createdAt,
    });
  })
);

// POST /api/community/:communityId/uploads — colony member uploads
router.post(
  '/community/:communityId/uploads',
  authMiddleware,
  requireColonyMember('communityId'),
  uploadMiddleware,
  asyncHandler(async (req, res) => {
    const file = req.file;
    if (!file) return res.status(400).json({ message: 'No file uploaded' });
    if (!ALLOWED_MIME_TYPES[file.mimetype]) {
      return res.status(400).json({ message: 'Unsupported file type. Only images and PDF are allowed.' });
    }
    if (!matchesMagicBytes(file.buffer, file.mimetype)) {
      return res.status(400).json({ message: 'File content does not match declared MIME type' });
    }

    const driver = getStorageDriver();
    const storageKey = generateSafeStorageKey(file.mimetype);
    await driver.save({ storageKey, buffer: file.buffer, mimeType: file.mimetype });

    const doc = await Upload.create({
      communityId: req.community._id,
      uploadedBy: req.user._id,
      originalName: String(file.originalname || 'file').slice(0, 255),
      storageKey,
      driver: driver.name,
      mimeType: file.mimetype,
      sizeBytes: file.size,
    });

    return res.status(201).json({
      _id: doc._id,
      communityId: doc.communityId,
      originalName: doc.originalName,
      mimeType: doc.mimeType,
      sizeBytes: doc.sizeBytes,
      url: `/api/uploads/${doc._id}`,
      createdAt: doc.createdAt,
    });
  })
);

const uploadIdParamSchema = z.object({ uploadId: objectIdSchema });

// GET /api/uploads/:uploadId — authorized house or colony members only
router.get(
  '/uploads/:uploadId',
  authMiddleware,
  validate({ params: uploadIdParamSchema }),
  asyncHandler(async (req, res) => {
    const doc = await Upload.findById(req.validatedParams.uploadId);
    if (!doc) {
      return res.status(404).json({ message: 'File not found' });
    }

    if (doc.houseId) {
      const house = await House.findById(doc.houseId);
      if (!house) return res.status(404).json({ message: 'House not found' });
      const role = resolveHouseRole(req.user, house);
      if (!role) return res.status(403).json({ message: 'Forbidden: not a member of this house' });
    } else if (doc.communityId) {
      const community = await Community.findById(doc.communityId).lean();
      if (!community) return res.status(404).json({ message: 'Community not found' });
      const isColonyAdmin = String(community.adminId) === String(req.user._id);
      const userHouse = await House.findOne({
        _id: { $in: community.houses || [] },
        $or: [{ adminId: req.user._id }, { members: req.user._id }],
      }).select('_id').lean();
      if (!isColonyAdmin && !userHouse) {
        return res.status(403).json({ message: 'Forbidden: not a member of this community' });
      }
    } else {
      return res.status(403).json({ message: 'Forbidden' });
    }

    const driver = getStorageDriver();
    const buffer = await driver.read({ storageKey: doc.storageKey });

    res.setHeader('Content-Type', doc.mimeType);
    res.setHeader('Content-Disposition', `inline; filename="${doc.originalName.replace(/["\r\n]/g, '_')}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.send(buffer);
  })
);

export default router;
