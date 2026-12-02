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
import { toMinor } from '../utils/money.js';
import { notify } from '../services/notificationService.js';
import MarketplacePost from '../models/MarketplacePost.js';
import ColonyEvent from '../models/ColonyEvent.js';
import ColonyComplaint from '../models/ColonyComplaint.js';
import Comment, { COMMENT_ENTITY_TYPES } from '../models/Comment.js';
import Reaction from '../models/Reaction.js';
import Upload from '../models/Upload.js';
import User from '../models/User.js';

const router = express.Router({ mergeParams: true });

const createMarketSchema = z.object({
  type: z.enum(['lend', 'borrow', 'sell', 'free']),
  title: z.string().trim().min(1).max(140),
  description: z.string().trim().max(1500).optional().default(''),
  priceMinor: z.number().int().nonnegative().optional(),
  price: z.number().nonnegative().optional(),
  photos: z.array(objectIdSchema).max(6).optional().default([]),
});

const marketRequestSchema = z.object({
  message: z.string().trim().max(300).optional().default(''),
});

const marketStatusSchema = z.object({
  status: z.enum(['open', 'requested', 'closed']),
});

const createEventSchema = z.object({
  title: z.string().trim().min(1).max(160),
  description: z.string().trim().max(1500).optional().default(''),
  startAt: z.string().refine((v) => !Number.isNaN(new Date(v).getTime()), 'Invalid start date'),
  endAt: z.string().refine((v) => !Number.isNaN(new Date(v).getTime()), 'Invalid end date').optional(),
  location: z.string().trim().max(160).optional().default(''),
  budgetEstimateMinor: z.number().int().nonnegative().optional().default(0),
});

const rsvpSchema = z.object({
  status: z.enum(['going', 'maybe', 'declined']),
});

const volunteerSchema = z.object({
  role: z.string().trim().min(1).max(80).optional().default('Volunteer'),
});

const createComplaintSchema = z.object({
  category: z.enum(['security', 'water', 'electricity', 'cleanliness', 'parking', 'noise', 'other']).optional().default('other'),
  title: z.string().trim().min(1).max(160),
  description: z.string().trim().min(1).max(2000),
  location: z.string().trim().max(140).optional().default(''),
  photos: z.array(objectIdSchema).max(6).optional().default([]),
});

const complaintStatusSchema = z.object({
  status: z.enum(['open', 'acknowledged', 'in_progress', 'resolved']),
  resolutionNote: z.string().trim().max(500).optional().default(''),
});

// ─── Marketplace ──────────────────────────────────────────────────────────────
router.get(
  '/marketplace',
  authMiddleware,
  requireColonyMember('communityId'),
  asyncHandler(async (req, res) => {
    const filter = { communityId: req.community._id };
    if (typeof req.query.type === 'string' && ['lend', 'borrow', 'sell', 'free'].includes(req.query.type)) {
      filter.type = req.query.type;
    }
    if (typeof req.query.status === 'string' && ['open', 'requested', 'closed'].includes(req.query.status)) {
      filter.status = req.query.status;
    }
    if (typeof req.query.q === 'string' && req.query.q.trim()) {
      const escaped = req.query.q.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      filter.$or = [
        { title: { $regex: escaped, $options: 'i' } },
        { description: { $regex: escaped, $options: 'i' } },
      ];
    }

    const posts = await MarketplacePost.find(filter)
      .sort({ createdAt: -1 })
      .populate('authorId', 'name username')
      .populate('houseId', 'houseName')
      .populate('requests.requesterId', 'name username')
      .populate('requests.houseId', 'houseName')
      .lean();

    res.json({ posts });
  })
);

