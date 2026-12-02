import mongoose from 'mongoose';

const skipHistorySchema = new mongoose.Schema({
  skippedUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  reason: { type: String, default: 'away', maxlength: 80 },
  date: { type: Date, default: Date.now },
}, { _id: false });

const choreTemplateSchema = new mongoose.Schema({
  houseId: { type: mongoose.Schema.Types.ObjectId, ref: 'House', required: true },
  name: { type: String, required: true, trim: true, maxlength: 140 },
  description: { type: String, default: '', trim: true, maxlength: 500 },
  frequency: {
    type: String,
    enum: ['daily', 'weekly', 'custom'],
    default: 'weekly',
  },
  intervalDays: { type: Number, default: 7, min: 1, max: 365 },
  priority: { type: String, enum: ['low', 'medium', 'high', 'urgent'], default: 'medium' },
  rotationOrder: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true }],
  currentIndex: { type: Number, default: 0, min: 0 },
  startDate: { type: Date, default: Date.now },
  nextRunDate: { type: Date, required: true },
  active: { type: Boolean, default: true },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  skipHistory: [skipHistorySchema],
}, { timestamps: true });

choreTemplateSchema.index({ houseId: 1, active: 1, nextRunDate: 1 });

export default mongoose.model('ChoreTemplate', choreTemplateSchema);
