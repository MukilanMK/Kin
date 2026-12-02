import express from 'express';
import { z } from 'zod';
import authMiddleware from '../middleware/authMiddleware.js';
import { requireHouseMember, requirePermission } from '../middleware/houseAccess.js';
import { validate, objectIdSchema } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { parsePagination, buildPaginatedResult } from '../utils/pagination.js';
import { can } from '../utils/permissions.js';
import { CURRENCY_CODES } from '../config/currencies.js';
import { convertMinor, fromMinor, getRateBetween, toMinor } from '../utils/money.js';
import { computeExpenseSplits } from '../utils/settlementMath.js';
import { filterNonAwayUsers } from '../utils/away.js';
import { getRates } from '../services/exchangeRateService.js';
import { checkBudgetThresholds } from '../services/budgetService.js';
import { notify } from '../services/notificationService.js';
import activityService from '../services/activityService.js';
import Expense from '../models/Expense.js';
import House from '../models/House.js';
import Upload from '../models/Upload.js';
import User from '../models/User.js';

const router = express.Router({ mergeParams: true });

const participantInputSchema = z.object({
  userId: objectIdSchema,
  shareValue: z.number().nonnegative().optional(),
  percentage: z.number().nonnegative().optional(),
  shares: z.number().positive().optional(),
  amountMinor: z.number().int().nonnegative().optional(),
});

const createExpenseSchema = z.object({
  title: z.string().trim().min(1).max(160),
  amountMinor: z.number().int().positive().optional(),
  amount: z.number().positive().optional(),
  currency: z
    .string()
    .trim()
    .transform((v) => v.toUpperCase())
    .refine((v) => CURRENCY_CODES.includes(v), 'Unsupported currency')
    .optional(),
  fxRate: z.number().positive().optional(),
  paidBy: objectIdSchema.optional(),
  splitType: z.enum(['equal', 'percentage', 'custom', 'shares']).optional().default('equal'),
  participants: z.array(participantInputSchema).optional(),
  category: z.string().trim().min(1).max(60).optional().default('other'),
  date: z.string().refine((v) => !Number.isNaN(new Date(v).getTime()), 'Invalid date').optional(),
  receipts: z.array(objectIdSchema).max(10).optional().default([]),
}).refine((d) => d.amountMinor !== undefined || d.amount !== undefined, {
  message: 'Expense amount is required',
});

const updateExpenseSchema = z.object({
  title: z.string().trim().min(1).max(160).optional(),
  amountMinor: z.number().int().positive().optional(),
  amount: z.number().positive().optional(),
  currency: z
    .string()
    .trim()
    .transform((v) => v.toUpperCase())
    .refine((v) => CURRENCY_CODES.includes(v), 'Unsupported currency')
    .optional(),
  fxRate: z.number().positive().optional(),
  paidBy: objectIdSchema.optional(),
  splitType: z.enum(['equal', 'percentage', 'custom', 'shares']).optional(),
  participants: z.array(participantInputSchema).optional(),
  category: z.string().trim().min(1).max(60).optional(),
  date: z.string().refine((v) => !Number.isNaN(new Date(v).getTime()), 'Invalid date').optional(),
  receipts: z.array(objectIdSchema).max(10).optional(),
});

const expenseParamsSchema = z.object({
  houseId: objectIdSchema,
  expenseId: objectIdSchema,
});

function getHouseMemberIdSet(house) {
  return new Set([
    String(house.adminId),
    ...(house.members || []).map((m) => String(m._id || m)),
  ]);
}

async function resolveFxRate(fromCurrency, baseCurrency, overrideRate) {
  if (fromCurrency === baseCurrency) return 1;
  if (overrideRate && Number.isFinite(overrideRate) && overrideRate > 0) {
    return overrideRate;
  }
  const fxDoc = await getRates();
  const rate = getRateBetween(fxDoc.rates, fromCurrency, baseCurrency);
  if (!rate) {
    throw Object.assign(new Error(`FX rate unavailable for ${fromCurrency} -> ${baseCurrency}`), { status: 400 });
  }
  return rate;
}

