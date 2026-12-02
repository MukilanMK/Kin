import mongoose from 'mongoose';

const maintenanceLogSchema = new mongoose.Schema({
  houseId: { type: mongoose.Schema.Types.ObjectId, ref: 'House', required: true },
  reportedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  issue: { type: String, required: true, trim: true, maxlength: 200 },
  date: { type: Date, default: Date.now },
  status: { type: String, enum: ['reported', 'scheduled', 'fixed'], default: 'reported' },
  costMinor: { type: Number, default: 0, min: 0 },
  currency: { type: String, default: 'INR', uppercase: true, trim: true },
  expenseId: { type: mongoose.Schema.Types.ObjectId, ref: 'Expense', default: null },
  vendorId: { type: mongoose.Schema.Types.ObjectId, ref: 'VendorContact', default: null },
  photos: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Upload' }],
  notes: { type: String, default: '', trim: true, maxlength: 1500 },
}, { timestamps: true });

maintenanceLogSchema.index({ houseId: 1, status: 1, date: -1 });

export default mongoose.model('MaintenanceLog', maintenanceLogSchema);
