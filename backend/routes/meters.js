import express from 'express';
import { z } from 'zod';
import authMiddleware from '../middleware/authMiddleware.js';
import { requireHouseMember, requirePermission } from '../middleware/houseAccess.js';
import { validate, objectIdSchema } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { computeMeterHistory } from '../utils/meterMath.js';
import UtilityMeter from '../models/UtilityMeter.js';
import Upload from '../models/Upload.js';
import activityService from '../services/activityService.js';

const router = express.Router({ mergeParams: true });

const createMeterSchema = z.object({
  name: z.string().trim().min(1).max(120),
  type: z.enum(['electricity', 'water', 'gas', 'other']).optional().default('electricity'),
  unit: z.string().trim().min(1).max(24).optional().default('kWh'),
  rateMinorPerUnit: z.number().int().nonnegative().optional().default(0),
});

const addReadingSchema = z.object({
  value: z.number().nonnegative(),
  date: z.string().refine((v) => !Number.isNaN(new Date(v).getTime()), 'Invalid reading date').optional(),
  photoUploadId: objectIdSchema.nullable().optional().default(null),
  note: z.string().trim().max(200).optional().default(''),
});

const meterParamsSchema = z.object({
  houseId: objectIdSchema,
  meterId: objectIdSchema,
});

function serializeMeter(meter) {
  const computed = computeMeterHistory(meter.readings || [], meter.rateMinorPerUnit || 0);
  return {
    ...meter,
    ...computed,
  };
}

// GET /api/houses/:houseId/meters
router.get(
  '/',
  authMiddleware,
  requireHouseMember('houseId'),
  asyncHandler(async (req, res) => {
    const meters = await UtilityMeter.find({ houseId: req.house._id })
      .sort({ createdAt: 1 })
      .populate('readings.recordedBy', 'name username')
      .lean();

    res.json({ meters: meters.map(serializeMeter) });
  })
);

// POST /api/houses/:houseId/meters
router.post(
  '/',
  authMiddleware,
  requireHouseMember('houseId'),
  requirePermission('meter:manage'),
  validate({ body: createMeterSchema }),
  asyncHandler(async (req, res) => {
    const meter = await UtilityMeter.create({
      houseId: req.house._id,
      createdBy: req.user._id,
      ...req.validatedBody,
      currency: req.house.baseCurrency || 'INR',
      readings: [],
    });
    res.status(201).json(serializeMeter(meter.toObject()));
  })
);

// POST /api/houses/:houseId/meters/:meterId/readings
router.post(
  '/:meterId/readings',
  authMiddleware,
  requireHouseMember('houseId'),
  requirePermission('meter:manage'),
  validate({ params: meterParamsSchema, body: addReadingSchema }),
  asyncHandler(async (req, res) => {
    const body = req.validatedBody;
    if (body.photoUploadId) {
      const up = await Upload.findOne({ _id: body.photoUploadId, houseId: req.house._id }).lean();
      if (!up) return res.status(400).json({ message: 'Photo upload does not belong to this house' });
    }

    const meter = await UtilityMeter.findOneAndUpdate(
      { _id: req.validatedParams.meterId, houseId: req.house._id },
      {
        $push: {
          readings: {
            value: body.value,
            date: body.date ? new Date(body.date) : new Date(),
            photoUploadId: body.photoUploadId,
            recordedBy: req.user._id,
            note: body.note,
          },
        },
      },
      { returnDocument: 'after' }
    )
      .populate('readings.recordedBy', 'name username')
      .lean();

    if (!meter) return res.status(404).json({ message: 'Utility meter not found' });

    await activityService.log(
      req.house._id,
      req.user._id,
      'meter_reading',
      { entityType: 'meter', entityId: meter._id, label: meter.name },
      `Logged ${meter.name} reading: ${body.value} ${meter.unit}`
    );

    return res.status(201).json(serializeMeter(meter));
  })
);

// DELETE /api/houses/:houseId/meters/:meterId
router.delete(
  '/:meterId',
  authMiddleware,
  requireHouseMember('houseId'),
  requirePermission('meter:manage'),
  validate({ params: meterParamsSchema }),
  asyncHandler(async (req, res) => {
    const deleted = await UtilityMeter.findOneAndDelete({
      _id: req.validatedParams.meterId,
      houseId: req.house._id,
    });
    if (!deleted) return res.status(404).json({ message: 'Utility meter not found' });
    return res.json({ deleted: true });
  })
);

export default router;