// GET /api/houses/:houseId/expenses
router.get(
  '/',
  authMiddleware,
  requireHouseMember('houseId'),
  asyncHandler(async (req, res) => {
    const { limit, cursorFilter } = parsePagination(req.query, { defaultLimit: 25, maxLimit: 100 });
    const baseFilter = { houseId: req.house._id, deletedAt: null };

    if (typeof req.query.category === 'string' && req.query.category.trim()) {
      baseFilter.category = req.query.category.trim().toLowerCase();
    }
    if (typeof req.query.month === 'string' && /^\d{4}-\d{2}$/.test(req.query.month)) {
      const [y, m] = req.query.month.split('-').map(Number);
      baseFilter.date = {
        $gte: new Date(Date.UTC(y, m - 1, 1)),
        $lt: new Date(Date.UTC(y, m, 1)),
      };
    }

    const filter = cursorFilter ? { $and: [baseFilter, cursorFilter] } : baseFilter;
    const docs = await Expense.find(filter)
      .sort({ date: -1, createdAt: -1, _id: -1 })
      .limit(limit + 1)
      .populate('paidBy', 'name username')
      .populate('createdBy', 'name username')
      .populate('splits.userId', 'name username')
      .populate('receipts', '_id originalName mimeType sizeBytes')
      .lean();

    res.json(buildPaginatedResult(docs, limit));
  })
);

// POST /api/houses/:houseId/expenses
router.post(
  '/',
  authMiddleware,
  requireHouseMember('houseId'),
  requirePermission('expense:create'),
  validate({ body: createExpenseSchema }),
  asyncHandler(async (req, res) => {
    const body = req.validatedBody;
    const house = req.house;
    const baseCurrency = house.baseCurrency || 'INR';
    const currency = body.currency || baseCurrency;
    const memberSet = getHouseMemberIdSet(house);

    const paidBy = body.paidBy || String(req.user._id);
    if (!memberSet.has(String(paidBy))) {
      return res.status(400).json({ message: 'Payer must be a member of this house' });
    }

    const amountMinor = body.amountMinor !== undefined
      ? body.amountMinor
      : toMinor(body.amount, currency);
    if (amountMinor <= 0) {
      return res.status(400).json({ message: 'Expense amount must be positive' });
    }

    const fxRate = await resolveFxRate(currency, baseCurrency, body.fxRate);
    const baseAmountMinor = convertMinor(amountMinor, currency, baseCurrency, fxRate);
    const expDate = body.date ? new Date(body.date) : new Date();

    // Default participants: all non-away members of the house
    let participants = body.participants;
    if (!participants || participants.length === 0) {
      const members = await User.find({ _id: { $in: Array.from(memberSet) } })
        .select('_id awayPeriods')
        .lean();
      const eligible = filterNonAwayUsers(members, expDate);
      const chosen = eligible.length > 0 ? eligible : members;
      participants = chosen.map((u) => ({ userId: String(u._id) }));
    } else {
      for (const p of participants) {
        if (!memberSet.has(String(p.userId))) {
          return res.status(400).json({ message: 'All split participants must belong to this house' });
        }
      }
    }

    let splits;
    try {
      splits = computeExpenseSplits(baseAmountMinor, body.splitType, participants);
    } catch (err) {
      return res.status(400).json({ message: err.message });
    }

    // Verify receipt uploads belong to this house
    let verifiedReceipts = [];
    if (body.receipts.length > 0) {
      const uploads = await Upload.find({
        _id: { $in: body.receipts },
        houseId: house._id,
      }).select('_id').lean();
      if (uploads.length !== body.receipts.length) {
        return res.status(400).json({ message: 'One or more receipt attachments do not belong to this house' });
      }
      verifiedReceipts = uploads.map((u) => u._id);
    }

    const expense = await Expense.create({
      title: body.title,
      amount: fromMinor(baseAmountMinor, baseCurrency),
      amountMinor,
      currency,
      fxRate,
      baseAmountMinor,
      splitType: body.splitType,
      splits,
      paidBy,
      createdBy: req.user._id,
      houseId: house._id,
      category: body.category.toLowerCase(),
      date: expDate,
      receipts: verifiedReceipts,
    });

    await House.findByIdAndUpdate(house._id, { $addToSet: { expenses: expense._id } });

    const populated = await Expense.findById(expense._id)
      .populate('paidBy', 'name username')
      .populate('createdBy', 'name username')
      .populate('splits.userId', 'name username')
      .populate('receipts', '_id originalName mimeType sizeBytes')
      .lean();

    const actor = await User.findById(req.user._id).select('name').lean();
    const participantIds = splits.map((s) => s.userId);
    await notify(participantIds, {
      houseId: house._id,
      actorId: req.user._id,
      type: 'expense_added',
      title: `${actor?.name || 'Someone'} added "${body.title}"`,
      body: `Amount: ${fromMinor(amountMinor, currency)} ${currency}`,
      link: { route: '/ledger', entityType: 'expense', entityId: expense._id },
    });

    await activityService.log(
      house._id,
      req.user._id,
      'expense_added',
      { entityType: 'expense', entityId: expense._id, label: body.title },
      `${actor?.name || 'Someone'} added expense "${body.title}"`
    );

    await checkBudgetThresholds(house, expense.category, expDate);

    return res.status(201).json(populated);
  })
);

