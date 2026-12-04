import express from 'express';
import { z } from 'zod';
import authMiddleware from '../middleware/authMiddleware.js';
import {
  requireColonyMember,
  requireColonyAdmin,
  requireColonyRepOrAdmin,
  getAllCommunityMemberIds,
} from '../middleware/communityAccess.js';
import { validate, objectIdSchema } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { CURRENCY_CODES } from '../config/currencies.js';
import { convertMinor, distributeMinor, formatMoney, getRateBetween, toMinor } from '../utils/money.js';
import { computeNetBalances, simplifyDebts } from '../utils/settlementMath.js';
import { getRates } from '../services/exchangeRateService.js';
import { notify } from '../services/notificationService.js';
import Community from '../models/Community.js';
import House from '../models/House.js';
import ColonyExpense from '../models/ColonyExpense.js';
import ColonySettlement from '../models/ColonySettlement.js';
import Poll from '../models/Poll.js';
import Upload from '../models/Upload.js';

const router = express.Router({ mergeParams: true });

const repBodySchema = z.object({
  houseId: objectIdSchema,
  userId: objectIdSchema,
  action: z.enum(['add', 'remove']).optional().default('add'),
});

const settingsSchema = z.object({
  baseCurrency: z
    .string()
    .trim()
    .transform((v) => v.toUpperCase())
    .refine((v) => CURRENCY_CODES.includes(v), 'Unsupported currency'),
});

const createColonyExpenseSchema = z.object({
  title: z.string().trim().min(1).max(160),
  amountMinor: z.number().int().positive().optional(),
  amount: z.number().positive().optional(),
  currency: z.string().trim().transform((v) => v.toUpperCase()).refine((v) => CURRENCY_CODES.includes(v)).optional(),
  fxRate: z.number().positive().optional(),
  paidByHouseId: objectIdSchema.optional(),
  splitType: z.enum(['equal', 'residents', 'custom']).optional().default('equal'),
  houseSplits: z.array(z.object({
    houseId: objectIdSchema,
    amountMinor: z.number().int().nonnegative().optional(),
  })).optional(),
  category: z.string().trim().min(1).max(60).optional().default('maintenance'),
  date: z.string().refine((v) => !Number.isNaN(new Date(v).getTime()), 'Invalid date').optional(),
}).refine((d) => d.amountMinor !== undefined || d.amount !== undefined, {
  message: 'Expense amount is required',
});

const createSettlementSchema = z.object({
  payerHouseId: objectIdSchema,
  receiverHouseId: objectIdSchema,
  amountMinor: z.number().int().positive(),
  note: z.string().trim().max(240).optional().default(''),
});

const boardSchema = z.object({
  title: z.string().trim().min(1).max(160),
  message: z.string().trim().min(1).max(3000),
  pinned: z.boolean().optional().default(false),
  attachmentUploadId: objectIdSchema.nullable().optional().default(null),
});

const createPollSchema = z.object({
  question: z.string().trim().min(1).max(240),
  options: z.array(z.string().trim().min(1).max(160)).min(2).max(8),
  allowMultiple: z.boolean().optional().default(false),
  anonymous: z.boolean().optional().default(false),
  unitMode: z.enum(['member', 'house']).optional().default('member'),
  deadline: z.string().refine((v) => !Number.isNaN(new Date(v).getTime()), 'Invalid deadline').nullable().optional(),
});

const voteSchema = z.object({
  optionIndices: z.array(z.number().int().min(0)).min(1).max(8),
});

