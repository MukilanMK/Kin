import express from 'express';
import { z } from 'zod';
import authMiddleware from '../middleware/authMiddleware.js';
import { requireHouseMember, requirePermission } from '../middleware/houseAccess.js';
import { validate, objectIdSchema } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { can } from '../utils/permissions.js';
import Poll from '../models/Poll.js';
import User from '../models/User.js';
import { notify } from '../services/notificationService.js';
import activityService from '../services/activityService.js';

const router = express.Router({ mergeParams: true });

const createPollSchema = z.object({
  question: z.string().trim().min(1).max(240),
  options: z.array(z.string().trim().min(1).max(160)).min(2).max(8),
  allowMultiple: z.boolean().optional().default(false),
  anonymous: z.boolean().optional().default(false),
  deadline: z.string().refine((v) => !Number.isNaN(new Date(v).getTime()), 'Invalid deadline').nullable().optional(),
});

const voteBodySchema = z.object({
  optionIndices: z.array(z.number().int().min(0)).min(1).max(8),
});

const pollParamsSchema = z.object({
  houseId: objectIdSchema,
  pollId: objectIdSchema,
});

export function serializePollForUser(poll, currentUserId) {
  const userStr = String(currentUserId);
  const totalVotes = (poll.options || []).reduce((sum, opt) => sum + (opt.votes?.length || 0), 0);
  const myOptionIndices = [];
  const options = (poll.options || []).map((opt, idx) => {
    const votes = opt.votes || [];
    if (votes.some((v) => String(v._id || v) === userStr)) {
      myOptionIndices.push(idx);
    }
    return {
      _id: opt._id,
      text: opt.text,
      voteCount: votes.length,
      voters: poll.anonymous ? [] : votes,
    };
  });

  const now = new Date();
  const isClosed = Boolean(poll.closedAt) || (poll.deadline && new Date(poll.deadline) <= now);

  return {
    _id: poll._id,
    houseId: poll.houseId,
    communityId: poll.communityId,
    createdBy: poll.createdBy,
    question: poll.question,
    allowMultiple: poll.allowMultiple,
    anonymous: poll.anonymous,
    deadline: poll.deadline,
    closedAt: poll.closedAt,
    isClosed,
    totalVotes,
    myOptionIndices,
    options,
    createdAt: poll.createdAt,
  };
}

// GET /api/houses/:houseId/polls
router.get(
  '/',
  authMiddleware,
  requireHouseMember('houseId'),
  asyncHandler(async (req, res) => {
    const polls = await Poll.find({ houseId: req.house._id })
      .sort({ createdAt: -1 })
      .limit(50)
      .populate('createdBy', 'name username')
      .populate('options.votes', 'name username')
      .lean();

    res.json({
      polls: polls.map((p) => serializePollForUser(p, req.user._id)),
    });
  })
);

// POST /api/houses/:houseId/polls
router.post(
  '/',
  authMiddleware,
  requireHouseMember('houseId'),
  requirePermission('poll:create'),
  validate({ body: createPollSchema }),
  asyncHandler(async (req, res) => {
    const { question, options, allowMultiple, anonymous, deadline } = req.validatedBody;
    const poll = await Poll.create({
      houseId: req.house._id,
      createdBy: req.user._id,
      question,
      options: options.map((text) => ({ text, votes: [] })),
      allowMultiple,
      anonymous,
      deadline: deadline ? new Date(deadline) : null,
      unitMode: 'member',
    });

    const populated = await Poll.findById(poll._id).populate('createdBy', 'name username').lean();
    const actor = await User.findById(req.user._id).select('name').lean();

    const recipientIds = [req.house.adminId, ...(req.house.members || [])];
    await notify(recipientIds, {
      houseId: req.house._id,
      actorId: req.user._id,
      type: 'poll_created',
      title: `New poll: ${question}`,
      body: `${options.length} options · Vote in House Hub`,
      link: { route: '/house', entityType: 'poll', entityId: poll._id },
    });

    await activityService.log(
      req.house._id,
      req.user._id,
      'poll_created',
      { entityType: 'poll', entityId: poll._id, label: question },
      `${actor?.name || 'Someone'} created poll "${question}"`
    );

    return res.status(201).json(serializePollForUser(populated, req.user._id));
  })
);

// POST /api/houses/:houseId/polls/:pollId/vote
router.post(
  '/:pollId/vote',
  authMiddleware,
  requireHouseMember('houseId'),
  requirePermission('poll:vote'),
  validate({ params: pollParamsSchema, body: voteBodySchema }),
  asyncHandler(async (req, res) => {
    const poll = await Poll.findOne({ _id: req.validatedParams.pollId, houseId: req.house._id });
    if (!poll) return res.status(404).json({ message: 'Poll not found' });

    if (poll.closedAt || (poll.deadline && new Date(poll.deadline) <= new Date())) {
      return res.status(400).json({ message: 'This poll is closed' });
    }

    const indices = [...new Set(req.validatedBody.optionIndices)];
    if (!poll.allowMultiple && indices.length > 1) {
      return res.status(400).json({ message: 'Single-choice poll allows only one option' });
    }
    if (indices.some((i) => i < 0 || i >= poll.options.length)) {
      return res.status(400).json({ message: 'Invalid option index' });
    }

    const userIdStr = String(req.user._id);
    for (let i = 0; i < poll.options.length; i += 1) {
      poll.options[i].votes = (poll.options[i].votes || []).filter((v) => String(v) !== userIdStr);
      if (indices.includes(i)) {
        poll.options[i].votes.push(req.user._id);
      }
    }

    await poll.save();
    const populated = await Poll.findById(poll._id)
      .populate('createdBy', 'name username')
      .populate('options.votes', 'name username')
      .lean();

    return res.json(serializePollForUser(populated, req.user._id));
  })
);

// POST /api/houses/:houseId/polls/:pollId/close — creator or admin
router.post(
  '/:pollId/close',
  authMiddleware,
  requireHouseMember('houseId'),
  validate({ params: pollParamsSchema }),
  asyncHandler(async (req, res) => {
    const poll = await Poll.findOne({ _id: req.validatedParams.pollId, houseId: req.house._id });
    if (!poll) return res.status(404).json({ message: 'Poll not found' });

    if (!can({ _id: req.user._id, role: req.houseRole }, 'poll:close', { resourceOwnerId: poll.createdBy })) {
      return res.status(403).json({ message: 'Forbidden: only the creator or an admin can close this poll' });
    }

    if (!poll.closedAt) {
      poll.closedAt = new Date();
      poll.closedBy = req.user._id;
      await poll.save();
    }

    const populated = await Poll.findById(poll._id)
      .populate('createdBy', 'name username')
      .populate('options.votes', 'name username')
      .lean();

    return res.json(serializePollForUser(populated, req.user._id));
  })
);

export default router;