// PATCH /api/houses/:houseId/expenses/:expenseId — creator or admin only
router.patch(
  '/:expenseId',
  authMiddleware,
  requireHouseMember('houseId'),
  validate({ params: expenseParamsSchema, body: updateExpenseSchema }),
  asyncHandler(async (req, res) => {
    const house = req.house;
    const expense = await Expense.findOne({
      _id: req.validatedParams.expenseId,
      houseId: house._id,
      deletedAt: null,
    });
    if (!expense) {
      return res.status(404).json({ message: 'Expense not found' });
    }

    const ownerId = expense.createdBy || expense.paidBy;
    if (!can({ _id: req.user._id, role: req.houseRole }, 'expense:edit', { resourceOwnerId: ownerId })) {
      return res.status(403).json({ message: 'Forbidden: only the creator or an admin can edit this expense' });
    }

    const body = req.validatedBody;
    const baseCurrency = house.baseCurrency || 'INR';
    const memberSet = getHouseMemberIdSet(house);

    if (body.paidBy && !memberSet.has(String(body.paidBy))) {
      return res.status(400).json({ message: 'Payer must be a member of this house' });
    }

    const prevSnapshot = {
      title: expense.title,
      amountMinor: expense.amountMinor,
      currency: expense.currency,
      baseAmountMinor: expense.baseAmountMinor,
      splitType: expense.splitType,
      category: expense.category,
    };

    const nextCurrency = body.currency || expense.currency || baseCurrency;
    const nextAmountMinor = body.amountMinor !== undefined
      ? body.amountMinor
      : (body.amount !== undefined
        ? toMinor(body.amount, nextCurrency)
        : (expense.amountMinor ?? toMinor(expense.amount, nextCurrency)));

    const fxRate = await resolveFxRate(
      nextCurrency,
      baseCurrency,
      body.fxRate !== undefined ? body.fxRate : (nextCurrency === expense.currency ? expense.fxRate : undefined)
    );
    const nextBaseMinor = convertMinor(nextAmountMinor, nextCurrency, baseCurrency, fxRate);
    const nextSplitType = body.splitType || expense.splitType || 'equal';

    let nextParticipants = body.participants;
    if (!nextParticipants || nextParticipants.length === 0) {
      nextParticipants = (expense.splits || []).map((s) => ({
        userId: String(s.userId),
        shareValue: s.shareValue,
        amountMinor: s.amountMinor,
      }));
      if (nextParticipants.length === 0) {
        nextParticipants = Array.from(memberSet).map((id) => ({ userId: id }));
      }
    } else {
      for (const p of nextParticipants) {
        if (!memberSet.has(String(p.userId))) {
          return res.status(400).json({ message: 'All split participants must belong to this house' });
        }
      }
    }

    let nextSplits;
    try {
      // If amount changed on custom splits without new split amounts, fall back to equal if caller didn't send participants
      const effectiveSplitType = nextSplitType === 'custom' && !body.participants && nextBaseMinor !== expense.baseAmountMinor
        ? 'equal'
        : nextSplitType;
      nextSplits = computeExpenseSplits(nextBaseMinor, effectiveSplitType, nextParticipants);
    } catch (err) {
      return res.status(400).json({ message: err.message });
    }

    if (body.receipts) {
      const uploads = await Upload.find({ _id: { $in: body.receipts }, houseId: house._id }).select('_id').lean();
      if (uploads.length !== body.receipts.length) {
        return res.status(400).json({ message: 'Invalid receipt attachment' });
      }
      expense.receipts = uploads.map((u) => u._id);
    }

    if (body.title !== undefined) expense.title = body.title;
    if (body.paidBy !== undefined) expense.paidBy = body.paidBy;
    if (body.category !== undefined) expense.category = body.category.toLowerCase();
    if (body.date !== undefined) expense.date = new Date(body.date);

    expense.currency = nextCurrency;
    expense.fxRate = fxRate;
    expense.amountMinor = nextAmountMinor;
    expense.baseAmountMinor = nextBaseMinor;
    expense.amount = fromMinor(nextBaseMinor, baseCurrency);
    expense.splitType = nextSplitType;
    expense.splits = nextSplits;
    expense.editHistory.push({
      editedBy: req.user._id,
      editedAt: new Date(),
      changes: prevSnapshot,
    });

    await expense.save();

    const populated = await Expense.findById(expense._id)
      .populate('paidBy', 'name username')
      .populate('createdBy', 'name username')
      .populate('splits.userId', 'name username')
      .populate('receipts', '_id originalName mimeType sizeBytes')
      .lean();

    await activityService.log(
      house._id,
      req.user._id,
      'expense_updated',
      { entityType: 'expense', entityId: expense._id, label: expense.title },
      `Updated expense "${expense.title}"`
    );

    return res.json(populated);
  })
);

