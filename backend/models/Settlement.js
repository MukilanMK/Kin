import mongoose from 'mongoose';

const settlementSchema = new mongoose.Schema({
  houseId: { type: mongoose.Schema.Types.ObjectId, ref: 'House', required: true },
  payerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  receiverId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  amountMinor: { type: Number, required: true, min: 1 },
  currency: { type: String, default: 'INR', uppercase: true, trim: true },
  date: { type: Date, default: Date.now },
  note: { type: String, default: '', trim: true, maxlength: 240 },
  status: { type: String, enum: ['pending', 'confirmed'], default: 'confirmed' },
  confirmedAt: { type: Date, default: null },
  confirmedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
}, { timestamps: true });

settlementSchema.index({ houseId: 1, date: -1, createdAt: -1 });

export default mongoose.model('Settlement', settlementSchema);
