import express from 'express';
import { z } from 'zod';
import authMiddleware from '../middleware/authMiddleware.js';
import { requireHouseMember, requirePermission } from '../middleware/houseAccess.js';
import { validate, objectIdSchema } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { parsePagination, buildPaginatedResult } from '../utils/pagination.js';
import { isTaskDone, normalizePriority, normalizeStatus } from '../config/gamification.js';
import { suggestFairAssignee } from '../utils/fairAssignment.js';
import { computeLeaderboard } from '../utils/leaderboard.js';
import { notify } from '../services/notificationService.js';
import activityService from '../services/activityService.js';
import Task from '../models/Task.js';
import House from '../models/House.js';
import Upload from '../models/Upload.js';
import User from '../models/User.js';

const router = express.Router({ mergeParams: true });

const subtaskInputSchema = z.object({
  _id: objectIdSchema.optional(),
  title: z.string().trim().min(1).max(160),
  done: z.boolean().optional().default(false),
});

const createTaskSchema = z.object({
  title: z.string().trim().min(1).max(180),
  description: z.string().trim().max(2000).optional().default(''),
  priority: z.enum(['low', 'medium', 'high', 'urgent']).optional().default('medium'),
  labels: z.array(z.string().trim().min(1).max(40)).max(10).optional().default([]),
  assignees: z.array(objectIdSchema).max(20).optional().default([]),
  dueAt: z.string().refine((v) => !Number.isNaN(new Date(v).getTime()), 'Invalid due date').nullable().optional(),
  subtasks: z.array(subtaskInputSchema).max(30).optional().default([]),
  requirePhotoProof: z.boolean().optional().default(false),
});

const updateTaskSchema = z.object({
  title: z.string().trim().min(1).max(180).optional(),
  description: z.string().trim().max(2000).optional(),
  status: z.enum(['todo', 'in_progress', 'done']).optional(),
  priority: z.enum(['low', 'medium', 'high', 'urgent']).optional(),
  labels: z.array(z.string().trim().min(1).max(40)).max(10).optional(),
  assignees: z.array(objectIdSchema).max(20).optional(),
  dueAt: z.string().refine((v) => !Number.isNaN(new Date(v).getTime()), 'Invalid due date').nullable().optional(),
  subtasks: z.array(subtaskInputSchema).max(30).optional(),
  requirePhotoProof: z.boolean().optional(),
  proofUploadId: objectIdSchema.nullable().optional(),
});

const labelsBodySchema = z.object({
  labels: z.array(z.object({
    name: z.string().trim().min(1).max(40),
    color: z.enum(['accent', 'success', 'warning', 'danger', 'neutral']).default('accent'),
  })).max(20),
});

const taskParamsSchema = z.object({
  houseId: objectIdSchema,
  taskId: objectIdSchema,
});

function getMemberSet(house) {
  return new Set([
    String(house.adminId),
    ...(house.members || []).map((m) => String(m._id || m)),
  ]);
}

// GET /api/houses/:houseId/tasks
router.get(
  '/',
  authMiddleware,
  requireHouseMember('houseId'),
  asyncHandler(async (req, res) => {
    const { limit, cursorFilter } = parsePagination(req.query, { defaultLimit: 30, maxLimit: 100 });
    const baseFilter = { houseId: req.house._id };

    if (typeof req.query.status === 'string' && req.query.status.trim()) {
      const s = req.query.status.trim();
      if (s === 'todo') baseFilter.status = { $in: ['todo', 'Pending'] };
      else if (s === 'in_progress') baseFilter.status = { $in: ['in_progress', 'In-Progress'] };
      else if (s === 'done') baseFilter.status = { $in: ['done', 'Done'] };
    }
    if (typeof req.query.priority === 'string' && req.query.priority.trim()) {
      baseFilter.priority = req.query.priority.trim().toLowerCase();
    }
    if (typeof req.query.label === 'string' && req.query.label.trim()) {
      baseFilter.labels = req.query.label.trim();
    }
    if (typeof req.query.assignee === 'string' && req.query.assignee.trim()) {
      baseFilter.$or = [
        { assignees: req.query.assignee.trim() },
        { assignedTo: req.query.assignee.trim() },
      ];
    }

    const filter = cursorFilter ? { $and: [baseFilter, cursorFilter] } : baseFilter;
    const docs = await Task.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .limit(limit + 1)
      .populate('assignees', 'name username')
      .populate('assignedTo', 'name username')
      .populate('completedBy', 'name username')
      .populate('proofUploadId', '_id originalName mimeType')
      .lean();

    const normalized = docs.map((t) => ({
      ...t,
      status: normalizeStatus(t.status),
      priority: normalizePriority(t.priority),
    }));

    const paged = buildPaginatedResult(normalized, limit);
    res.json({
      ...paged,
      taskLabels: req.house.taskLabels || [],
      taskReminderLeadHours: req.house.taskReminderLeadHours || 24,
    });
  })
);

