import express from 'express';
import { z } from 'zod';
import authMiddleware from '../middleware/authMiddleware.js';
import { requireHouseMember, requirePermission } from '../middleware/houseAccess.js';
import { validate, objectIdSchema } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { CURRENCY_CODES } from '../config/currencies.js';
import { toMinor } from '../utils/money.js';
import MaintenanceLog from '../models/MaintenanceLog.js';
import VendorContact from '../models/VendorContact.js';
import ServiceReminder from '../models/ServiceReminder.js';
import Upload from '../models/Upload.js';
import Expense from '../models/Expense.js';
import activityService from '../services/activityService.js';

const router = express.Router({ mergeParams: true });

const createLogSchema = z.object({
  issue: z.string().trim().min(1).max(200),
  date: z.string().refine((v) => !Number.isNaN(new Date(v).getTime()), 'Invalid date').optional(),
  status: z.enum(['reported', 'scheduled', 'fixed']).optional().default('reported'),
  costMinor: z.number().int().nonnegative().optional(),
  cost: z.number().nonnegative().optional(),
  currency: z.string().trim().transform((v) => v.toUpperCase()).refine((v) => CURRENCY_CODES.includes(v)).optional(),
  expenseId: objectIdSchema.nullable().optional().default(null),
  vendorId: objectIdSchema.nullable().optional().default(null),
  photos: z.array(objectIdSchema).max(10).optional().default([]),
  notes: z.string().trim().max(1500).optional().default(''),
});

const updateLogSchema = z.object({
  issue: z.string().trim().min(1).max(200).optional(),
  status: z.enum(['reported', 'scheduled', 'fixed']).optional(),
  costMinor: z.number().int().nonnegative().optional(),
  vendorId: objectIdSchema.nullable().optional(),
  expenseId: objectIdSchema.nullable().optional(),
  notes: z.string().trim().max(1500).optional(),
});

const createVendorSchema = z.object({
  name: z.string().trim().min(1).max(120),
  trade: z.string().trim().min(1).max(80),
  phone: z.string().trim().min(3).max(40),
  notes: z.string().trim().max(500).optional().default(''),
});

const createServiceSchema = z.object({
  title: z.string().trim().min(1).max(140),
  intervalDays: z.number().int().min(1).max(1825).optional().default(180),
  nextDueDate: z.string().refine((v) => !Number.isNaN(new Date(v).getTime()), 'Invalid due date'),
  vendorId: objectIdSchema.nullable().optional().default(null),
});

const entryParamsSchema = z.object({ houseId: objectIdSchema, entryId: objectIdSchema });
const vendorParamsSchema = z.object({ houseId: objectIdSchema, vendorId: objectIdSchema });
const serviceParamsSchema = z.object({ houseId: objectIdSchema, serviceId: objectIdSchema });

// GET /api/houses/:houseId/maintenance — returns logs, vendors, and service reminders
router.get(
  '/',
  authMiddleware,
  requireHouseMember('houseId'),
  asyncHandler(async (req, res) => {
    const [logs, vendors, services] = await Promise.all([
      MaintenanceLog.find({ houseId: req.house._id })
        .sort({ date: -1, createdAt: -1 })
        .populate('reportedBy', 'name username')
        .populate('vendorId', 'name trade phone')
        .populate('expenseId', 'title amount amountMinor currency')
        .populate('photos', '_id originalName mimeType')
        .lean(),
      VendorContact.find({ houseId: req.house._id }).sort({ trade: 1, name: 1 }).lean(),
      ServiceReminder.find({ houseId: req.house._id })
        .sort({ nextDueDate: 1 })
        .populate('vendorId', 'name trade phone')
        .lean(),
    ]);

    res.json({ logs, vendors, services });
  })
);

// POST /api/houses/:houseId/maintenance
router.post(
  '/',
  authMiddleware,
  requireHouseMember('houseId'),
  requirePermission('maintenance:manage'),
  validate({ body: createLogSchema }),
  asyncHandler(async (req, res) => {
    const body = req.validatedBody;
    const currency = body.currency || req.house.baseCurrency || 'INR';
    const costMinor = body.costMinor !== undefined
      ? body.costMinor
      : (body.cost !== undefined ? toMinor(body.cost, currency) : 0);

    if (body.photos.length > 0) {
      const count = await Upload.countDocuments({ _id: { $in: body.photos }, houseId: req.house._id });
      if (count !== body.photos.length) {
        return res.status(400).json({ message: 'Invalid photo upload for this house' });
      }
    }
    if (body.vendorId) {
      const v = await VendorContact.findOne({ _id: body.vendorId, houseId: req.house._id }).lean();
      if (!v) return res.status(400).json({ message: 'Vendor not found in this house' });
    }
    if (body.expenseId) {
      const exp = await Expense.findOne({ _id: body.expenseId, houseId: req.house._id, deletedAt: null }).lean();
      if (!exp) return res.status(400).json({ message: 'Linked expense not found in this house' });
    }

    const log = await MaintenanceLog.create({
      houseId: req.house._id,
      reportedBy: req.user._id,
      issue: body.issue,
      date: body.date ? new Date(body.date) : new Date(),
      status: body.status,
      costMinor,
      currency,
      expenseId: body.expenseId,
      vendorId: body.vendorId,
      photos: body.photos,
      notes: body.notes,
    });

    const populated = await MaintenanceLog.findById(log._id)
      .populate('reportedBy', 'name username')
      .populate('vendorId', 'name trade phone')
      .populate('photos', '_id originalName mimeType')
      .lean();

    await activityService.log(
      req.house._id,
      req.user._id,
      'maintenance_logged',
      { entityType: 'maintenance', entityId: log._id, label: body.issue },
      `Logged maintenance issue "${body.issue}"`
    );

    return res.status(201).json(populated);
  })
);

