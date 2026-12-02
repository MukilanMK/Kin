import mongoose from 'mongoose';

const meterReadingSchema = new mongoose.Schema({
  value: { type: Number, required: true, min: 0 },
  date: { type: Date, default: Date.now },
  photoUploadId: { type: mongoose.Schema.Types.ObjectId, ref: 'Upload', default: null },
  recordedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  note: { type: String, default: '', trim: true, maxlength: 200 },
}, { timestamps: true });

const utilityMeterSchema = new mongoose.Schema({
  houseId: { type: mongoose.Schema.Types.ObjectId, ref: 'House', required: true },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  name: { type: String, required: true, trim: true, maxlength: 120 },
  type: { type: String, enum: ['electricity', 'water', 'gas', 'other'], default: 'electricity' },
  unit: { type: String, default: 'kWh', trim: true, maxlength: 24 },
  rateMinorPerUnit: { type: Number, default: 0, min: 0 },
  currency: { type: String, default: 'INR', uppercase: true, trim: true },
  readings: [meterReadingSchema],
}, { timestamps: true });

utilityMeterSchema.index({ houseId: 1, type: 1 });

export default mongoose.model('UtilityMeter', utilityMeterSchema);