// GET /api/houses/:houseId/tasks/suggest-assignee
router.get(
  '/suggest-assignee',
  authMiddleware,
  requireHouseMember('houseId'),
  asyncHandler(async (req, res) => {
    const house = await House.findById(req.house._id)
      .populate('members', 'name username awayPeriods')
      .lean();
    const tasks = await Task.find({ houseId: req.house._id })
      .select('status priority assignedTo assignees createdAt completedAt updatedAt')
      .lean();

    const result = suggestFairAssignee({
      members: house.members || [],
      tasks,
      now: new Date(),
    });
    res.json(result);
  })
);

// GET /api/houses/:houseId/tasks/leaderboard
router.get(
  '/leaderboard',
  authMiddleware,
  requireHouseMember('houseId'),
  asyncHandler(async (req, res) => {
    const house = await House.findById(req.house._id)
      .populate('members', 'name username')
      .lean();
    const tasks = await Task.find({ houseId: req.house._id })
      .select('status priority dueAt assignedTo assignees completedBy completedAt updatedAt')
      .lean();

    const result = computeLeaderboard({
      members: house.members || [],
      tasks,
      now: new Date(),
    });
    res.json(result);
  })
);

// PATCH /api/houses/:houseId/tasks/labels
router.patch(
  '/labels',
  authMiddleware,
  requireHouseMember('houseId'),
  requirePermission('task:update'),
  validate({ body: labelsBodySchema }),
  asyncHandler(async (req, res) => {
    const updated = await House.findByIdAndUpdate(
      req.house._id,
      { $set: { taskLabels: req.validatedBody.labels } },
      { returnDocument: 'after' }
    ).select('taskLabels').lean();

    res.json({ taskLabels: updated.taskLabels });
  })
);

// POST /api/houses/:houseId/tasks
router.post(
  '/',
  authMiddleware,
  requireHouseMember('houseId'),
  requirePermission('task:create'),
  validate({ body: createTaskSchema }),
  asyncHandler(async (req, res) => {
    const body = req.validatedBody;
    const memberSet = getMemberSet(req.house);

    for (const uid of body.assignees) {
      if (!memberSet.has(String(uid))) {
        return res.status(400).json({ message: 'All assignees must belong to this house' });
      }
    }

    const task = await Task.create({
      title: body.title,
      description: body.description,
      status: 'todo',
      priority: body.priority,
      labels: body.labels,
      assignees: body.assignees,
      assignedTo: body.assignees[0] || null,
      dueAt: body.dueAt ? new Date(body.dueAt) : null,
      subtasks: body.subtasks,
      requirePhotoProof: body.requirePhotoProof,
      createdBy: req.user._id,
      houseId: req.house._id,
    });

    await House.findByIdAndUpdate(req.house._id, { $addToSet: { tasks: task._id } });

    const populated = await Task.findById(task._id)
      .populate('assignees', 'name username')
      .populate('assignedTo', 'name username')
      .lean();

    const actor = await User.findById(req.user._id).select('name').lean();
    if (body.assignees.length > 0) {
      await notify(body.assignees, {
        houseId: req.house._id,
        actorId: req.user._id,
        type: 'task_assigned',
        title: `${actor?.name || 'Someone'} assigned you "${body.title}"`,
        body: body.dueAt ? `Due ${new Date(body.dueAt).toLocaleString()}` : `Priority: ${body.priority}`,
        link: { route: '/tasks', entityType: 'task', entityId: task._id },
      });
    }

    await activityService.log(
      req.house._id,
      req.user._id,
      'task_created',
      { entityType: 'task', entityId: task._id, label: body.title },
      `${actor?.name || 'Someone'} created task "${body.title}"`
    );

    return res.status(201).json(populated);
  })
);

