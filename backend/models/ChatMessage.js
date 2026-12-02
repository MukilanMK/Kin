import mongoose from 'mongoose';

const chatMessageSchema = new mongoose.Schema({
  houseId: { type: mongoose.Schema.Types.ObjectId, ref: 'House', required: true },
  authorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  body: { type: String, required: true, trim: true, minlength: 1, maxlength: 2000 },
  mentions: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
  replyToId: { type: mongoose.Schema.Types.ObjectId, ref: 'ChatMessage', default: null },
  deletedAt: { type: Date, default: null },
  deletedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
}, { timestamps: true });

chatMessageSchema.index({ houseId: 1, createdAt: -1, _id: -1 });

export default mongoose.model('ChatMessage', chatMessageSchema);
