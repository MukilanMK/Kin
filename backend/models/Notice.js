import mongoose from 'mongoose';

const noticeSchema = new mongoose.Schema({
  houseId: { type: mongoose.Schema.Types.ObjectId, ref: 'House', required: true },
  authorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  title: { type: String, required: true, trim: true, maxlength: 160 },
  body: { type: String, required: true, trim: true, maxlength: 3000 },
  attachmentUploadId: { type: mongoose.Schema.Types.ObjectId, ref: 'Upload', default: null },
  pinned: { type: Boolean, default: false },
  pinnedAt: { type: Date, default: null },
  pinnedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
}, { timestamps: true });

noticeSchema.index({ houseId: 1, pinned: -1, createdAt: -1, _id: -1 });

export default mongoose.model('Notice', noticeSchema);
