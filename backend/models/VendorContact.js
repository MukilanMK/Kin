import mongoose from 'mongoose';

const vendorContactSchema = new mongoose.Schema({
  houseId: { type: mongoose.Schema.Types.ObjectId, ref: 'House', required: true },
  addedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  name: { type: String, required: true, trim: true, maxlength: 120 },
  trade: { type: String, required: true, trim: true, maxlength: 80 },
  phone: { type: String, required: true, trim: true, maxlength: 40 },
  notes: { type: String, default: '', trim: true, maxlength: 500 },
}, { timestamps: true });

vendorContactSchema.index({ houseId: 1, trade: 1 });

export default mongoose.model('VendorContact', vendorContactSchema);
