/**
 * GET  /api/houses/:houseId/categories          — list all categories
 * POST /api/houses/:houseId/categories          — member adds a category
 * DELETE /api/houses/:houseId/categories/:name  — admin removes a category
 *   (kept text label on old expenses; only removes from the dropdown)
 */
import express from 'express';
import { z } from 'zod';
import authMiddleware from '../middleware/authMiddleware.js';
import { requireHouseMember, requirePermission } from '../middleware/houseAccess.js';
import { validate, objectIdSchema } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import House from '../models/House.js';

const router = express.Router({ mergeParams: true });

const DEFAULT_CATEGORIES = [
  'rent', 'groceries', 'utilities', 'maintenance', 'internet', 'other',
];

const MAX_CUSTOM_CATEGORIES = 50;

const addCategorySchema = z.object({
  name: z.string().trim().min(1, 'Category name required').max(30, 'Max 30 characters'),
});

// ── Helpers ───────────────────────────────────────────────────────────────────

function normalise(name) {
  return String(name).trim().toLowerCase();
}

/**
 * Idempotently adds `name` (normalised) to `house.expenseCategories`.
 * Returns { added: bool, categories: string[] }.
 */
export async function ensureCategoryExists(house, name) {
  const norm = normalise(name);
  if (!norm) return { added: false, categories: house.expenseCategories };

  const existing = (house.expenseCategories || []).map(normalise);
  if (existing.includes(norm)) {
    return { added: false, categories: house.expenseCategories };
  }

  if (house.expenseCategories.length >= MAX_CUSTOM_CATEGORIES) {
    throw Object.assign(
      new Error(`Category limit reached (${MAX_CUSTOM_CATEGORIES})`),
      { status: 400 }
    );
  }

  await House.findByIdAndUpdate(house._id, { $addToSet: { expenseCategories: norm } });
  return { added: true, categories: [...house.expenseCategories, norm] };
}

// ── Routes ────────────────────────────────────────────────────────────────────

// GET /api/houses/:houseId/categories
router.get(
  '/',
  authMiddleware,
  requireHouseMember('houseId'),
  asyncHandler(async (req, res) => {
    const house = await House.findById(req.house._id).select('expenseCategories').lean();
    const cats = house.expenseCategories?.length
      ? house.expenseCategories
      : DEFAULT_CATEGORIES;
    res.json({ categories: cats });
  })
);

// POST /api/houses/:houseId/categories
router.post(
  '/',
  authMiddleware,
  requireHouseMember('houseId'),
  requirePermission('expense:create'), // members can add; guests cannot
  validate({ body: addCategorySchema }),
  asyncHandler(async (req, res) => {
    const house = await House.findById(req.house._id).select('expenseCategories').lean();
    const norm = normalise(req.validatedBody.name);

    const existing = (house.expenseCategories || []).map(normalise);
    if (existing.includes(norm)) {
      // Case-insensitive duplicate — return existing list, no error
      return res.json({ categories: house.expenseCategories, added: false, name: norm });
    }

    if (house.expenseCategories.length >= MAX_CUSTOM_CATEGORIES) {
      return res.status(400).json({ message: `Category limit reached (${MAX_CUSTOM_CATEGORIES})` });
    }

    const updated = await House.findByIdAndUpdate(
      req.house._id,
      { $addToSet: { expenseCategories: norm } },
      { new: true }
    ).select('expenseCategories').lean();

    return res.status(201).json({ categories: updated.expenseCategories, added: true, name: norm });
  })
);

// DELETE /api/houses/:houseId/categories/:name — admin only
router.delete(
  '/:name',
  authMiddleware,
  requireHouseMember('houseId'),
  requirePermission('house:manage'),
  asyncHandler(async (req, res) => {
    const norm = normalise(req.params.name);

    if (DEFAULT_CATEGORIES.includes(norm)) {
      return res.status(400).json({ message: 'Cannot delete a default category' });
    }

    const updated = await House.findByIdAndUpdate(
      req.house._id,
      { $pull: { expenseCategories: norm } },
      { new: true }
    ).select('expenseCategories').lean();

    // Note: existing expenses keep their category text; we only remove from the dropdown.
    return res.json({ categories: updated.expenseCategories });
  })
);

export default router;
