import express from 'express';
import { z } from 'zod';
import authMiddleware from '../middleware/authMiddleware.js';
import { requireHouseMember, requirePermission } from '../middleware/houseAccess.js';
import { validate, objectIdSchema } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { CURRENCY_CODES } from '../config/currencies.js';
import { toMinor } from '../utils/money.js';
import HouseholdAsset from '../models/HouseholdAsset.js';
import Upload from '../models/Upload.js';
import HouseDocument from '../models/HouseDocument.js';
import activityService from '../services/activityService.js';

const router = express.Router({ mergeParams: true });

const createAssetSchema = z.object({
  name: z.string().trim().min(1).max(140),
  category: z.string().trim().min(1).max(60).optional().default('appliance'),
  room: z.string().trim().min(1).max(60).optional().default('common'),
  purchaseDate: z.string().refine((v) => !Number.isNaN(new Date(v).getTime()), 'Invalid purchase date').nullable().optional(),
  priceMinor: z.number().int().nonnegative().optional(),
  price: z.number().nonnegative().optional(),
  currency: z.string().trim().transform((v) => v.toUpperCase()).refine((v) => CURRENCY_CODES.includes(v)).optional(),
  serialNumber: z.string().trim().max(100).optional().default(''),
  photoUploadId: objectIdSchema.nullable().optional().default(null),
  billUploadId: objectIdSchema.nullable().optional().default(null),
  documentId: objectIdSchema.nullable().optional().default(null),
  warrantyExpiry: z.string().refine((v) => !Number.isNaN(new Date(v).getTime()), 'Invalid warranty date').nullable().optional(),
});

const assetParamsSchema = z.object({
  houseId: objectIdSchema,
  assetId: objectIdSchema,
});

// GET /api/houses/:houseId/assets?room=&category=
router.get(
  '/',
  authMiddleware,
  requireHouseMember('houseId'),
  asyncHandler(async (req, res) => {
    const filter = { houseId: req.house._id };
    if (typeof req.query.room === 'string' && req.query.room.trim()) {
      filter.room = req.query.room.trim().toLowerCase();
    }
    if (typeof req.query.category === 'string' && req.query.category.trim()) {
      filter.category = req.query.category.trim().toLowerCase();
    }

    const assets = await HouseholdAsset.find(filter)
      .sort({ warrantyExpiry: 1, createdAt: -1 })
      .populate('photoUploadId', '_id originalName mimeType')
      .populate('billUploadId', '_id originalName mimeType')
      .populate('documentId', '_id title')
      .lean();

    res.json({ assets });
  })
);

// GET /api/houses/:houseId/assets/expiring-soon
router.get(
  '/expiring-soon',
  authMiddleware,
  requireHouseMember('houseId'),
  asyncHandler(async (req, res) => {
    const now = new Date();
    const in30Days = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
    const expiring = await HouseholdAsset.find({
      houseId: req.house._id,
      warrantyExpiry: { $gte: now, $lte: in30Days },
    })
      .sort({ warrantyExpiry: 1 })
      .lean();

    res.json({ assets: expiring });
  })
);

// POST /api/houses/:houseId/assets
router.post(
  '/',
  authMiddleware,
  requireHouseMember('houseId'),
  requirePermission('inventory:manage'),
  validate({ body: createAssetSchema }),
  asyncHandler(async (req, res) => {
    const body = req.validatedBody;
    const currency = body.currency || req.house.baseCurrency || 'INR';
    const priceMinor = body.priceMinor !== undefined
      ? body.priceMinor
      : (body.price !== undefined ? toMinor(body.price, currency) : 0);

    for (const uid of [body.photoUploadId, body.billUploadId].filter(Boolean)) {
      const up = await Upload.findOne({ _id: uid, houseId: req.house._id }).lean();
      if (!up) return res.status(400).json({ message: 'Upload does not belong to this house' });
    }
    if (body.documentId) {
      const doc = await HouseDocument.findOne({ _id: body.documentId, houseId: req.house._id }).lean();
      if (!doc) return res.status(400).json({ message: 'Document does not belong to this house' });
    }

    const asset = await HouseholdAsset.create({
      houseId: req.house._id,
      addedBy: req.user._id,
      name: body.name,
      category: body.category.toLowerCase(),
      room: body.room.toLowerCase(),
      purchaseDate: body.purchaseDate ? new Date(body.purchaseDate) : null,
      priceMinor,
      currency,
      serialNumber: body.serialNumber,
      photoUploadId: body.photoUploadId,
      billUploadId: body.billUploadId,
      documentId: body.documentId,
      warrantyExpiry: body.warrantyExpiry ? new Date(body.warrantyExpiry) : null,
    });

    await activityService.log(
      req.house._id,
      req.user._id,
      'asset_added',
      { entityType: 'asset', entityId: asset._id, label: body.name },
      `Added household item "${body.name}"`
    );

    return res.status(201).json(asset);
  })
);

// DELETE /api/houses/:houseId/assets/:assetId
router.delete(
  '/:assetId',
  authMiddleware,
  requireHouseMember('houseId'),
  requirePermission('inventory:manage'),
  validate({ params: assetParamsSchema }),
  asyncHandler(async (req, res) => {
    const deleted = await HouseholdAsset.findOneAndDelete({
      _id: req.validatedParams.assetId,
      houseId: req.house._id,
    });
    if (!deleted) return res.status(404).json({ message: 'Asset not found' });
    return res.json({ deleted: true });
  })
);

export default router;