router.post(
  '/marketplace',
  authMiddleware,
  requireColonyMember('communityId'),
  validate({ body: createMarketSchema }),
  asyncHandler(async (req, res) => {
    if (!req.userHouse) {
      return res.status(400).json({ message: 'You must belong to a member house to post' });
    }
    const body = req.validatedBody;
    const currency = req.community.baseCurrency || 'INR';
    const priceMinor = body.priceMinor !== undefined
      ? body.priceMinor
      : (body.price !== undefined ? toMinor(body.price, currency) : 0);

    if (body.photos.length > 0) {
      const count = await Upload.countDocuments({ _id: { $in: body.photos }, communityId: req.community._id });
      if (count !== body.photos.length) return res.status(400).json({ message: 'Invalid photo upload' });
    }

    const post = await MarketplacePost.create({
      communityId: req.community._id,
      houseId: req.userHouse._id,
      authorId: req.user._id,
      type: body.type,
      title: body.title,
      description: body.description,
      priceMinor,
      currency,
      photos: body.photos,
    });

    const populated = await MarketplacePost.findById(post._id)
      .populate('authorId', 'name username')
      .populate('houseId', 'houseName')
      .lean();
    res.status(201).json(populated);
  })
);

router.post(
  '/marketplace/:postId/request',
  authMiddleware,
  requireColonyMember('communityId'),
  validate({ params: z.object({ postId: objectIdSchema }), body: marketRequestSchema }),
  asyncHandler(async (req, res) => {
    if (!req.userHouse) {
      return res.status(400).json({ message: 'Must belong to a member house to request' });
    }
    const post = await MarketplacePost.findOne({ _id: req.params.postId, communityId: req.community._id });
    if (!post) return res.status(404).json({ message: 'Listing not found' });
    if (post.status === 'closed') return res.status(400).json({ message: 'Listing is closed' });

    post.requests.push({
      requesterId: req.user._id,
      houseId: req.userHouse._id,
      message: req.validatedBody.message,
    });
    if (post.status === 'open') post.status = 'requested';
    await post.save();

    const actor = await User.findById(req.user._id).select('name').lean();
    await notify([post.authorId], {
      actorId: req.user._id,
      type: 'marketplace_request',
      title: `${actor?.name || 'A neighbor'} requested "${post.title}"`,
      body: req.validatedBody.message || `From ${req.userHouse.houseName}`,
      link: { route: '/colony', entityType: 'marketplace', entityId: post._id },
    });

    return res.json(post);
  })
);

router.patch(
  '/marketplace/:postId/status',
  authMiddleware,
  requireColonyMember('communityId'),
  validate({ params: z.object({ postId: objectIdSchema }), body: marketStatusSchema }),
  asyncHandler(async (req, res) => {
    const post = await MarketplacePost.findOne({ _id: req.params.postId, communityId: req.community._id });
    if (!post) return res.status(404).json({ message: 'Listing not found' });
    const isAuthor = String(post.authorId) === String(req.user._id);
    if (!isAuthor && req.communityRole !== 'colony_admin') {
      return res.status(403).json({ message: 'Forbidden: only the poster or colony admin can update status' });
    }
    post.status = req.validatedBody.status;
    await post.save();
    return res.json(post);
  })
);

// ─── Colony Events ────────────────────────────────────────────────────────────
router.get(
  '/events',
  authMiddleware,
  requireColonyMember('communityId'),
  asyncHandler(async (req, res) => {
    const events = await ColonyEvent.find({ communityId: req.community._id })
      .sort({ startAt: 1 })
      .populate('rsvps.houseId', 'houseName')
      .populate('volunteers.userId', 'name username')
      .populate('volunteers.houseId', 'houseName')
      .lean();
    res.json({ events });
  })
);

