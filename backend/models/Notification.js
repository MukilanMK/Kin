import mongoose from 'mongoose';

export const NOTIFICATION_TYPES = [
  'task_assigned',
  'task_due_soon',
  'task_overdue',
  'task_nudge',
  'task_comment',
  'expense_added',
  'settlement_recorded',
  'bill_due_soon',
  'budget_warning',
  'member_joined',
  'join_request',
  'role_changed',
  'notice_posted',
  'poll_created',
  'event_invite',
  'event_soon',
  'chat_mention',
  'comment_mention',
  'warranty_expiring',
  'service_due',
  'colony_announcement',
  'colony_poll',
  'colony_event',
  'complaint_update',
  'marketplace_request',
];

const notificationSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  houseId: { type: mongoose.Schema.Types.ObjectId, ref: 'House', default: null },
  type: { type: String, enum: NOTIFICATION_TYPES, required: true },
  title: { type: String, required: true, trim: true, maxlength: 160 },
  body: { type: String, default: '', trim: true, maxlength: 500 },
  link: {
    route: { type: String, default: '/' },
    entityType: { type: String, default: '' },
    entityId: { type: String, default: '' },
  },
  readAt: { type: Date, default: null },
  dedupeKey: { type: String, default: null },
}, { timestamps: true });

notificationSchema.index({ userId: 1, readAt: 1, createdAt: -1 });
notificationSchema.index(
  { userId: 1, dedupeKey: 1 },
  {
    unique: true,
    partialFilterExpression: { dedupeKey: { $type: 'string' } },
  }
);

export default mongoose.model('Notification', notificationSchema);