function splitColonyExpense(totalMinor, splitType, houseInputs) {
  if (houseInputs.length === 0) throw new Error('At least one house is required');
  if (splitType === 'equal') {
    const shares = distributeMinor(totalMinor, houseInputs.length);
    return houseInputs.map((h, i) => ({
      houseId: h.houseId,
      amountMinor: shares[i],
      residentCount: h.residentCount || 1,
    }));
  }
  if (splitType === 'residents') {
    const weights = houseInputs.map((h) => Math.max(1, Number(h.residentCount) || 1));
    const shares = distributeMinor(totalMinor, weights);
    return houseInputs.map((h, i) => ({
      houseId: h.houseId,
      amountMinor: shares[i],
      residentCount: weights[i],
    }));
  }
  if (splitType === 'custom') {
    const amounts = houseInputs.map((h) => Math.round(Number(h.amountMinor ?? 0)));
    if (amounts.some((v) => !Number.isFinite(v) || v < 0)) {
      throw new Error('Custom split amounts must be non-negative');
    }
    if (amounts.reduce((a, b) => a + b, 0) !== totalMinor) {
      throw new Error('Custom house splits must equal total amount');
    }
    return houseInputs.map((h, i) => ({
      houseId: h.houseId,
      amountMinor: amounts[i],
      residentCount: h.residentCount || 1,
    }));
  }
  throw new Error('Unsupported splitType');
}

function serializeColonyPoll(poll, currentUserId, userHouseId) {
  const userStr = String(currentUserId);
  const houseStr = userHouseId ? String(userHouseId) : null;
  const now = new Date();
  const isClosed = Boolean(poll.closedAt) || (poll.deadline && new Date(poll.deadline) <= now);

  if (poll.unitMode === 'house') {
    const counts = (poll.options || []).map(() => 0);
    let myHouseIndices = [];
    for (const hv of poll.houseVotes || []) {
      for (const idx of hv.optionIndices || []) {
        if (counts[idx] !== undefined) counts[idx] += 1;
      }
      if (houseStr && String(hv.houseId) === houseStr) {
        myHouseIndices = hv.optionIndices || [];
      }
    }
    const totalVotes = (poll.houseVotes || []).length;
    return {
      ...poll,
      isClosed,
      totalVotes,
      myOptionIndices: myHouseIndices,
      options: (poll.options || []).map((o, idx) => ({
        _id: o._id,
        text: o.text,
        voteCount: counts[idx],
      })),
    };
  }

  const myOptionIndices = [];
  let totalVotes = 0;
  const options = (poll.options || []).map((o, idx) => {
    const votes = o.votes || [];
    totalVotes += votes.length;
    if (votes.some((v) => String(v._id || v) === userStr)) myOptionIndices.push(idx);
    return {
      _id: o._id,
      text: o.text,
      voteCount: votes.length,
      voters: poll.anonymous ? [] : votes,
    };
  });

  return {
    ...poll,
    isClosed,
    totalVotes,
    myOptionIndices,
    options,
  };
}

// GET /api/community/:communityId/roles
router.get(
  '/roles',
  authMiddleware,
  requireColonyMember('communityId'),
  asyncHandler(async (req, res) => {
    const houses = await House.find({ _id: { $in: req.community.houses || [] } })
      .select('houseName adminId members')
      .populate('members', 'name username')
      .lean();

    res.json({
      communityId: req.community._id,
      baseCurrency: req.community.baseCurrency || 'INR',
      myRole: req.communityRole,
      userHouseId: req.userHouse?._id || null,
      houses: houses.map((h) => ({
        ...h,
        residentCount: h.members?.length || 1,
      })),
      houseReps: req.community.houseReps || [],
    });
  })
);

// POST /api/community/:communityId/roles/reps — colony_admin assigns/removes house_rep
router.post(
  '/roles/reps',
  authMiddleware,
  requireColonyAdmin('communityId'),
  validate({ body: repBodySchema }),
  asyncHandler(async (req, res) => {
    const { houseId, userId, action } = req.validatedBody;
    const community = req.community;
    if (!community.houses.some((h) => String(h) === houseId)) {
      return res.status(400).json({ message: 'House is not in this community' });
    }
    const house = await House.findById(houseId).lean();
    if (!house || !house.members.some((m) => String(m) === userId)) {
      return res.status(400).json({ message: 'User is not a member of that house' });
    }

    community.houseReps = (community.houseReps || []).filter(
      (r) => !(String(r.houseId) === houseId && String(r.userId) === userId)
    );
    if (action === 'add') {
      community.houseReps.push({ houseId, userId });
    }
    await community.save();

    res.json({ houseReps: community.houseReps });
  })
);

