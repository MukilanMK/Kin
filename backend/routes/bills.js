import express from 'express';
import { z } from 'zod';
import authMiddleware from '../middleware/authMiddleware.js';
import { requireHouseMember, requirePermission } from '../middleware/houseAccess.js';
import { validate, objectIdSchema } from '../middleware/validate.js';
import { ensureCategoryExists } from './categories.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { CURRENCY_CODES } from '../config/currencies.js';
import { convertMinor, fromMinor, getRateBetween, toMinor } from '../utils/money.js';
import { computeExpenseSplits } from '../utils/settlementMath.js';
import { filterNonAwayUsers } from '../utils/away.js';
import { getRates } from '../services/exchangeRateService.js';
import { advanceDueDate } from '../services/billCronService.js';
import activityService from '../services/activityService.js';
import RecurringBill from '../models/RecurringBill.js';
import Expense from '../models/Expense.js';
import House from '../models/House.js';
import User from '../models/User.js';

const router = express.Router({ mergeParams: true });

const createBillSchema = z.object({
  name: z.string().trim().min(1).max(120),
  amountMinor: z.number().int().nonnegative().optional(),
  amount: z.number().nonnegative().optional(),
  isVariable: z.boolean().optional().default(false),
  currency: z
    .string()
    .trim()
    .transform((v) => v.toUpperCase())
    .refine((v) => CURRENCY_CODES.includes(v), 'Unsupported currency')
    .optional(),
  category: z.string().trim().min(1).max(60).optional().default('utilities'),
  frequency: z.enum(['weekly', 'monthly', 'yearly', 'custom']).optional().default('monthly'),
  intervalDays: z.number().int().min(1).max(365).optional().default(30),
  nextDueDate: z.string().refine((v) => !Number.isNaN(new Date(v).getTime()), 'Invalid due date'),
  splitType: z.enum(['equal', 'percentage', 'custom', 'shares', 'none']).optional().default('equal'),
  participants: z.array(objectIdSchema).optional().default([]),
  payerRotation: z.array(objectIdSchema).optional().default([]),
});

const updateBillSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  amountMinor: z.number().int().nonnegative().optional(),
  isVariable: z.boolean().optional(),
  frequency: z.enum(['weekly', 'monthly', 'yearly', 'custom']).optional(),
  intervalDays: z.number().int().min(1).max(365).optional(),
  nextDueDate: z.string().refine((v) => !Number.isNaN(new Date(v).getTime()), 'Invalid due date').optional(),
  active: z.boolean().optional(),
});

const payInstanceSchema = z.object({
  amountMinor: z.number().int().positive().optional(),
  amount: z.number().positive().optional(),
  createExpense: z.boolean().optional().default(true),
});

const billParamsSchema = z.object({
  houseId: objectIdSchema,
  billId: objectIdSchema,
});

const instanceParamsSchema = z.object({
  houseId: objectIdSchema,
  billId: objectIdSchema,
  instanceId: objectIdSchema,
});

// GET /api/houses/:houseId/bills
router.get(
  '/',
  authMiddleware,
  requireHouseMember('houseId'),
  asyncHandler(async (req, res) => {
    const bills = await RecurringBill.find({ houseId: req.house._id })
      .sort({ nextDueDate: 1 })
      .populate('participants', 'name username')
      .populate('payerRotation', 'name username')
      .lean();
    res.json({ bills });
  })
);

// POST /api/houses/:houseId/bills
router.post(
  '/',
  authMiddleware,
  requireHouseMember('houseId'),
  requirePermission('bill:manage'),
  validate({ body: createBillSchema }),
  asyncHandler(async (req, res) => {
    const body = req.validatedBody;
    const house = req.house;
    const currency = body.currency || house.baseCurrency || 'INR';
    const amountMinor = body.isVariable
      ? 0
      : (body.amountMinor !== undefined ? body.amountMinor : toMinor(body.amount || 0, currency));

    // Auto-register new category if not in house list
    await ensureCategoryExists(house, body.category);

    const dueDate = new Date(body.nextDueDate);
    const bill = await RecurringBill.create({
      houseId: house._id,
      name: body.name,
      amountMinor,
      isVariable: body.isVariable,
      currency,
      category: body.category.toLowerCase(),
      frequency: body.frequency,
      intervalDays: body.intervalDays,
      nextDueDate: advanceDueDate(dueDate, body.frequency, body.intervalDays),
      splitType: body.splitType,
      participants: body.participants,
      payerRotation: body.payerRotation,
      createdBy: req.user._id,
      instances: [{
        dueDate,
        amountMinor: body.isVariable ? null : amountMinor,
        status: 'upcoming',
      }],
    });

    await activityService.log(
      house._id,
      req.user._id,
      'bill_created',
      { entityType: 'bill', entityId: bill._id, label: bill.name },
      `Created recurring bill "${bill.name}"`
    );

    return res.status(201).json(bill);
  })
);

