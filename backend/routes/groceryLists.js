/**
 * Grocery Lists routes
 *
 * GET    /api/houses/:houseId/grocery-lists                        list all lists
 * POST   /api/houses/:houseId/grocery-lists                        create a list
 * PATCH  /api/houses/:houseId/grocery-lists/:listId               rename a list
 * DELETE /api/houses/:houseId/grocery-lists/:listId               delete a list (not default)
 *
 * GET    /api/houses/:houseId/grocery-lists/:listId/items          get items
 * POST   /api/houses/:houseId/grocery-lists/:listId/items          add item(s)
 * PATCH  /api/houses/:houseId/grocery-lists/:listId/items/:itemId  edit / check item
 * DELETE /api/houses/:houseId/grocery-lists/:listId/items/:itemId  delete item
 *
 * POST   /api/houses/:houseId/grocery-lists/:listId/items/clear-checked  clear checked
 * POST   /api/houses/:houseId/grocery-lists/:listId/bulk-move-to-pantry  move checked → InventoryItem
 */
import express from 'express';
import { z } from 'zod';
import authMiddleware from '../middleware/authMiddleware.js';
import { requireHouseMember, requirePermission } from '../middleware/houseAccess.js';
import { validate, objectIdSchema } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { can } from '../utils/permissions.js';
import activityService from '../services/activityService.js';
import GroceryList from '../models/GroceryList.js';
import InventoryItem from '../models/InventoryItem.js';
import House from '../models/House.js';

const router = express.Router({ mergeParams: true });

// ── Schemas ───────────────────────────────────────────────────────────────────

const listParamsSchema = z.object({
  houseId: objectIdSchema,
  listId:  objectIdSchema,
});

const itemParamsSchema = z.object({
  houseId: objectIdSchema,
  listId:  objectIdSchema,
  itemId:  objectIdSchema,
});

const createListSchema = z.object({
  name: z.string().trim().min(1).max(80).optional().default('Groceries'),
});

const renameListSchema = z.object({
  name: z.string().trim().min(1).max(80),
});

const addItemSchema = z.object({
  name:     z.string().trim().min(1).max(120),
  quantity: z.string().trim().max(40).optional().default('1'),
  note:     z.string().trim().max(200).optional().default(''),
  category: z.string().trim().max(60).optional().default(''),
});

const addItemsSchema = z.union([
  addItemSchema,
  z.array(addItemSchema).min(1).max(100),
]);

const editItemSchema = z.object({
  name:     z.string().trim().min(1).max(120).optional(),
  quantity: z.string().trim().max(40).optional(),
  note:     z.string().trim().max(200).optional(),
  category: z.string().trim().max(60).optional(),
  checked:  z.boolean().optional(),
  order:    z.number().int().optional(),
});

const bulkMoveSchema = z.object({
  expiryDate: z.string().optional(),
});

// ── Helper ────────────────────────────────────────────────────────────────────

async function getListOrFail(res, houseId, listId) {
  const list = await GroceryList.findOne({ _id: listId, houseId });
  if (!list) {
    res.status(404).json({ message: 'Grocery list not found' });
    return null;
  }
  return list;
}

/** Ensure a default "Groceries" list exists; return it. */
export async function ensureDefaultList(houseId, userId) {
  let list = await GroceryList.findOne({ houseId, isDefault: true });
  if (!list) {
    list = await GroceryList.create({
      houseId,
      name: 'Groceries',
      isDefault: true,
      createdBy: userId,
      items: [],
    });
  }
  return list;
}

// ── List CRUD ─────────────────────────────────────────────────────────────────

// GET /api/houses/:houseId/grocery-lists
router.get(
  '/',
  authMiddleware,
  requireHouseMember('houseId'),
  asyncHandler(async (req, res) => {
    // Ensure a default list always exists
    await ensureDefaultList(req.house._id, req.user._id);
    const lists = await GroceryList.find({ houseId: req.house._id })
      .sort({ isDefault: -1, createdAt: 1 })
      .lean();
    res.json({ lists });
  })
);

