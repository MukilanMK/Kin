import mongoose from 'mongoose';

const activitySchema = new mongoose.Schema({
  houseId: { type: mongoose.Schema.Types.ObjectId, ref: 'House', required: true },
  actorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  type: { type: String, required: true, trim: true, maxlength: 80 },
  entity: {
    entityType: { type: String, default: '', trim: true, maxlength: 60 },
    entityId: { type: String, default: '', trim: true, maxlength: 80 },
    label: { type: String, default: '', trim: true, maxlength: 160 },
  },
  summary: { type: String, required: true, trim: true, maxlength: 300 },
  meta: { type: mongoose.Schema.Types.Mixed, default: {} },
}, { timestamps: true });

activitySchema.index({ houseId: 1, createdAt: -1, _id: -1 });

export default mongoose.model('Activity', activitySchema);
