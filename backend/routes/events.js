import express from 'express';
import { z } from 'zod';
import authMiddleware from '../middleware/authMiddleware.js';
import { requireHouseMember, requirePermission } from '../middleware/houseAccess.js';
import { validate, objectIdSchema } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { expandEventOccurrences } from '../utils/calendarRecurrence.js';
import HouseEvent from '../models/HouseEvent.js';
import House from '../models/House.js';
import RecurringBill from '../models/RecurringBill.js';
import ColonyEvent from '../models/ColonyEvent.js';
import User from '../models/User.js';
import { notify } from '../services/notificationService.js';
import activityService from '../services/activityService.js';

const router = express.Router({ mergeParams: true });

const createEventSchema = z.object({
  title: z.string().trim().min(1).max(160),
  description: z.string().trim().max(1500).optional().default(''),
  startAt: z.string().refine((v) => !Number.isNaN(new Date(v).getTime()), 'Invalid start date'),
  endAt: z.string().refine((v) => !Number.isNaN(new Date(v).getTime()), 'Invalid end date').optional(),
  allDay: z.boolean().optional().default(false),
  location: z.string().trim().max(160).optional().default(''),
  recurrence: z.enum(['none', 'daily', 'weekly', 'monthly']).optional().default('none'),
  invitedMemberIds: z.array(objectIdSchema).max(50).optional().default([]),
  guests: z.array(z.object({
    name: z.string().trim().min(1).max(80),
    count: z.number().int().min(1).max(50).optional().default(1),
  })).max(30).optional().default([]),
});

const rsvpSchema = z.object({
  status: z.enum(['going', 'maybe', 'declined']),
});

const eventParamsSchema = z.object({
  houseId: objectIdSchema,
  eventId: objectIdSchema,
});

// GET /api/houses/:houseId/events?from=&to=
router.get(
  '/',
  authMiddleware,
  requireHouseMember('houseId'),
  asyncHandler(async (req, res) => {
    const now = new Date();
    const defaultFrom = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const defaultTo = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0, 23, 59, 59, 999));

    const rangeStart = req.query.from && !Number.isNaN(new Date(req.query.from).getTime())
      ? new Date(req.query.from)
      : defaultFrom;
    const rangeEnd = req.query.to && !Number.isNaN(new Date(req.query.to).getTime())
      ? new Date(req.query.to)
      : defaultTo;

    const [rawEvents, house, bills] = await Promise.all([
      HouseEvent.find({
        houseId: req.house._id,
        $or: [
          { recurrence: 'none', startAt: { $lte: rangeEnd }, endAt: { $gte: rangeStart } },
          { recurrence: { $ne: 'none' }, startAt: { $lte: rangeEnd } },
        ],
      })
        .populate('createdBy', 'name username')
        .populate('rsvps.userId', 'name username')
        .lean(),
      House.findById(req.house._id).populate('members', 'name username awayPeriods').lean(),
      RecurringBill.find({ houseId: req.house._id, active: true }).lean(),
    ]);

    const events = [];
    for (const ev of rawEvents) {
      events.push(...expandEventOccurrences(ev, rangeStart, rangeEnd));
    }
    events.sort((a, b) => new Date(a.occurrenceStartAt) - new Date(b.occurrenceStartAt));

    // Read-only away period overlays
    const awayOverlays = [];
    for (const m of house?.members || []) {
      for (const p of m.awayPeriods || []) {
        if (new Date(p.to) >= rangeStart && new Date(p.from) <= rangeEnd) {
          awayOverlays.push({
            _id: p._id,
            userId: m._id,
            name: m.name,
            from: p.from,
            to: p.to,
            note: p.note || '',
          });
        }
      }
    }

    // Read-only upcoming bill due date overlays
    const billOverlays = [];
    for (const bill of bills) {
      for (const inst of bill.instances || []) {
        if (inst.status === 'upcoming' && new Date(inst.dueDate) >= rangeStart && new Date(inst.dueDate) <= rangeEnd) {
          billOverlays.push({
            billId: bill._id,
            instanceId: inst._id,
            name: bill.name,
            dueDate: inst.dueDate,
            amountMinor: inst.amountMinor,
            currency: bill.currency,
          });
        }
      }
    }

    // Read-only colony event overlays (when house belongs to a community)
    const colonyEventOverlays = house?.communityId
      ? await ColonyEvent.find({
        communityId: house.communityId,
        startAt: { $lte: rangeEnd },
        endAt: { $gte: rangeStart },
      }).select('title startAt endAt location').lean()
      : [];

    res.json({ events, awayOverlays, billOverlays, colonyEventOverlays });
  })
);