// PATCH /api/community/:communityId/settings
router.patch(
  '/settings',
  authMiddleware,
  requireColonyAdmin('communityId'),
  validate({ body: settingsSchema }),
  asyncHandler(async (req, res) => {
    req.community.baseCurrency = req.validatedBody.baseCurrency;
    await req.community.save();
    res.json({ baseCurrency: req.community.baseCurrency });
  })
);

// GET /api/community/:communityId/shared-expenses
router.get(
  '/shared-expenses',
  authMiddleware,
  requireColonyMember('communityId'),
  asyncHandler(async (req, res) => {
    const community = req.community;
    const baseCurrency = community.baseCurrency || 'INR';
    const [houses, expenses, settlements] = await Promise.all([
      House.find({ _id: { $in: community.houses || [] } }).select('houseName members').lean(),
      ColonyExpense.find({ communityId: community._id, deletedAt: null })
        .sort({ date: -1, createdAt: -1 })
        .populate('paidByHouseId', 'houseName')
        .populate('houseSplits.houseId', 'houseName')
        .populate('createdBy', 'name')
        .lean(),
      ColonySettlement.find({ communityId: community._id })
        .sort({ date: -1 })
        .populate('payerHouseId', 'houseName')
        .populate('receiverHouseId', 'houseName')
        .lean(),
    ]);

    const houseIds = houses.map((h) => String(h._id));
    const mappedExpenses = expenses.map((e) => ({
      paidBy: e.paidByHouseId?._id || e.paidByHouseId,
      baseAmountMinor: e.baseAmountMinor,
      splits: (e.houseSplits || []).map((s) => ({
        userId: s.houseId?._id || s.houseId,
        amountMinor: s.amountMinor,
      })),
    }));
    const mappedSettlements = settlements.map((s) => ({
      payerId: s.payerHouseId?._id || s.payerHouseId,
      receiverId: s.receiverHouseId?._id || s.receiverHouseId,
      amountMinor: s.amountMinor,
      status: 'confirmed',
    }));

    const { netBalances, pendingPayments: _pp } = computeNetBalances({
      memberIds: houseIds,
      expenses: mappedExpenses,
      settlements: mappedSettlements,
      baseCurrency,
    });
    const simplifiedDebts = simplifyDebts(netBalances);

    res.json({
      baseCurrency,
      houses: houses.map((h) => ({ _id: h._id, houseName: h.houseName, residentCount: h.members?.length || 1 })),
      expenses,
      settlements,
      netBalances,
      simplifiedDebts,
    });
  })
);

// POST /api/community/:communityId/shared-expenses — rep or colony_admin
router.post(
  '/shared-expenses',
  authMiddleware,
  requireColonyRepOrAdmin('communityId'),
  validate({ body: createColonyExpenseSchema }),
  asyncHandler(async (req, res) => {
    const body = req.validatedBody;
    const community = req.community;
    const baseCurrency = community.baseCurrency || 'INR';
    const currency = body.currency || baseCurrency;
    const amountMinor = body.amountMinor ?? toMinor(body.amount, currency);

    let fxRate = 1;
    if (currency !== baseCurrency) {
      if (body.fxRate) fxRate = body.fxRate;
      else {
        const fx = await getRates();
        fxRate = getRateBetween(fx.rates, currency, baseCurrency) || 1;
      }
    }
    const baseAmountMinor = convertMinor(amountMinor, currency, baseCurrency, fxRate);

    const communityHouseSet = new Set((community.houses || []).map(String));
    const paidByHouseId = body.paidByHouseId || (req.userHouse ? String(req.userHouse._id) : null);
    if (!paidByHouseId || !communityHouseSet.has(String(paidByHouseId))) {
      return res.status(400).json({ message: 'Paying house must belong to this community' });
    }

    const houses = await House.find({ _id: { $in: community.houses || [] } }).select('_id members').lean();
    const resMap = new Map(houses.map((h) => [String(h._id), Math.max(1, h.members?.length || 1)]));

    const targetInputs = body.houseSplits?.length > 0
      ? body.houseSplits.map((s) => {
        if (!communityHouseSet.has(String(s.houseId))) {
          throw Object.assign(new Error('Split house does not belong to this community'), { status: 400 });
        }
        return { houseId: s.houseId, amountMinor: s.amountMinor, residentCount: resMap.get(String(s.houseId)) || 1 };
      })
      : houses.map((h) => ({ houseId: String(h._id), residentCount: resMap.get(String(h._id)) || 1 }));

    let splits;
    try {
      splits = splitColonyExpense(baseAmountMinor, body.splitType, targetInputs);
    } catch (err) {
      return res.status(400).json({ message: err.message });
    }

    const expense = await ColonyExpense.create({
      communityId: community._id,
      title: body.title,
      amountMinor,
      currency,
      fxRate,
      baseAmountMinor,
      paidByHouseId,
      splitType: body.splitType,
      houseSplits: splits,
      category: body.category.toLowerCase(),
      date: body.date ? new Date(body.date) : new Date(),
      createdBy: req.user._id,
    });

    const allMembers = await getAllCommunityMemberIds(community);
    await notify(allMembers, {
      actorId: req.user._id,
      type: 'expense_added',
      title: `Colony expense: ${body.title}`,
      body: `${formatMoney(baseAmountMinor, baseCurrency)} split across ${splits.length} houses`,
      link: { route: '/colony', entityType: 'colony_expense', entityId: expense._id },
    });

    return res.status(201).json(expense);
  })
);