router.post(
  '/events',
  authMiddleware,
  requireColonyRepOrAdmin('communityId'),
  validate({ body: createEventSchema }),
  asyncHandler(async (req, res) => {
    const body = req.validatedBody;
    const startAt = new Date(body.startAt);
    const endAt = body.endAt ? new Date(body.endAt) : new Date(startAt.getTime() + 2 * 3600_000);

    const ev = await ColonyEvent.create({
      communityId: req.community._id,
      createdBy: req.user._id,
      title: body.title,
      description: body.description,
      startAt,
      endAt,
      location: body.location,
      budgetEstimateMinor: body.budgetEstimateMinor,
      currency: req.community.baseCurrency || 'INR',
    });

    const allMembers = await getAllCommunityMemberIds(req.community);
    await notify(allMembers, {
      actorId: req.user._id,
      type: 'colony_event',
      title: `Colony event: ${body.title}`,
      body: `${startAt.toLocaleDateString()}${body.location ? ` · ${body.location}` : ''}`,
      link: { route: '/colony', entityType: 'colony_event', entityId: ev._id },
    });

    return res.status(201).json(ev);
  })
);

router.post(
  '/events/:eventId/rsvp',
  authMiddleware,
  requireColonyRepOrAdmin('communityId'),
  validate({ params: z.object({ eventId: objectIdSchema }), body: rsvpSchema }),
  asyncHandler(async (req, res) => {
    if (!req.userHouse) return res.status(400).json({ message: 'Must belong to a house to RSVP' });
    const ev = await ColonyEvent.findOne({ _id: req.params.eventId, communityId: req.community._id });
    if (!ev) return res.status(404).json({ message: 'Event not found' });

    const houseStr = String(req.userHouse._id);
    ev.rsvps = (ev.rsvps || []).filter((r) => String(r.houseId) !== houseStr);
    ev.rsvps.push({ houseId: req.userHouse._id, status: req.validatedBody.status, updatedBy: req.user._id });
    await ev.save();

    return res.json(ev);
  })
);

router.post(
  '/events/:eventId/volunteer',
  authMiddleware,
  requireColonyMember('communityId'),
  validate({ params: z.object({ eventId: objectIdSchema }), body: volunteerSchema }),
  asyncHandler(async (req, res) => {
    if (!req.userHouse) return res.status(400).json({ message: 'Must belong to a house to volunteer' });
    const ev = await ColonyEvent.findOne({ _id: req.params.eventId, communityId: req.community._id });
    if (!ev) return res.status(404).json({ message: 'Event not found' });

    const uidStr = String(req.user._id);
    const exists = (ev.volunteers || []).some((v) => String(v.userId) === uidStr);
    if (exists) {
      ev.volunteers = ev.volunteers.filter((v) => String(v.userId) !== uidStr);
    } else {
      ev.volunteers.push({ userId: req.user._id, houseId: req.userHouse._id, role: req.validatedBody.role });
    }
    await ev.save();
    return res.json(ev);
  })
);

// ─── Complaints & Maintenance Requests ────────────────────────────────────────
router.get(
  '/complaints',
  authMiddleware,
  requireColonyMember('communityId'),
  asyncHandler(async (req, res) => {
    const filter = { communityId: req.community._id };
    if (typeof req.query.status === 'string' && req.query.status) filter.status = req.query.status;
    if (typeof req.query.category === 'string' && req.query.category) filter.category = req.query.category;

    const complaints = await ColonyComplaint.find(filter)
      .sort({ createdAt: -1 })
      .populate('submittedBy', 'name username')
      .populate('houseId', 'houseName')
      .lean();
    res.json({ complaints });
  })
);

router.post(
  '/complaints',
  authMiddleware,
  requireColonyMember('communityId'),
  validate({ body: createComplaintSchema }),
  asyncHandler(async (req, res) => {
    if (!req.userHouse) return res.status(400).json({ message: 'Must belong to a member house' });
    const body = req.validatedBody;
    const complaint = await ColonyComplaint.create({
      communityId: req.community._id,
      houseId: req.userHouse._id,
      submittedBy: req.user._id,
      category: body.category,
      title: body.title,
      description: body.description,
      location: body.location,
      photos: body.photos,
    });

    const populated = await ColonyComplaint.findById(complaint._id)
      .populate('submittedBy', 'name username')
      .populate('houseId', 'houseName')
      .lean();
    res.status(201).json(populated);
  })
);