// DELETE /api/houses/:houseId/expenses/:expenseId — soft delete (creator or admin)
router.delete(
  '/:expenseId',
  authMiddleware,
  requireHouseMember('houseId'),
  validate({ params: expenseParamsSchema }),
  asyncHandler(async (req, res) => {
    const house = req.house;
    const expense = await Expense.findOne({
      _id: req.validatedParams.expenseId,
      houseId: house._id,
      deletedAt: null,
    });
    if (!expense) {
      return res.status(404).json({ message: 'Expense not found' });
    }

    const ownerId = expense.createdBy || expense.paidBy;
    if (!can({ _id: req.user._id, role: req.houseRole }, 'expense:edit', { resourceOwnerId: ownerId })) {
      return res.status(403).json({ message: 'Forbidden: only the creator or an admin can delete this expense' });
    }

    expense.deletedAt = new Date();
    expense.deletedBy = req.user._id;
    await expense.save();

    await House.findByIdAndUpdate(house._id, { $pull: { expenses: expense._id } });

    await activityService.log(
      house._id,
      req.user._id,
      'expense_deleted',
      { entityType: 'expense', entityId: expense._id, label: expense.title },
      `Deleted expense "${expense.title}"`
    );

    return res.json({ deleted: true, id: String(expense._id) });
  })
);

export default router;
