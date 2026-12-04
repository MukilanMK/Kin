import express from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import authMiddleware from '../middleware/authMiddleware.js';
import { requireHouseMember, requirePermission } from '../middleware/houseAccess.js';
import { validate, objectIdSchema } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { computeNetBalances, simplifyDebts } from '../utils/settlementMath.js';
import { formatMoney } from '../utils/money.js';
import { notify } from '../services/notificationService.js';
import activityService from '../services/activityService.js';
import Expense from '../models/Expense.js';
import Settlement from '../models/Settlement.js';
import House from '../models/House.js';
import User from '../models/User.js';

const router = express.Router({ mergeParams: true });

const createSettlementSchema = z.object({
  payerId: objectIdSchema.optional(),
  receiverId: objectIdSchema,
  amountMinor: z.number().int().positive(),
  date: z.string().refine((v) => !Number.isNaN(new Date(v).getTime()), 'Invalid date').optional(),
  note: z.string().trim().max(240).optional().default(''),
});

const settlementParamsSchema = z.object({
  houseId: objectIdSchema,
  settlementId: objectIdSchema,
});

/**
 * Run a MongoDB transaction if supported (replica set), otherwise execute directly.
 * Ensures atomic settlement writes in production replica sets while staying compatible
 * with standalone MongoDB / local single-node dev instances.
 */
async function runWithOptionalTransaction(fn) {
  const topoType = mongoose.connection?.client?.topology?.description?.type;
  const supportsTx = topoType === 'ReplicaSetWithPrimary' || topoType === 'Sharded';
  if (!supportsTx) {
    return fn(null);
  }

  let session = null;
  try {
    session = await mongoose.startSession();
    let result;
    await session.withTransaction(async () => {
      result = await fn(session);
    });
    return result;
  } catch (err) {
    if (
      err?.code === 20
      || err?.codeName === 'IllegalOperation'
      || /Transaction numbers are only allowed|replica set/i.test(err?.message || '')
    ) {
      return fn(null);
    }
    throw err;
  } finally {
    if (session) {
      await session.endSession().catch(() => {});
    }
  }
}

// GET /api/houses/:houseId/settlements/balances
router.get(
  '/balances',
  authMiddleware,
  requireHouseMember('houseId'),
  asyncHandler(async (req, res) => {
    const house = await House.findById(req.house._id)
      .populate('members', 'name username')
      .lean();

    const memberIds = (house.members || []).map((m) => String(m._id));
    const [expenses, settlements] = await Promise.all([
      Expense.find({ houseId: house._id, deletedAt: null }).lean(),
      Settlement.find({ houseId: house._id })
        .sort({ date: -1, createdAt: -1 })
        .limit(50)
        .populate('payerId', 'name username')
        .populate('receiverId', 'name username')
        .lean(),
    ]);

    const { netBalances, pendingPayments } = computeNetBalances({
      memberIds,
      expenses,
      settlements,
      baseCurrency: house.baseCurrency || 'INR',
    });

    const simplifiedDebts = simplifyDebts(netBalances);

    res.json({
      baseCurrency: house.baseCurrency || 'INR',
      requireSettlementConfirmation: Boolean(house.requireSettlementConfirmation),
      members: house.members || [],
      netBalances,
      simplifiedDebts,
      pendingPayments: pendingPayments || [],
      settlements,
    });
  })
);

// POST /api/houses/:houseId/settlements
router.post(
  '/',
  authMiddleware,
  requireHouseMember('houseId'),
  requirePermission('settlement:create'),
  validate({ body: createSettlementSchema }),
  asyncHandler(async (req, res) => {
    const house = req.house;
    const { receiverId, amountMinor, date, note } = req.validatedBody;
    const payerId = req.validatedBody.payerId || String(req.user._id);

    const memberSet = new Set([
      String(house.adminId),
      ...(house.members || []).map((m) => String(m)),
    ]);

    if (!memberSet.has(String(payerId)) || !memberSet.has(String(receiverId))) {
      return res.status(400).json({ message: 'Both payer and receiver must be members of this house' });
    }
    if (String(payerId) === String(receiverId)) {
      return res.status(400).json({ message: 'Payer and receiver must be different members' });
    }

    const baseCurrency = house.baseCurrency || 'INR';
    const needsConfirm = Boolean(house.requireSettlementConfirmation);

    const settlement = await runWithOptionalTransaction(async (session) => {
      const payload = [{
        houseId: house._id,
        payerId,
        receiverId,
        amountMinor,
        currency: baseCurrency,
        date: date ? new Date(date) : new Date(),
        note,
        status: needsConfirm ? 'pending' : 'confirmed',
        confirmedAt: needsConfirm ? null : new Date(),
        createdBy: req.user._id,
      }];
      const created = session
        ? await Settlement.create(payload, { session })
        : await Settlement.create(payload);
      return created[0];
    });

    const populated = await Settlement.findById(settlement._id)
      .populate('payerId', 'name username')
      .populate('receiverId', 'name username')
      .lean();

    const actor = await User.findById(req.user._id).select('name').lean();
    const otherPartyId = String(req.user._id) === String(payerId) ? receiverId : payerId;

    await notify([otherPartyId], {
      houseId: house._id,
      actorId: req.user._id,
      type: 'settlement_recorded',
      title: `${actor?.name || 'Someone'} recorded a settlement`,
      body: `${formatMoney(amountMinor, baseCurrency)}${needsConfirm ? ' (awaiting confirmation)' : ''}`,
      link: { route: '/ledger', entityType: 'settlement', entityId: settlement._id },
    });

    await activityService.log(
      house._id,
      req.user._id,
      'settlement_recorded',
      { entityType: 'settlement', entityId: settlement._id, label: formatMoney(amountMinor, baseCurrency) },
      `${actor?.name || 'Someone'} recorded a settlement of ${formatMoney(amountMinor, baseCurrency)}`
    );

    return res.status(201).json(populated);
  })
);

// PATCH /api/houses/:houseId/settlements/:settlementId/confirm — receiver or admin confirms
router.patch(
  '/:settlementId/confirm',
  authMiddleware,
  requireHouseMember('houseId'),
  validate({ params: settlementParamsSchema }),
  asyncHandler(async (req, res) => {
    const settlement = await Settlement.findOne({
      _id: req.validatedParams.settlementId,
      houseId: req.house._id,
    });
    if (!settlement) {
      return res.status(404).json({ message: 'Settlement not found' });
    }

    const isReceiver = String(settlement.receiverId) === String(req.user._id);
    if (!isReceiver && req.houseRole !== 'admin') {
      return res.status(403).json({ message: 'Only the receiver or an admin can confirm this settlement' });
    }

    const updated = await Settlement.findOneAndUpdate(
      { _id: settlement._id, houseId: req.house._id, status: 'pending' },
      { $set: { status: 'confirmed', confirmedAt: new Date(), confirmedBy: req.user._id } },
      { returnDocument: 'after' }
    )
      .populate('payerId', 'name username')
      .populate('receiverId', 'name username')
      .lean();

    if (!updated) {
      return res.status(400).json({ message: 'Settlement is already confirmed' });
    }

    return res.json(updated);
  })
);

export default router;
