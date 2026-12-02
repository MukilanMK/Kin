import mongoose from 'mongoose';

const serviceReminderSchema = new mongoose.Schema({
  houseId: { type: mongoose.Schema.Types.ObjectId, ref: 'House', required: true },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  title: { type: String, required: true, trim: true, maxlength: 140 },
  intervalDays: { type: Number, default: 180, min: 1, max: 1825 },
  nextDueDate: { type: Date, required: true },
  lastServicedAt: { type: Date, default: null },
  vendorId: { type: mongoose.Schema.Types.ObjectId, ref: 'VendorContact', default: null },
  active: { type: Boolean, default: true },
}, { timestamps: true });

serviceReminderSchema.index({ houseId: 1, active: 1, nextDueDate: 1 });

export default mongoose.model('ServiceReminder', serviceReminderSchema);