router.patch(
  '/complaints/:complaintId/status',
  authMiddleware,
  requireColonyAdmin('communityId'),
  validate({ params: z.object({ complaintId: objectIdSchema }), body: complaintStatusSchema }),
  asyncHandler(async (req, res) => {
    const complaint = await ColonyComplaint.findOneAndUpdate(
      { _id: req.params.complaintId, communityId: req.community._id },
      { $set: { status: req.validatedBody.status, resolutionNote: req.validatedBody.resolutionNote } },
      { returnDocument: 'after' }
    )
      .populate('submittedBy', 'name username')
      .populate('houseId', 'houseName');

    if (!complaint) return res.status(404).json({ message: 'Complaint not found' });

    await notify([complaint.submittedBy._id || complaint.submittedBy], {
      actorId: req.user._id,
      type: 'complaint_update',
      title: `Request "${complaint.title}" is now ${complaint.status.replace('_', ' ')}`,
      body: req.validatedBody.resolutionNote || 'Updated by colony admin',
      link: { route: '/colony', entityType: 'complaint', entityId: complaint._id },
    });

    return res.json(complaint);
  })
);

// ─── Colony Comments & Reactions ──────────────────────────────────────────────
router.get(
  '/comments',
  authMiddleware,
  requireColonyMember('communityId'),
  asyncHandler(async (req, res) => {
    const { entityType, entityId } = req.query;
    if (!COMMENT_ENTITY_TYPES.includes(entityType) || !entityId) {
      return res.status(400).json({ message: 'entityType and entityId are required' });
    }
    const items = await Comment.find({
      communityId: req.community._id,
      entityType,
      entityId: String(entityId),
    })
      .sort({ createdAt: -1 })
      .limit(50)
      .populate('authorId', 'name username')
      .lean();
    res.json({ items });
  })
);

router.post(
  '/comments',
  authMiddleware,
  requireColonyMember('communityId'),
  validate({
    body: z.object({
      entityType: z.enum(COMMENT_ENTITY_TYPES),
      entityId: z.string().trim().min(1).max(80),
      body: z.string().trim().min(1).max(2000),
    }),
  }),
  asyncHandler(async (req, res) => {
    const comment = await Comment.create({
      communityId: req.community._id,
      houseId: null,
      entityType: req.validatedBody.entityType,
      entityId: req.validatedBody.entityId,
      authorId: req.user._id,
      body: req.validatedBody.body,
    });
    await comment.populate('authorId', 'name username');
    res.status(201).json(comment);
  })
);

router.post(
  '/reactions/toggle',
  authMiddleware,
  requireColonyMember('communityId'),
  validate({
    body: z.object({
      entityType: z.enum(COMMENT_ENTITY_TYPES),
      entityId: z.string().trim().min(1).max(80),
      emoji: z.string().trim().min(1).max(16),
    }),
  }),
  asyncHandler(async (req, res) => {
    const { entityType, entityId, emoji } = req.validatedBody;
    const existing = await Reaction.findOne({
      communityId: req.community._id,
      houseId: null,
      entityType,
      entityId,
      userId: req.user._id,
      emoji,
    });
    if (existing) await existing.deleteOne();
    else {
      await Reaction.create({
        communityId: req.community._id,
        houseId: null,
        entityType,
        entityId,
        userId: req.user._id,
        emoji,
      });
    }
    const rows = await Reaction.find({ communityId: req.community._id, entityType, entityId }).lean();
    const map = new Map();
    for (const r of rows) {
      if (!map.has(r.emoji)) map.set(r.emoji, { emoji: r.emoji, count: 0, reactedByMe: false });
      const e = map.get(r.emoji);
      e.count += 1;
      if (String(r.userId) === String(req.user._id)) e.reactedByMe = true;
    }
    res.json({ reactions: Array.from(map.values()) });
  })
);

export default router;
