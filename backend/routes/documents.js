import express from 'express';
import { z } from 'zod';
import authMiddleware from '../middleware/authMiddleware.js';
import { requireHouseMember, requirePermission } from '../middleware/houseAccess.js';
import { validate, objectIdSchema } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { resolveHouseRole } from '../utils/permissions.js';
import { signDocumentToken, verifyDocumentToken } from '../utils/signedUrl.js';
import { getStorageDriver } from '../services/storage/index.js';
import HouseDocument from '../models/HouseDocument.js';
import House from '../models/House.js';
import Upload from '../models/Upload.js';
import activityService from '../services/activityService.js';

const router = express.Router({ mergeParams: true });

const createDocSchema = z.object({
  title: z.string().trim().min(1).max(160),
  category: z.enum(['rent_agreement', 'warranty', 'manual', 'id_doc', 'insurance', 'other']).optional().default('other'),
  tags: z.array(z.string().trim().min(1).max(40)).max(15).optional().default([]),
  expiryDate: z.string().refine((v) => !Number.isNaN(new Date(v).getTime()), 'Invalid expiry date').nullable().optional(),
  notes: z.string().trim().max(1000).optional().default(''),
  visibility: z.enum(['all', 'admins']).optional().default('all'),
  uploadId: objectIdSchema,
});

const docParamsSchema = z.object({
  houseId: objectIdSchema,
  docId: objectIdSchema,
});

// GET /api/houses/:houseId/documents
router.get(
  '/',
  authMiddleware,
  requireHouseMember('houseId'),
  asyncHandler(async (req, res) => {
    const filter = { houseId: req.house._id };
    if (req.houseRole !== 'admin') {
      filter.visibility = 'all';
    }
    if (typeof req.query.category === 'string' && req.query.category.trim()) {
      filter.category = req.query.category.trim();
    }
    if (typeof req.query.tag === 'string' && req.query.tag.trim()) {
      filter.tags = req.query.tag.trim();
    }

    const docs = await HouseDocument.find(filter)
      .sort({ createdAt: -1 })
      .populate('uploadedBy', 'name username')
      .populate('uploadId', '_id originalName mimeType sizeBytes')
      .lean();

    res.json({ documents: docs });
  })
);

// POST /api/houses/:houseId/documents
router.post(
  '/',
  authMiddleware,
  requireHouseMember('houseId'),
  requirePermission('document:create'),
  validate({ body: createDocSchema }),
  asyncHandler(async (req, res) => {
    const body = req.validatedBody;
    if (body.visibility === 'admins' && req.houseRole !== 'admin') {
      return res.status(403).json({ message: 'Only admins can upload admin-only documents' });
    }

    const upload = await Upload.findOne({ _id: body.uploadId, houseId: req.house._id }).lean();
    if (!upload) {
      return res.status(400).json({ message: 'Upload does not belong to this house' });
    }

    const doc = await HouseDocument.create({
      houseId: req.house._id,
      uploadedBy: req.user._id,
      title: body.title,
      category: body.category,
      tags: body.tags,
      expiryDate: body.expiryDate ? new Date(body.expiryDate) : null,
      notes: body.notes,
      visibility: body.visibility,
      uploadId: upload._id,
    });

    const populated = await HouseDocument.findById(doc._id)
      .populate('uploadedBy', 'name username')
      .populate('uploadId', '_id originalName mimeType sizeBytes')
      .lean();

    await activityService.log(
      req.house._id,
      req.user._id,
      'document_uploaded',
      { entityType: 'document', entityId: doc._id, label: body.title },
      `Added document "${body.title}"`
    );

    return res.status(201).json(populated);
  })
);

// GET /api/houses/:houseId/documents/:docId/download-token
router.get(
  '/:docId/download-token',
  authMiddleware,
  requireHouseMember('houseId'),
  validate({ params: docParamsSchema }),
  asyncHandler(async (req, res) => {
    const doc = await HouseDocument.findOne({
      _id: req.validatedParams.docId,
      houseId: req.house._id,
    }).lean();
    if (!doc) return res.status(404).json({ message: 'Document not found' });

    if (doc.visibility === 'admins' && req.houseRole !== 'admin') {
      return res.status(403).json({ message: 'Forbidden: admin-only document' });
    }

    const token = signDocumentToken({
      docId: doc._id,
      houseId: req.house._id,
      userId: req.user._id,
      ttlSeconds: 300,
    });

    return res.json({
      token,
      expiresInSeconds: 300,
      url: `/api/houses/${req.house._id}/documents/${doc._id}/file?token=${encodeURIComponent(token)}`,
    });
  })
);

// GET /api/houses/:houseId/documents/:docId/file?token=...
router.get(
  '/:docId/file',
  validate({ params: docParamsSchema }),
  asyncHandler(async (req, res) => {
    const rawToken = typeof req.query.token === 'string' ? req.query.token : '';
    const verified = verifyDocumentToken(rawToken);
    if (!verified.valid) {
      return res.status(401).json({
        message: verified.reason === 'expired' ? 'Download URL expired' : 'Invalid download token',
      });
    }

    const { docId, houseId, userId } = verified.payload;
    if (docId !== req.validatedParams.docId || houseId !== req.validatedParams.houseId) {
      return res.status(403).json({ message: 'Token does not match requested document' });
    }

    const house = await House.findById(houseId).lean();
    if (!house) return res.status(404).json({ message: 'House not found' });

    const role = resolveHouseRole({ _id: userId }, house);
    if (!role) return res.status(403).json({ message: 'Forbidden: not a house member' });

    const doc = await HouseDocument.findOne({ _id: docId, houseId }).populate('uploadId').lean();
    if (!doc || !doc.uploadId) return res.status(404).json({ message: 'Document not found' });
    if (doc.visibility === 'admins' && role !== 'admin') {
      return res.status(403).json({ message: 'Forbidden: admin-only document' });
    }

    const driver = getStorageDriver();
    const buffer = await driver.read({ storageKey: doc.uploadId.storageKey });
    res.setHeader('Content-Type', doc.uploadId.mimeType);
    res.setHeader('Content-Disposition', `inline; filename="${doc.uploadId.originalName.replace(/["\r\n]/g, '_')}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.send(buffer);
  })
);

// DELETE /api/houses/:houseId/documents/:docId
router.delete(
  '/:docId',
  authMiddleware,
  requireHouseMember('houseId'),
  validate({ params: docParamsSchema }),
  asyncHandler(async (req, res) => {
    const doc = await HouseDocument.findOne({ _id: req.validatedParams.docId, houseId: req.house._id });
    if (!doc) return res.status(404).json({ message: 'Document not found' });

    const isUploader = String(doc.uploadedBy) === String(req.user._id);
    if (req.houseRole !== 'admin' && !(isUploader && req.houseRole === 'member')) {
      return res.status(403).json({ message: 'Forbidden: cannot delete this document' });
    }

    await doc.deleteOne();
    return res.json({ deleted: true, id: String(doc._id) });
  })
);

export default router;