// POST /api/houses/:houseId/grocery-lists
router.post(
  '/',
  authMiddleware,
  requireHouseMember('houseId'),
  requirePermission('expense:create'), // members; guests blocked
  validate({ body: createListSchema }),
  asyncHandler(async (req, res) => {
    const list = await GroceryList.create({
      houseId: req.house._id,
      name: req.validatedBody.name,
      isDefault: false,
      createdBy: req.user._id,
    });

    await activityService.log(
      req.house._id,
      req.user._id,
      'grocery_list_created',
      { entityType: 'groceryList', entityId: list._id, label: list.name },
      `Created grocery list "${list.name}"`
    );

    res.status(201).json({ list });
  })
);

// PATCH /api/houses/:houseId/grocery-lists/:listId
router.patch(
  '/:listId',
  authMiddleware,
  requireHouseMember('houseId'),
  validate({ params: listParamsSchema, body: renameListSchema }),
  asyncHandler(async (req, res) => {
    const list = await getListOrFail(res, req.house._id, req.validatedParams.listId);
    if (!list) return;

    const isAdmin   = req.houseRole === 'admin';
    const isCreator = String(list.createdBy) === String(req.user._id);
    if (!isAdmin && !isCreator) {
      return res.status(403).json({ message: 'Only the list creator or an admin can rename it' });
    }

    list.name = req.validatedBody.name;
    await list.save();
    res.json({ list });
  })
);

// DELETE /api/houses/:houseId/grocery-lists/:listId
router.delete(
  '/:listId',
  authMiddleware,
  requireHouseMember('houseId'),
  validate({ params: listParamsSchema }),
  asyncHandler(async (req, res) => {
    const list = await getListOrFail(res, req.house._id, req.validatedParams.listId);
    if (!list) return;

    if (list.isDefault) {
      return res.status(400).json({ message: 'Cannot delete the default grocery list' });
    }

    const isAdmin   = req.houseRole === 'admin';
    const isCreator = String(list.createdBy) === String(req.user._id);
    if (!isAdmin && !isCreator) {
      return res.status(403).json({ message: 'Only the list creator or an admin can delete it' });
    }

    await GroceryList.deleteOne({ _id: list._id });
    res.json({ deleted: true });
  })
);

// ── Item routes ───────────────────────────────────────────────────────────────

// GET /api/houses/:houseId/grocery-lists/:listId/items
router.get(
  '/:listId/items',
  authMiddleware,
  requireHouseMember('houseId'),
  validate({ params: listParamsSchema }),
  asyncHandler(async (req, res) => {
    const list = await getListOrFail(res, req.house._id, req.validatedParams.listId);
    if (!list) return;
    const populated = await GroceryList.findById(list._id)
      .populate('items.addedBy', 'name username')
      .populate('items.checkedBy', 'name username')
      .lean();
    res.json({ items: populated.items || [] });
  })
);

// POST /api/houses/:houseId/grocery-lists/:listId/items — add one or many items
router.post(
  '/:listId/items',
  authMiddleware,
  requireHouseMember('houseId'),
  requirePermission('expense:create'), // members; guests read-only
  validate({ params: listParamsSchema, body: addItemsSchema }),
  asyncHandler(async (req, res) => {
    const list = await getListOrFail(res, req.house._id, req.validatedParams.listId);
    if (!list) return;

    const inputs = Array.isArray(req.validatedBody) ? req.validatedBody : [req.validatedBody];
    const maxOrder = list.items.length > 0
      ? Math.max(...list.items.map((i) => i.order || 0))
      : 0;

    const newItems = inputs.map((input, idx) => ({
      name:     input.name,
      quantity: input.quantity || '1',
      note:     input.note || '',
      category: input.category || '',
      checked:  false,
      order:    maxOrder + idx + 1,
      addedBy:  req.user._id,
    }));

    list.items.push(...newItems);
    await list.save();

    // Log to activity feed for bulk adds (3+ items)
    if (inputs.length >= 3) {
      await activityService.log(
        req.house._id,
        req.user._id,
        'grocery_items_added',
        { entityType: 'groceryList', entityId: list._id, label: list.name },
        `Added ${inputs.length} items to "${list.name}"`
      );
    }

    const populated = await GroceryList.findById(list._id)
      .populate('items.addedBy', 'name username')
      .populate('items.checkedBy', 'name username')
      .lean();
    res.status(201).json({ items: populated.items });
  })
);