// POST /api/community/:communityId/settlements — house-to-house settlement
router.post(
  '/settlements',
  authMiddleware,
  requireColonyRepOrAdmin('communityId'),
  validate({ body: createSettlementSchema }),
  asyncHandler(async (req, res) => {
    const { payerHouseId, receiverHouseId, amountMinor, note } = req.validatedBody;
    const set = new Set((req.community.houses || []).map(String));
    if (!set.has(payerHouseId) || !set.has(receiverHouseId) || payerHouseId === receiverHouseId) {
      return res.status(400).json({ message: 'Choose two distinct houses in this community' });
    }

    const settlement = await ColonySettlement.create({
      communityId: req.community._id,
      payerHouseId,
      receiverHouseId,
      amountMinor,
      currency: req.community.baseCurrency || 'INR',
      note,
      recordedBy: req.user._id,
    });

    return res.status(201).json(settlement);
  })
);

// GET /api/community/:communityId/board — colony announcements (pinned first)
router.get(
  '/board',
  authMiddleware,
  requireColonyMember('communityId'),
  asyncHandler(async (req, res) => {
    const comm = await Community.findById(req.community._id)
      .populate('announcements.postedBy', 'name username')
      .populate('announcements.attachmentUploadId', '_id originalName mimeType')
      .lean();
    const sorted = [...(comm.announcements || [])].sort((a, b) => {
      if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
      return new Date(b.date) - new Date(a.date);
    });
    res.json({ announcements: sorted });
  })
);

// POST /api/community/:communityId/board — colony_admin only; notifies all member houses
router.post(
  '/board',
  authMiddleware,
  requireColonyAdmin('communityId'),
  validate({ body: boardSchema }),
  asyncHandler(async (req, res) => {
    const { title, message, pinned, attachmentUploadId } = req.validatedBody;
    let verifiedAttachment = null;
    if (attachmentUploadId) {
      const up = await Upload.findOne({ _id: attachmentUploadId, communityId: req.community._id }).lean();
      if (!up) return res.status(400).json({ message: 'Attachment does not belong to this community' });
      verifiedAttachment = up._id;
    }

    req.community.announcements.push({
      title,
      message,
      postedBy: req.user._id,
      pinned,
      attachmentUploadId: verifiedAttachment,
      date: new Date(),
    });
    await req.community.save();
    const created = req.community.announcements[req.community.announcements.length - 1];

    const allMembers = await getAllCommunityMemberIds(req.community);
    await notify(allMembers, {
      actorId: req.user._id,
      type: 'colony_announcement',
      title: `Colony notice: ${title}`,
      body: message.slice(0, 140),
      link: { route: '/colony', entityType: 'announcement', entityId: created._id },
    });

    return res.status(201).json(created);
  })
);