// POST /api/houses/:houseId/events
router.post(
  '/',
  authMiddleware,
  requireHouseMember('houseId'),
  requirePermission('event:create'),
  validate({ body: createEventSchema }),
  asyncHandler(async (req, res) => {
    const body = req.validatedBody;
    const startAt = new Date(body.startAt);
    const endAt = body.endAt ? new Date(body.endAt) : new Date(startAt.getTime() + 3600_000);
    if (endAt < startAt) {
      return res.status(400).json({ message: 'End time must be after start time' });
    }

    const memberSet = new Set([
      String(req.house.adminId),
      ...(req.house.members || []).map(String),
    ]);
    const validInvited = body.invitedMemberIds.filter((id) => memberSet.has(String(id)));

    const ev = await HouseEvent.create({
      houseId: req.house._id,
      createdBy: req.user._id,
      title: body.title,
      description: body.description,
      startAt,
      endAt,
      allDay: body.allDay,
      location: body.location,
      recurrence: body.recurrence,
      invitedMemberIds: validInvited,
      guests: body.guests,
      rsvps: [{ userId: req.user._id, status: 'going' }],
    });

    const populated = await HouseEvent.findById(ev._id)
      .populate('createdBy', 'name username')
      .populate('rsvps.userId', 'name username')
      .lean();

    const actor = await User.findById(req.user._id).select('name').lean();
    const notifyTargets = validInvited.length > 0 ? validInvited : Array.from(memberSet);
    await notify(notifyTargets, {
      houseId: req.house._id,
      actorId: req.user._id,
      type: 'event_invite',
      title: `${actor?.name || 'Someone'} invited you: ${body.title}`,
      body: `${startAt.toLocaleDateString()}${body.location ? ` · ${body.location}` : ''}`,
      link: { route: '/house', entityType: 'event', entityId: ev._id },
    });

    await activityService.log(
      req.house._id,
      req.user._id,
      'event_created',
      { entityType: 'event', entityId: ev._id, label: body.title },
      `${actor?.name || 'Someone'} scheduled "${body.title}"`
    );

    return res.status(201).json(populated);
  })
);

// POST /api/houses/:houseId/events/:eventId/rsvp
router.post(
  '/:eventId/rsvp',
  authMiddleware,
  requireHouseMember('houseId'),
  requirePermission('event:rsvp'),
  validate({ params: eventParamsSchema, body: rsvpSchema }),
  asyncHandler(async (req, res) => {
    const ev = await HouseEvent.findOne({ _id: req.validatedParams.eventId, houseId: req.house._id });
    if (!ev) return res.status(404).json({ message: 'Event not found' });

    const userIdStr = String(req.user._id);
    ev.rsvps = (ev.rsvps || []).filter((r) => String(r.userId) !== userIdStr);
    ev.rsvps.push({ userId: req.user._id, status: req.validatedBody.status, updatedAt: new Date() });
    await ev.save();

    const populated = await HouseEvent.findById(ev._id)
      .populate('createdBy', 'name username')
      .populate('rsvps.userId', 'name username')
      .lean();
    return res.json(populated);
  })
);

// DELETE /api/houses/:houseId/events/:eventId
router.delete(
  '/:eventId',
  authMiddleware,
  requireHouseMember('houseId'),
  validate({ params: eventParamsSchema }),
  asyncHandler(async (req, res) => {
    const ev = await HouseEvent.findOne({ _id: req.validatedParams.eventId, houseId: req.house._id });
    if (!ev) return res.status(404).json({ message: 'Event not found' });

    const isCreator = String(ev.createdBy) === String(req.user._id);
    if (req.houseRole !== 'admin' && !(isCreator && req.houseRole === 'member')) {
      return res.status(403).json({ message: 'Forbidden: only the creator or an admin can delete this event' });
    }

    await ev.deleteOne();
    return res.json({ deleted: true, id: String(ev._id) });
  })
);

export default router;
