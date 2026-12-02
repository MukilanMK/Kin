import mongoose from 'mongoose';
import { COMMENT_ENTITY_TYPES } from './Comment.js';

const reactionSchema = new mongoose.Schema({
  entityType: { type: String, enum: COMMENT_ENTITY_TYPES, required: true },
  entityId: { type: String, required: true, trim: true, maxlength: 80 },
  houseId: { type: mongoose.Schema.Types.ObjectId, ref: 'House', default: null },
  communityId: { type: mongoose.Schema.Types.ObjectId, ref: 'Community', default: null },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  emoji: { type: String, required: true, trim: true, minlength: 1, maxlength: 16 },
}, { timestamps: true });

reactionSchema.index(
  { houseId: 1, communityId: 1, entityType: 1, entityId: 1, userId: 1, emoji: 1 },
  { unique: true }
);

export default mongoose.model('Reaction', reactionSchema);