// PATCH /api/houses/:houseId/tasks/:taskId
router.patch(
  '/:taskId',
  authMiddleware,
  requireHouseMember('houseId'),
  requirePermission('task:update'),
  validate({ params: taskParamsSchema, body: updateTaskSchema }),
  asyncHandler(async (req, res) => {
    const body = req.validatedBody;
    const task = await Task.findOne({ _id: req.validatedParams.taskId, houseId: req.house._id });
    if (!task) {
      return res.status(404).json({ message: 'Task not found' });
    }

    const memberSet = getMemberSet(req.house);
    if (body.assignees) {
      for (const uid of body.assignees) {
        if (!memberSet.has(String(uid))) {
          return res.status(400).json({ message: 'All assignees must belong to this house' });
        }
      }
    }

    let nextProofId = task.proofUploadId;
    if (body.proofUploadId !== undefined) {
      if (body.proofUploadId === null) {
        nextProofId = null;
      } else {
        const upload = await Upload.findOne({ _id: body.proofUploadId, houseId: req.house._id }).lean();
        if (!upload) {
          return res.status(400).json({ message: 'Photo proof upload does not belong to this house' });
        }
        nextProofId = upload._id;
      }
    }

    const nextRequireProof = body.requirePhotoProof !== undefined
      ? body.requirePhotoProof
      : Boolean(task.requirePhotoProof);

    const prevDone = isTaskDone(task);
    const nextDone = body.status ? body.status === 'done' : prevDone;

    if (nextDone && nextRequireProof && !nextProofId) {
      return res.status(400).json({ message: 'Photo proof is required before completing this task' });
    }

    const prevAssignees = new Set([
      ...(task.assignees || []).map(String),
      ...(task.assignedTo ? [String(task.assignedTo)] : []),
    ]);

    if (body.title !== undefined) task.title = body.title;
    if (body.description !== undefined) task.description = body.description;
    if (body.status !== undefined) task.status = body.status;
    if (body.priority !== undefined) task.priority = body.priority;
    if (body.labels !== undefined) task.labels = body.labels;
    if (body.dueAt !== undefined) task.dueAt = body.dueAt ? new Date(body.dueAt) : null;
    if (body.subtasks !== undefined) task.subtasks = body.subtasks;
    if (body.requirePhotoProof !== undefined) task.requirePhotoProof = body.requirePhotoProof;
    task.proofUploadId = nextProofId;

    if (body.assignees !== undefined) {
      task.assignees = body.assignees;
      task.assignedTo = body.assignees[0] || null;
    }

    if (!prevDone && nextDone) {
      task.completedAt = new Date();
      task.completedBy = req.user._id;
    } else if (prevDone && !nextDone) {
      task.completedAt = null;
      task.completedBy = null;
    }

    await task.save();

    const populated = await Task.findById(task._id)
      .populate('assignees', 'name username')
      .populate('assignedTo', 'name username')
      .populate('completedBy', 'name username')
      .populate('proofUploadId', '_id originalName mimeType')
      .lean();

    const actor = await User.findById(req.user._id).select('name').lean();

    if (body.assignees) {
      const newlyAdded = body.assignees.filter((id) => !prevAssignees.has(String(id)));
      if (newlyAdded.length > 0) {
        await notify(newlyAdded, {
          houseId: req.house._id,
          actorId: req.user._id,
          type: 'task_assigned',
          title: `${actor?.name || 'Someone'} assigned you "${task.title}"`,
          link: { route: '/tasks', entityType: 'task', entityId: task._id },
        });
      }
    }

    if (!prevDone && nextDone) {
      await activityService.log(
        req.house._id,
        req.user._id,
        'task_completed',
        { entityType: 'task', entityId: task._id, label: task.title },
        `${actor?.name || 'Someone'} completed "${task.title}"`
      );
    }

    return res.json({
      ...populated,
      status: normalizeStatus(populated.status),
      priority: normalizePriority(populated.priority),
    });
  })
);