// PATCH /api/houses/:houseId/maintenance/:entryId
router.patch(
  '/:entryId',
  authMiddleware,
  requireHouseMember('houseId'),
  requirePermission('maintenance:manage'),
  validate({ params: entryParamsSchema, body: updateLogSchema }),
  asyncHandler(async (req, res) => {
    const body = req.validatedBody;
    const update = {};
    if (body.issue !== undefined) update.issue = body.issue;
    if (body.status !== undefined) update.status = body.status;
    if (body.costMinor !== undefined) update.costMinor = body.costMinor;
    if (body.vendorId !== undefined) update.vendorId = body.vendorId;
    if (body.expenseId !== undefined) update.expenseId = body.expenseId;
    if (body.notes !== undefined) update.notes = body.notes;

    const updated = await MaintenanceLog.findOneAndUpdate(
      { _id: req.validatedParams.entryId, houseId: req.house._id },
      { $set: update },
      { returnDocument: 'after' }
    )
      .populate('reportedBy', 'name username')
      .populate('vendorId', 'name trade phone')
      .populate('photos', '_id originalName mimeType')
      .lean();

    if (!updated) return res.status(404).json({ message: 'Maintenance log not found' });
    return res.json(updated);
  })
);

// DELETE /api/houses/:houseId/maintenance/:entryId
router.delete(
  '/:entryId',
  authMiddleware,
  requireHouseMember('houseId'),
  requirePermission('maintenance:manage'),
  validate({ params: entryParamsSchema }),
  asyncHandler(async (req, res) => {
    const deleted = await MaintenanceLog.findOneAndDelete({
      _id: req.validatedParams.entryId,
      houseId: req.house._id,
    });
    if (!deleted) return res.status(404).json({ message: 'Maintenance log not found' });
    return res.json({ deleted: true, id: String(deleted._id) });
  })
);

// POST /api/houses/:houseId/maintenance/vendors
router.post(
  '/vendors',
  authMiddleware,
  requireHouseMember('houseId'),
  requirePermission('maintenance:manage'),
  validate({ body: createVendorSchema }),
  asyncHandler(async (req, res) => {
    const vendor = await VendorContact.create({
      houseId: req.house._id,
      addedBy: req.user._id,
      ...req.validatedBody,
    });
    res.status(201).json(vendor);
  })
);

// DELETE /api/houses/:houseId/maintenance/vendors/:vendorId
router.delete(
  '/vendors/:vendorId',
  authMiddleware,
  requireHouseMember('houseId'),
  requirePermission('maintenance:manage'),
  validate({ params: vendorParamsSchema }),
  asyncHandler(async (req, res) => {
    const deleted = await VendorContact.findOneAndDelete({
      _id: req.validatedParams.vendorId,
      houseId: req.house._id,
    });
    if (!deleted) return res.status(404).json({ message: 'Vendor not found' });
    return res.json({ deleted: true });
  })
);

// POST /api/houses/:houseId/maintenance/services
router.post(
  '/services',
  authMiddleware,
  requireHouseMember('houseId'),
  requirePermission('maintenance:manage'),
  validate({ body: createServiceSchema }),
  asyncHandler(async (req, res) => {
    const body = req.validatedBody;
    const svc = await ServiceReminder.create({
      houseId: req.house._id,
      createdBy: req.user._id,
      title: body.title,
      intervalDays: body.intervalDays,
      nextDueDate: new Date(body.nextDueDate),
      vendorId: body.vendorId,
    });
    res.status(201).json(svc);
  })
);

// POST /api/houses/:houseId/maintenance/services/:serviceId/complete
router.post(
  '/services/:serviceId/complete',
  authMiddleware,
  requireHouseMember('houseId'),
  requirePermission('maintenance:manage'),
  validate({ params: serviceParamsSchema }),
  asyncHandler(async (req, res) => {
    const svc = await ServiceReminder.findOne({
      _id: req.validatedParams.serviceId,
      houseId: req.house._id,
    });
    if (!svc) return res.status(404).json({ message: 'Service reminder not found' });

    const now = new Date();
    const next = new Date(now.getTime() + svc.intervalDays * 24 * 60 * 60 * 1000);
    svc.lastServicedAt = now;
    svc.nextDueDate = next;
    await svc.save();

    return res.json(svc);
  })
);

// DELETE /api/houses/:houseId/maintenance/services/:serviceId
router.delete(
  '/services/:serviceId',
  authMiddleware,
  requireHouseMember('houseId'),
  requirePermission('maintenance:manage'),
  validate({ params: serviceParamsSchema }),
  asyncHandler(async (req, res) => {
    const deleted = await ServiceReminder.findOneAndDelete({
      _id: req.validatedParams.serviceId,
      houseId: req.house._id,
    });
    if (!deleted) return res.status(404).json({ message: 'Service reminder not found' });
    return res.json({ deleted: true });
  })
);

export default router;