// PATCH /api/houses/:houseId/grocery-lists/:listId/items/:itemId
router.patch(
  '/:listId/items/:itemId',
  authMiddleware,
  requireHouseMember('houseId'),
  validate({ params: itemParamsSchema, body: editItemSchema }),
  asyncHandler(async (req, res) => {
    const isGuest = req.houseRole === 'guest';
    if (isGuest) return res.status(403).json({ message: 'Guests cannot edit grocery items' });

    const list = await getListOrFail(res, req.house._id, req.validatedParams.listId);
    if (!list) return;

    const item = list.items.id(req.validatedParams.itemId);
    if (!item) return res.status(404).json({ message: 'Item not found' });

    const body = req.validatedBody;
    if (body.name     !== undefined) item.name     = body.name;
    if (body.quantity !== undefined) item.quantity = body.quantity;
    if (body.note     !== undefined) item.note     = body.note;
    if (body.category !== undefined) item.category = body.category;
    if (body.order    !== undefined) item.order    = body.order;

    if (body.checked !== undefined) {
      item.checked   = body.checked;
      item.checkedBy = body.checked ? req.user._id : null;
      item.checkedAt = body.checked ? new Date() : null;
    }

    await list.save();
    res.json({ item });
  })
);

// DELETE /api/houses/:houseId/grocery-lists/:listId/items/:itemId
router.delete(
  '/:listId/items/:itemId',
  authMiddleware,
  requireHouseMember('houseId'),
  validate({ params: itemParamsSchema }),
  asyncHandler(async (req, res) => {
    const isGuest = req.houseRole === 'guest';
    if (isGuest) return res.status(403).json({ message: 'Guests cannot delete grocery items' });

    const list = await getListOrFail(res, req.house._id, req.validatedParams.listId);
    if (!list) return;

    const item = list.items.id(req.validatedParams.itemId);
    if (!item) return res.status(404).json({ message: 'Item not found' });

    list.items.pull(req.validatedParams.itemId);
    await list.save();
    res.json({ deleted: true });
  })
);

// POST /api/houses/:houseId/grocery-lists/:listId/items/clear-checked
router.post(
  '/:listId/items/clear-checked',
  authMiddleware,
  requireHouseMember('houseId'),
  validate({ params: listParamsSchema }),
  asyncHandler(async (req, res) => {
    const isGuest = req.houseRole === 'guest';
    if (isGuest) return res.status(403).json({ message: 'Guests cannot clear items' });

    const list = await getListOrFail(res, req.house._id, req.validatedParams.listId);
    if (!list) return;

    const before = list.items.length;
    list.items = list.items.filter((i) => !i.checked);
    const removed = before - list.items.length;
    await list.save();
    res.json({ removed });
  })
);

// POST /api/houses/:houseId/grocery-lists/:listId/bulk-move-to-pantry
// Moves checked items to InventoryItem (pantry) and removes them from the list.
router.post(
  '/:listId/bulk-move-to-pantry',
  authMiddleware,
  requireHouseMember('houseId'),
  validate({ params: listParamsSchema, body: bulkMoveSchema }),
  asyncHandler(async (req, res) => {
    const isGuest = req.houseRole === 'guest';
    if (isGuest) return res.status(403).json({ message: 'Guests cannot move items to pantry' });

    const list = await getListOrFail(res, req.house._id, req.validatedParams.listId);
    if (!list) return;

    const checked = list.items.filter((i) => i.checked);
    if (checked.length === 0) {
      return res.status(400).json({ message: 'No checked items to move' });
    }

    const expiryDate = req.validatedBody?.expiryDate
      ? new Date(req.validatedBody.expiryDate)
      : new Date(Date.now() + 30 * 24 * 60 * 60 * 1000); // default 30 days

    const created = [];
    for (const item of checked) {
      const qty = Number(item.quantity) || 1;
      const inv = await InventoryItem.create({
        name:      item.name,
        quantity:  qty,
        expiryDate,
        houseId:   req.house._id,
        addedBy:   req.user._id,
      });
      created.push(inv._id);
    }

    // Add to house.pantry ref array
    await House.findByIdAndUpdate(req.house._id, {
      $push: { pantry: { $each: created } },
    });

    // Remove moved items from grocery list
    list.items = list.items.filter((i) => !i.checked);
    await list.save();

    res.json({ moved: created.length, pantryItemIds: created });
  })
);

export default router;