// DELETE /api/houses/:houseId/tasks/:taskId
router.delete(
  '/:taskId',
  authMiddleware,
  requireHouseMember('houseId'),
  requirePermission('task:update'),
  validate({ params: taskParamsSchema }),
  asyncHandler(async (req, res) => {
    const deleted = await Task.findOneAndDelete({
      _id: req.validatedParams.taskId,
      houseId: req.house._id,
    });
    if (!deleted) {
      return res.status(404).json({ message: 'Task not found' });
    }
    await House.findByIdAndUpdate(req.house._id, { $pull: { tasks: deleted._id } });
    return res.json({ deleted: true, id: String(deleted._id) });
  })
);

// POST /api/houses/:houseId/tasks/:taskId/nudge — rate-limited once per 24h per nudger per task
router.post(
  '/:taskId/nudge',
  authMiddleware,
  requireHouseMember('houseId'),
  requirePermission('task:nudge'),
  validate({ params: taskParamsSchema }),
  asyncHandler(async (req, res) => {
    const task = await Task.findOne({ _id: req.validatedParams.taskId, houseId: req.house._id });
    if (!task) {
      return res.status(404).json({ message: 'Task not found' });
    }
    if (isTaskDone(task)) {
      return res.status(400).json({ message: 'Cannot nudge a completed task' });
    }

    const assigneeIds = [
      ...(task.assignees || []).map(String),
      ...(task.assignedTo ? [String(task.assignedTo)] : []),
    ].filter((id) => id !== String(req.user._id));

    if (assigneeIds.length === 0) {
      return res.status(400).json({ message: 'No other assignee to nudge on this task' });
    }

    const now = new Date();
    const leadHours = req.house.taskReminderLeadHours || 24;
    const isDueSoonOrOverdue = task.dueAt && (new Date(task.dueAt).getTime() - now.getTime() <= leadHours * 3600_000);
    if (!isDueSoonOrOverdue) {
      return res.status(400).json({ message: 'You can only nudge tasks that are due soon or overdue' });
    }

    const cutoff = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    const recentNudge = (task.nudgeLog || []).find(
      (n) => String(n.nudgerId) === String(req.user._id) && new Date(n.nudgedAt) > cutoff
    );
    if (recentNudge) {
      return res.status(429).json({ message: 'You already nudged this task in the last 24 hours' });
    }

    task.nudgeLog.push({ nudgerId: req.user._id, nudgedAt: now });
    await task.save();

    const actor = await User.findById(req.user._id).select('name').lean();
    await notify(assigneeIds, {
      houseId: req.house._id,
      actorId: req.user._id,
      type: 'task_nudge',
      title: `${actor?.name || 'Someone'} nudged "${task.title}"`,
      body: 'Gentle reminder — this task is due soon or overdue.',
      link: { route: '/tasks', entityType: 'task', entityId: task._id },
    });

    await activityService.log(
      req.house._id,
      req.user._id,
      'task_nudged',
      { entityType: 'task', entityId: task._id, label: task.title },
      `${actor?.name || 'Someone'} nudged "${task.title}"`
    );

    return res.json({ nudged: true, nudgedAt: now });
  })
);

export default router;
