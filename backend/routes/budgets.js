import express from 'express';
import { z } from 'zod';
import authMiddleware from '../middleware/authMiddleware.js';
import { requireHouseMember, requirePermission } from '../middleware/houseAccess.js';
import { validate, objectIdSchema } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { getMonthWindow } from '../services/budgetService.js';
import { toMinor } from '../utils/money.js';
import { dedupeCategories } from './categories.js';
import Budget from '../models/Budget.js';
import Expense from '../models/Expense.js';
import House from '../models/House.js';

const router = express.Router({ mergeParams: true });

const upsertBudgetSchema = z.object({
  category: z.string().trim().min(1).max(60),
  limitMinor: z.number().int().positive(),
});

const categoriesSchema = z.object({
  categories: z.array(z.string().trim().min(1).max(60)).min(1).max(30),
});

const budgetParamsSchema = z.object({
  houseId: objectIdSchema,
  budgetId: objectIdSchema,
});

// GET /api/houses/:houseId/budgets?month=YYYY-MM
router.get(
  '/',
  authMiddleware,
  requireHouseMember('houseId'),
  asyncHandler(async (req, res) => {
    const house = req.house;
    const baseCurrency = house.baseCurrency || 'INR';
    const monthDate = typeof req.query.month === 'string' && /^\d{4}-\d{2}$/.test(req.query.month)
      ? new Date(`${req.query.month}-01T00:00:00Z`)
      : new Date();
    const { start, end, monthKey } = getMonthWindow(monthDate);

    const [budgets, monthExpenses] = await Promise.all([
      Budget.find({ houseId: house._id }).sort({ category: 1 }).lean(),
      Expense.find({ houseId: house._id, deletedAt: null, date: { $gte: start, $lt: end } })
        .select('category baseAmountMinor amount')
        .lean(),
    ]);

    let overallSpentMinor = 0;
    const catTotals = new Map();
    for (const exp of monthExpenses) {
      const val = Number.isFinite(exp.baseAmountMinor) && exp.baseAmountMinor !== null
        ? exp.baseAmountMinor
        : toMinor(exp.amount || 0, baseCurrency);
      overallSpentMinor += val;
      const cat = String(exp.category || 'other').toLowerCase();
      catTotals.set(cat, (catTotals.get(cat) || 0) + val);
    }

    const enriched = budgets.map((b) => {
      const spentMinor = b.category === '__overall__'
        ? overallSpentMinor
        : (catTotals.get(b.category) || 0);
      return {
        ...b,
        spentMinor,
        pct: Math.round((spentMinor / b.limitMinor) * 100),
      };
    });

    res.json({
      month: monthKey,
      baseCurrency,
      expenseCategories: dedupeCategories(house.expenseCategories || ['rent', 'groceries', 'utilities', 'maintenance', 'internet', 'other']),
      budgets: enriched,
    });
  })
);

// PUT /api/houses/:houseId/budgets
router.put(
  '/',
  authMiddleware,
  requireHouseMember('houseId'),
  requirePermission('budget:manage'),
  validate({ body: upsertBudgetSchema }),
  asyncHandler(async (req, res) => {
    const category = req.validatedBody.category.toLowerCase();
    const budget = await Budget.findOneAndUpdate(
      { houseId: req.house._id, category },
      { $set: { limitMinor: req.validatedBody.limitMinor } },
      { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }
    ).lean();
    res.json(budget);
  })
);

// DELETE /api/houses/:houseId/budgets/:budgetId
router.delete(
  '/:budgetId',
  authMiddleware,
  requireHouseMember('houseId'),
  requirePermission('budget:manage'),
  validate({ params: budgetParamsSchema }),
  asyncHandler(async (req, res) => {
    const deleted = await Budget.findOneAndDelete({
      _id: req.validatedParams.budgetId,
      houseId: req.house._id,
    });
    if (!deleted) return res.status(404).json({ message: 'Budget not found' });
    return res.json({ deleted: true, id: String(deleted._id) });
  })
);

// PATCH /api/houses/:houseId/budgets/categories
router.patch(
  '/categories',
  authMiddleware,
  requireHouseMember('houseId'),
  requirePermission('budget:manage'),
  validate({ body: categoriesSchema }),
  asyncHandler(async (req, res) => {
    const normalized = dedupeCategories(req.validatedBody.categories);
    const updated = await House.findByIdAndUpdate(
      req.house._id,
      { $set: { expenseCategories: normalized } },
      { returnDocument: 'after' }
    ).select('expenseCategories').lean();

    res.json({ expenseCategories: updated.expenseCategories });
  })
);

export default router;