// PATCH /api/community/:communityId/board/:annId/pin
router.patch(
  '/board/:annId/pin',
  authMiddleware,
  requireColonyAdmin('communityId'),
  validate({ params: z.object({ annId: objectIdSchema }) }),
  asyncHandler(async (req, res) => {
    const ann = req.community.announcements.id(req.params.annId);
    if (!ann) return res.status(404).json({ message: 'Announcement not found' });
    ann.pinned = !ann.pinned;
    await req.community.save();
    return res.json(ann);
  })
);

// GET /api/community/:communityId/polls
router.get(
  '/polls',
  authMiddleware,
  requireColonyMember('communityId'),
  asyncHandler(async (req, res) => {
    const polls = await Poll.find({ communityId: req.community._id })
      .sort({ createdAt: -1 })
      .populate('createdBy', 'name username')
      .lean();
    res.json({
      polls: polls.map((p) => serializeColonyPoll(p, req.user._id, req.userHouse?._id)),
    });
  })
);

// POST /api/community/:communityId/polls — rep or admin
router.post(
  '/polls',
  authMiddleware,
  requireColonyRepOrAdmin('communityId'),
  validate({ body: createPollSchema }),
  asyncHandler(async (req, res) => {
    const { question, options, allowMultiple, anonymous, unitMode, deadline } = req.validatedBody;
    const poll = await Poll.create({
      communityId: req.community._id,
      houseId: null,
      createdBy: req.user._id,
      question,
      options: options.map((text) => ({ text, votes: [] })),
      allowMultiple,
      anonymous,
      unitMode,
      deadline: deadline ? new Date(deadline) : null,
    });

    const allMembers = await getAllCommunityMemberIds(req.community);
    await notify(allMembers, {
      actorId: req.user._id,
      type: 'colony_poll',
      title: `Colony poll: ${question}`,
      body: unitMode === 'house' ? 'One vote per house' : 'Open to all colony members',
      link: { route: '/colony', entityType: 'poll', entityId: poll._id },
    });

    return res.status(201).json(serializeColonyPoll(poll.toObject(), req.user._id, req.userHouse?._id));
  })
);

// POST /api/community/:communityId/polls/:pollId/vote
router.post(
  '/polls/:pollId/vote',
  authMiddleware,
  requireColonyMember('communityId'),
  validate({ params: z.object({ pollId: objectIdSchema }), body: voteSchema }),
  asyncHandler(async (req, res) => {
    const poll = await Poll.findOne({ _id: req.params.pollId, communityId: req.community._id });
    if (!poll) return res.status(404).json({ message: 'Poll not found' });
    if (poll.closedAt || (poll.deadline && new Date(poll.deadline) <= new Date())) {
      return res.status(400).json({ message: 'Poll is closed' });
    }

    const indices = [...new Set(req.validatedBody.optionIndices)];
    if (!poll.allowMultiple && indices.length > 1) {
      return res.status(400).json({ message: 'Single-choice poll allows only one option' });
    }
    if (indices.some((i) => i < 0 || i >= poll.options.length)) {
      return res.status(400).json({ message: 'Invalid option index' });
    }

    if (poll.unitMode === 'house') {
      if (req.communityRole !== 'house_rep' && req.communityRole !== 'colony_admin') {
        return res.status(403).json({ message: 'Only a house rep can cast the house vote' });
      }
      if (!req.userHouse) {
        return res.status(400).json({ message: 'You must belong to a member house to cast a house vote' });
      }
      const houseIdStr = String(req.userHouse._id);
      poll.houseVotes = (poll.houseVotes || []).filter((hv) => String(hv.houseId) !== houseIdStr);
      poll.houseVotes.push({
        houseId: req.userHouse._id,
        optionIndices: indices,
        votedBy: req.user._id,
        votedAt: new Date(),
      });
    } else {
      const uidStr = String(req.user._id);
      for (let i = 0; i < poll.options.length; i += 1) {
        poll.options[i].votes = (poll.options[i].votes || []).filter((v) => String(v) !== uidStr);
        if (indices.includes(i)) poll.options[i].votes.push(req.user._id);
      }
    }

    await poll.save();
    return res.json(serializeColonyPoll(poll.toObject(), req.user._id, req.userHouse?._id));
  })
);

export default router;
