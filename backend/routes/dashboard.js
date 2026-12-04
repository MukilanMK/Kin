import express from 'express';
import authMiddleware from '../middleware/authMiddleware.js';
import { requireHouseMember } from '../middleware/houseAccess.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { isTaskDone, normalizePriority, normalizeStatus } from '../config/gamification.js';
import { getActiveAwayPeriod } from '../utils/away.js';
import { computeNetBalances, simplifyDebts } from '../utils/settlementMath.js';
import { expandEventOccurrences } from '../utils/calendarRecurrence.js';
import House from '../models/House.js';
import Task from '../models/Task.js';
import Expense from '../models/Expense.js';
import Settlement from '../models/Settlement.js';
import RecurringBill from '../models/RecurringBill.js';
import HouseEvent from '../models/HouseEvent.js';
import Notice from '../models/Notice.js';
import Activity from '../models/Activity.js';
import HouseholdAsset from '../models/HouseholdAsset.js';
import ServiceReminder from '../models/ServiceReminder.js';

const router = express.Router({ mergeParams: true });

// GET /api/houses/:houseId/dashboard — single aggregated query for "Needs Me Today"
router.get(
  '/',
  authMiddleware,
  requireHouseMember('houseId'),
  asyncHandler(async (req, res) => {
    const houseId = req.house._id;
    const userId = String(req.user._id);
    const now = new Date();
    const startOfToday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 0, 0, 0, 0));
    const endOfToday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 23, 59, 59, 999));
    const in7Days = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
    const in30Days = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);

    const [
      house,
      openTasks,
      expenses,
      settlements,
      bills,
      rawEvents,
      pinnedNotices,
      recentActivity,
      expiringAssets,
      dueServices,
    ] = await Promise.all([
      House.findById(houseId)
        .select('houseName address uniqueCode adminId baseCurrency communityId members pendingMembers memberRoles')
        .populate('members', 'name username email awayPeriods')
        .populate('pendingMembers', 'name username email')
        .lean(),
      Task.find({
        houseId,
        status: { $nin: ['done', 'Done'] },
        $or: [{ assignees: req.user._id }, { assignedTo: req.user._id }],
      })
        .sort({ dueAt: 1, createdAt: -1 })
        .limit(10)
        .select('title status priority dueAt labels')
        .lean(),
      Expense.find({ houseId, deletedAt: null })
        .select('paidBy baseAmountMinor amount currency splits')
        .lean(),
      Settlement.find({ houseId })
        .select('payerId receiverId amountMinor status')
        .lean(),
      RecurringBill.find({ houseId, active: true })
        .select('name currency instances')
        .lean(),
      HouseEvent.find({
        houseId,
        $or: [
          { recurrence: 'none', startAt: { $lte: endOfToday }, endAt: { $gte: startOfToday } },
          { recurrence: { $ne: 'none' }, startAt: { $lte: endOfToday } },
        ],
      })
        .select('title startAt endAt location recurrence allDay')
        .lean(),
      Notice.find({ houseId, pinned: true })
        .sort({ pinnedAt: -1, createdAt: -1 })
        .limit(6)
        .populate('authorId', 'name username')
        .lean(),
      Activity.find({ houseId })
        .sort({ createdAt: -1, _id: -1 })
        .limit(8)
        .populate('actorId', 'name username')
        .lean(),
      HouseholdAsset.find({
        houseId,
        warrantyExpiry: { $gte: now, $lte: in30Days },
      })
        .sort({ warrantyExpiry: 1 })
        .limit(6)
        .select('name room warrantyExpiry')
        .lean(),
      ServiceReminder.find({
        houseId,
        active: true,
        nextDueDate: { $lte: in7Days },
      })
        .sort({ nextDueDate: 1 })
        .limit(6)
        .select('title nextDueDate')
        .lean(),
    ]);

    const baseCurrency = house.baseCurrency || 'INR';
    const memberIds = (house.members || []).map((m) => String(m._id));
    const memberNameMap = new Map((house.members || []).map((m) => [String(m._id), m.name]));

    // Balances summary
    const { netBalances, pendingPayments: _pendingPay } = computeNetBalances({ memberIds, expenses, settlements, baseCurrency });
    const simplifiedDebts = simplifyDebts(netBalances);
    const myNetMinor = netBalances[userId] || 0;
    const myTransfers = simplifiedDebts
      .filter((t) => t.from === userId || t.to === userId)
      .map((t) => ({
        ...t,
        fromName: memberNameMap.get(t.from) || 'Member',
        toName: memberNameMap.get(t.to) || 'Member',
      }));

    // Bills due soon (within 7 days)
    const billsDueSoon = [];
    for (const bill of bills) {
      for (const inst of bill.instances || []) {
        if (inst.status === 'upcoming' && new Date(inst.dueDate) <= in7Days) {
          billsDueSoon.push({
            billId: bill._id,
            instanceId: inst._id,
            name: bill.name,
            dueDate: inst.dueDate,
            amountMinor: inst.amountMinor,
            currency: bill.currency || baseCurrency,
          });
        }
      }
    }
    billsDueSoon.sort((a, b) => new Date(a.dueDate) - new Date(b.dueDate));

    // Events today
    const eventsToday = [];
    for (const ev of rawEvents) {
      eventsToday.push(...expandEventOccurrences(ev, startOfToday, endOfToday, 5));
    }

    // Away members right now
    const awayMembers = (house.members || [])
      .map((m) => {
        const activePeriod = getActiveAwayPeriod(m, now);
        return activePeriod
          ? { userId: m._id, name: m.name, from: activePeriod.from, to: activePeriod.to, note: activePeriod.note || '' }
          : null;
      })
      .filter(Boolean);

    const myTasks = openTasks
      .filter((t) => !isTaskDone(t))
      .map((t) => ({
        ...t,
        status: normalizeStatus(t.status),
        priority: normalizePriority(t.priority),
        isOverdue: Boolean(t.dueAt && new Date(t.dueAt) < now),
      }));

    res.json({
      house: {
        _id: house._id,
        houseName: house.houseName,
        address: house.address,
        uniqueCode: house.uniqueCode,
        adminId: house.adminId,
        baseCurrency,
        communityId: house.communityId,
        members: house.members,
        pendingMembers: house.pendingMembers,
      },
      myRole: req.houseRole,
      needsMeToday: {
        myTasks,
        myNetMinor,
        myTransfers,
        billsDueSoon: billsDueSoon.slice(0, 6),
        eventsToday,
      },
      awayMembers,
      pinnedNotices,
      recentActivity,
      alerts: {
        expiringWarranties: expiringAssets,
        dueServices,
      },
    });
  })
);

export default router;
