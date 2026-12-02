import express from 'express';
import { z } from 'zod';
import authMiddleware from '../middleware/authMiddleware.js';
import { requireHouseMember, requireHouseAdmin, requirePermission } from '../middleware/houseAccess.js';
import { validate, objectIdSchema } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import ChoreTemplate from '../models/ChoreTemplate.js';
import Task from '../models/Task.js';
import { notify } from '../services/notificationService.js';
import activityService from '../services/activityService.js';

const router = express.Router({ mergeParams: true });

const createChoreSchema = z.object({
  name: z.string().trim().min(1).max(140),
  description: z.string().trim().max(500).optional().default(''),
  frequency: z.enum(['daily', 'weekly', 'custom']).optional().default('weekly'),
  intervalDays: z.number().int().min(1).max(365).optional().default(7),
  priority: z.enum(['low', 'medium', 'high', 'urgent']).optional().default('medium'),
  rotationOrder: z.array(objectIdSchema).min(1).max(30),
  startDate: z.string().refine((v) => !Number.isNaN(new Date(v).getTime()), 'Invalid start date').optional(),
});

const updateChoreSchema = z.object({
  name: z.string().trim().min(1).max(140).optional(),
  description: z.string().trim().max(500).optional(),
  frequency: z.enum(['daily', 'weekly', 'custom']).optional(),
  intervalDays: z.number().int().min(1).max(365).optional(),
  priority: z.enum(['low', 'medium', 'high', 'urgent']).optional(),
  rotationOrder: z.array(objectIdSchema).min(1).max(30).optional(),
  active: z.boolean().optional(),
});

const reassignSchema = z.object({
  taskId: objectIdSchema,
  newAssigneeId: objectIdSchema,
});

const choreParamsSchema = z.object({
  houseId: objectIdSchema,
  choreId: objectIdSchema,
});

function getMemberSet(house) {
  return new Set([
    String(house.adminId),
    ...(house.members || []).map((m) => String(m._id || m)),
  ]);
}

// GET /api/houses/:houseId/chores
router.get(
  '/',
  authMiddleware,
  requireHouseMember('houseId'),
  asyncHandler(async (req, res) => {
    const chores = await ChoreTemplate.find({ houseId: req.house._id })
      .sort({ createdAt: -1 })
      .populate('rotationOrder', 'name username')
      .populate('skipHistory.skippedUserId', 'name username')
      .lean();
    res.json({ chores });
  })
);

// POST /api/houses/:houseId/chores
router.post(
  '/',
  authMiddleware,
  requireHouseMember('houseId'),
  requirePermission('chore:manage'),
  validate({ body: createChoreSchema }),
  asyncHandler(async (req, res) => {
    const body = req.validatedBody;
    const memberSet = getMemberSet(req.house);
    for (const uid of body.rotationOrder) {
      if (!memberSet.has(String(uid))) {
        return res.status(400).json({ message: 'All rotation members must belong to this house' });
      }
    }

    const start = body.startDate ? new Date(body.startDate) : new Date();
    const chore = await ChoreTemplate.create({
      houseId: req.house._id,
      name: body.name,
      description: body.description,
      frequency: body.frequency,
      intervalDays: body.frequency === 'daily' ? 1 : body.frequency === 'weekly' ? 7 : body.intervalDays,
      priority: body.priority,
      rotationOrder: body.rotationOrder,
      startDate: start,
      nextRunDate: start,
      createdBy: req.user._id,
    });

    const populated = await ChoreTemplate.findById(chore._id)
      .populate('rotationOrder', 'name username')
      .lean();

    await activityService.log(
      req.house._id,
      req.user._id,
      'chore_created',
      { entityType: 'chore', entityId: chore._id, label: chore.name },
      `Created rotating chore "${chore.name}"`
    );

    return res.status(201).json(populated);
  })
);

// PATCH /api/houses/:houseId/chores/:choreId
router.patch(
  '/:choreId',
  authMiddleware,
  requireHouseMember('houseId'),
  requirePermission('chore:manage'),
  validate({ params: choreParamsSchema, body: updateChoreSchema }),
  asyncHandler(async (req, res) => {
    const body = req.validatedBody;
    const memberSet = getMemberSet(req.house);
    if (body.rotationOrder) {
      for (const uid of body.rotationOrder) {
        if (!memberSet.has(String(uid))) {
          return res.status(400).json({ message: 'All rotation members must belong to this house' });
        }
      }
    }

    const update = {};
    if (body.name !== undefined) update.name = body.name;
    if (body.description !== undefined) update.description = body.description;
    if (body.frequency !== undefined) update.frequency = body.frequency;
    if (body.intervalDays !== undefined) update.intervalDays = body.intervalDays;
    if (body.priority !== undefined) update.priority = body.priority;
    if (body.rotationOrder !== undefined) {
      update.rotationOrder = body.rotationOrder;
      update.currentIndex = 0;
    }
    if (body.active !== undefined) update.active = body.active;

    const chore = await ChoreTemplate.findOneAndUpdate(
      { _id: req.validatedParams.choreId, houseId: req.house._id },
      { $set: update },
      { returnDocument: 'after' }
    ).populate('rotationOrder', 'name username');

    if (!chore) return res.status(404).json({ message: 'Chore template not found' });
    return res.json(chore);
  })
);

// POST /api/houses/:houseId/chores/:choreId/reassign — admin swaps/reassigns a chore task instance
router.post(
  '/:choreId/reassign',
  authMiddleware,
  requireHouseAdmin('houseId'),
  validate({ params: choreParamsSchema, body: reassignSchema }),
  asyncHandler(async (req, res) => {
    const { taskId, newAssigneeId } = req.validatedBody;
    const memberSet = getMemberSet(req.house);
    if (!memberSet.has(String(newAssigneeId))) {
      return res.status(400).json({ message: 'New assignee must belong to this house' });
    }

    const task = await Task.findOneAndUpdate(
      { _id: taskId, houseId: req.house._id, choreTemplateId: req.validatedParams.choreId },
      { $set: { assignedTo: newAssigneeId, assignees: [newAssigneeId] } },
      { returnDocument: 'after' }
    ).populate('assignees', 'name username').populate('assignedTo', 'name username');

    if (!task) {
      return res.status(404).json({ message: 'Chore task instance not found' });
    }

    await notify([newAssigneeId], {
      houseId: req.house._id,
      actorId: req.user._id,
      type: 'task_assigned',
      title: `Reassigned chore: ${task.title}`,
      link: { route: '/tasks', entityType: 'task', entityId: task._id },
    });

    return res.json(task);
  })
);

// DELETE /api/houses/:houseId/chores/:choreId
router.delete(
  '/:choreId',
  authMiddleware,
  requireHouseMember('houseId'),
  requirePermission('chore:manage'),
  validate({ params: choreParamsSchema }),
  asyncHandler(async (req, res) => {
    const deleted = await ChoreTemplate.findOneAndDelete({
      _id: req.validatedParams.choreId,
      houseId: req.house._id,
    });
    if (!deleted) return res.status(404).json({ message: 'Chore template not found' });
    return res.json({ deleted: true, id: String(deleted._id) });
  })
);

export default router;
