import express from 'express';
import { z } from 'zod';
import authMiddleware from '../middleware/authMiddleware.js';
import { requireHouseMember } from '../middleware/houseAccess.js';
import { validate, objectIdSchema } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { getActiveAwayPeriod } from '../utils/away.js';
import User from '../models/User.js';
import House from '../models/House.js';
import activityService from '../services/activityService.js';

const router = express.Router();

const createAwaySchema = z.object({
  from: z.string().refine((v) => !Number.isNaN(new Date(v).getTime()), 'Invalid start date'),
  to: z.string().refine((v) => !Number.isNaN(new Date(v).getTime()), 'Invalid end date'),
  note: z.string().trim().max(160).optional().default(''),
}).refine((d) => new Date(d.to) >= new Date(d.from), {
  message: 'End date must be on or after start date',
  path: ['to'],
});

const periodParamsSchema = z.object({
  periodId: objectIdSchema,
});

// GET /api/away — current user's away periods
router.get(
  '/away',
  authMiddleware,
  asyncHandler(async (req, res) => {
    const user = await User.findById(req.user._id).select('awayPeriods').lean();
    if (!user) return res.status(404).json({ message: 'User not found' });
    const active = getActiveAwayPeriod(user);
    return res.json({
      awayPeriods: user.awayPeriods || [],
      isAway: Boolean(active),
      activeAwayPeriod: active,
    });
  })
);

// POST /api/away — add an away period for current user
router.post(
  '/away',
  authMiddleware,
  validate({ body: createAwaySchema }),
  asyncHandler(async (req, res) => {
    const { from, to, note } = req.validatedBody;
    const fromDate = new Date(from);
    const toDate = new Date(to);
    // Normalize `to` end-of-day if user passes YYYY-MM-DD date string
    if (/^\d{4}-\d{2}-\d{2}$/.test(to)) {
      toDate.setUTCHours(23, 59, 59, 999);
    }

    const user = await User.findByIdAndUpdate(
      req.user._id,
      { $push: { awayPeriods: { from: fromDate, to: toDate, note } } },
      { returnDocument: 'after' }
    ).select('name houseId awayPeriods');

    if (!user) return res.status(404).json({ message: 'User not found' });

    if (user.houseId) {
      await activityService.log(
        user.houseId,
        user._id,
        'member_away',
        { entityType: 'user', entityId: user._id, label: user.name },
        `${user.name} set away dates (${fromDate.toISOString().slice(0, 10)} to ${toDate.toISOString().slice(0, 10)})`
      );
    }

    const added = user.awayPeriods[user.awayPeriods.length - 1];
    return res.status(201).json({
      period: added,
      awayPeriods: user.awayPeriods,
    });
  })
);

// DELETE /api/away/:periodId — remove own away period
router.delete(
  '/away/:periodId',
  authMiddleware,
  validate({ params: periodParamsSchema }),
  asyncHandler(async (req, res) => {
    const user = await User.findByIdAndUpdate(
      req.user._id,
      { $pull: { awayPeriods: { _id: req.validatedParams.periodId } } },
      { returnDocument: 'after' }
    ).select('awayPeriods');

    if (!user) return res.status(404).json({ message: 'User not found' });
    return res.json({ awayPeriods: user.awayPeriods || [] });
  })
);

// POST /api/away/toggle — one-tap "I'm Away" / "I'm Home"
// Away  → adds an open-ended period: from = now, to = 1 year from now
// Home  → removes all currently-active away periods for this user
router.post(
  '/away/toggle',
  authMiddleware,
  asyncHandler(async (req, res) => {
    const user = await User.findById(req.user._id).select('name houseId awayPeriods');
    if (!user) return res.status(404).json({ message: 'User not found' });

    const now = new Date();
    const active = getActiveAwayPeriod(user, now);

    if (active) {
      // Coming home — pull all periods that overlap with now
      user.awayPeriods = user.awayPeriods.filter((p) => {
        const from = new Date(p.from).getTime();
        const to   = new Date(p.to).getTime();
        return !(now.getTime() >= from && now.getTime() <= to);
      });
      await user.save();

      if (user.houseId) {
        await activityService.log(
          user.houseId, user._id, 'member_home',
          { entityType: 'user', entityId: user._id, label: user.name },
          `${user.name} is back home`
        );
      }

      return res.json({ isAway: false, awayPeriods: user.awayPeriods });
    } else {
      // Going away — open-ended period (1 year horizon)
      const oneYearOut = new Date(now.getTime() + 365 * 24 * 60 * 60 * 1000);
      user.awayPeriods.push({ from: now, to: oneYearOut, note: 'Away (via toggle)' });
      await user.save();

      if (user.houseId) {
        await activityService.log(
          user.houseId, user._id, 'member_away',
          { entityType: 'user', entityId: user._id, label: user.name },
          `${user.name} is away`
        );
      }

      const added = user.awayPeriods[user.awayPeriods.length - 1];
      return res.json({ isAway: true, awayPeriods: user.awayPeriods, activePeriod: added });
    }
  })
);


// GET /api/houses/:houseId/away — list all members' away periods for house calendar
router.get(
  '/houses/:houseId/away',
  authMiddleware,
  requireHouseMember('houseId'),
  asyncHandler(async (req, res) => {
    const house = await House.findById(req.house._id)
      .populate('members', 'name username awayPeriods')
      .lean();

    const now = new Date();
    const entries = [];
    for (const m of house.members || []) {
      for (const period of m.awayPeriods || []) {
        entries.push({
          _id: period._id,
          userId: m._id,
          name: m.name,
          username: m.username,
          from: period.from,
          to: period.to,
          note: period.note || '',
          isActive: new Date(period.from) <= now && now <= new Date(period.to),
        });
      }
    }

    entries.sort((a, b) => new Date(a.from) - new Date(b.from));
    res.json({ awayPeriods: entries });
  })
);

export default router;