// PATCH /api/houses/:houseId/bills/:billId
router.patch(
  '/:billId',
  authMiddleware,
  requireHouseMember('houseId'),
  requirePermission('bill:manage'),
  validate({ params: billParamsSchema, body: updateBillSchema }),
  asyncHandler(async (req, res) => {
    const body = req.validatedBody;
    const update = {};
    if (body.name !== undefined) update.name = body.name;
    if (body.amountMinor !== undefined) update.amountMinor = body.amountMinor;
    if (body.isVariable !== undefined) update.isVariable = body.isVariable;
    if (body.frequency !== undefined) update.frequency = body.frequency;
    if (body.intervalDays !== undefined) update.intervalDays = body.intervalDays;
    if (body.nextDueDate !== undefined) update.nextDueDate = new Date(body.nextDueDate);
    if (body.active !== undefined) update.active = body.active;

    const bill = await RecurringBill.findOneAndUpdate(
      { _id: req.validatedParams.billId, houseId: req.house._id },
      { $set: update },
      { returnDocument: 'after' }
    );
    if (!bill) return res.status(404).json({ message: 'Recurring bill not found' });
    return res.json(bill);
  })
);

// POST /api/houses/:houseId/bills/:billId/instances/:instanceId/pay
router.post(
  '/:billId/instances/:instanceId/pay',
  authMiddleware,
  requireHouseMember('houseId'),
  requirePermission('bill:manage'),
  validate({ params: instanceParamsSchema, body: payInstanceSchema }),
  asyncHandler(async (req, res) => {
    const { billId, instanceId } = req.validatedParams;
    const { amountMinor: bodyMinor, amount: bodyMajor, createExpense } = req.validatedBody;
    const house = req.house;

    const existingBill = await RecurringBill.findOne({ _id: billId, houseId: house._id });
    if (!existingBill) return res.status(404).json({ message: 'Recurring bill not found' });

    const inst = existingBill.instances.id(instanceId);
    if (!inst) return res.status(404).json({ message: 'Bill instance not found' });
    if (inst.status === 'paid') return res.status(400).json({ message: 'Bill instance is already paid' });

    const resolvedMinor = bodyMinor !== undefined
      ? bodyMinor
      : (bodyMajor !== undefined ? toMinor(bodyMajor, existingBill.currency) : (inst.amountMinor ?? existingBill.amountMinor));

    if (!resolvedMinor || resolvedMinor <= 0) {
      return res.status(400).json({ message: 'Payment amount is required for variable bills' });
    }

    // Atomically flip instance status from upcoming -> paid to prevent double payment
    const updatedBill = await RecurringBill.findOneAndUpdate(
      {
        _id: billId,
        houseId: house._id,
        instances: { $elemMatch: { _id: instanceId, status: 'upcoming' } },
      },
      {
        $set: {
          'instances.$.status': 'paid',
          'instances.$.paidAt': new Date(),
          'instances.$.paidBy': req.user._id,
          'instances.$.amountMinor': resolvedMinor,
        },
      },
      { returnDocument: 'after' }
    );

    if (!updatedBill) {
      return res.status(409).json({ message: 'Bill instance was already marked paid' });
    }

    let createdExpense = null;
    if (createExpense) {
      const baseCurrency = house.baseCurrency || 'INR';
      let fxRate = 1;
      if (existingBill.currency !== baseCurrency) {
        const fx = await getRates();
        fxRate = getRateBetween(fx.rates, existingBill.currency, baseCurrency) || 1;
      }
      const baseAmountMinor = convertMinor(resolvedMinor, existingBill.currency, baseCurrency, fxRate);

      const memberIds = [house.adminId, ...(house.members || [])].map(String);
      const targetIds = existingBill.participants?.length > 0
        ? existingBill.participants.map(String)
        : Array.from(new Set(memberIds));

      const users = await User.find({ _id: { $in: targetIds } }).select('_id awayPeriods').lean();
      const nonAway = filterNonAwayUsers(users);
      const splitUsers = nonAway.length > 0 ? nonAway : users;
      const splits = computeExpenseSplits(
        baseAmountMinor,
        existingBill.splitType === 'equal' ? 'equal' : 'equal',
        splitUsers.map((u) => ({ userId: String(u._id) }))
      );

      createdExpense = await Expense.create({
        title: `${existingBill.name} (Bill)`,
        amount: fromMinor(baseAmountMinor, baseCurrency),
        amountMinor: resolvedMinor,
        currency: existingBill.currency,
        fxRate,
        baseAmountMinor,
        splitType: 'equal',
        splits,
        paidBy: req.user._id,
        createdBy: req.user._id,
        houseId: house._id,
        category: existingBill.category || 'utilities',
        date: new Date(),
      });

      await House.findByIdAndUpdate(house._id, { $addToSet: { expenses: createdExpense._id } });
      await RecurringBill.updateOne(
        { _id: billId, 'instances._id': instanceId },
        { $set: { 'instances.$.expenseId': createdExpense._id } }
      );
    }

    await activityService.log(
      house._id,
      req.user._id,
      'bill_paid',
      { entityType: 'bill', entityId: billId, label: existingBill.name },
      `Marked recurring bill "${existingBill.name}" as paid`
    );

    const finalBill = await RecurringBill.findById(billId).lean();
    return res.json({ bill: finalBill, expense: createdExpense });
  })
);

// DELETE /api/houses/:houseId/bills/:billId
router.delete(
  '/:billId',
  authMiddleware,
  requireHouseMember('houseId'),
  requirePermission('bill:manage'),
  validate({ params: billParamsSchema }),
  asyncHandler(async (req, res) => {
    const deleted = await RecurringBill.findOneAndDelete({
      _id: req.validatedParams.billId,
      houseId: req.house._id,
    });
    if (!deleted) return res.status(404).json({ message: 'Recurring bill not found' });
    return res.json({ deleted: true, id: String(deleted._id) });
  })
);

export default router;
