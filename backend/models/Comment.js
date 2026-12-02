import mongoose from 'mongoose';

export const COMMENT_ENTITY_TYPES = [
  'task',
  'expense',
  'notice',
  'event',
  'document',
  'maintenance',
  'announcement',
  'complaint',
];

const commentSchema = new mongoose.Schema({
  entityType: { type: String, enum: COMMENT_ENTITY_TYPES, required: true },
  entityId: { type: String, required: true, trim: true, maxlength: 80 },
  houseId: { type: mongoose.Schema.Types.ObjectId, ref: 'House', default: null },
  communityId: { type: mongoose.Schema.Types.ObjectId, ref: 'Community', default: null },
  authorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  body: { type: String, required: true, trim: true, minlength: 1, maxlength: 2000 },
  mentions: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
}, { timestamps: true });

commentSchema.index({ houseId: 1, entityType: 1, entityId: 1, createdAt: 1 });
commentSchema.index({ communityId: 1, entityType: 1, entityId: 1, createdAt: 1 });

export default mongoose.model('Comment', commentSchema);
