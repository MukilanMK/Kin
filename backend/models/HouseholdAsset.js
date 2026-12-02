import mongoose from 'mongoose';

const householdAssetSchema = new mongoose.Schema({
  houseId: { type: mongoose.Schema.Types.ObjectId, ref: 'House', required: true },
  addedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  name: { type: String, required: true, trim: true, maxlength: 140 },
  category: { type: String, default: 'appliance', trim: true, lowercase: true, maxlength: 60 },
  room: { type: String, default: 'common', trim: true, lowercase: true, maxlength: 60 },
  purchaseDate: { type: Date, default: null },
  priceMinor: { type: Number, default: 0, min: 0 },
  currency: { type: String, default: 'INR', uppercase: true, trim: true },
  serialNumber: { type: String, default: '', trim: true, maxlength: 100 },
  photoUploadId: { type: mongoose.Schema.Types.ObjectId, ref: 'Upload', default: null },
  billUploadId: { type: mongoose.Schema.Types.ObjectId, ref: 'Upload', default: null },
  documentId: { type: mongoose.Schema.Types.ObjectId, ref: 'HouseDocument', default: null },
  warrantyExpiry: { type: Date, default: null },
}, { timestamps: true });

householdAssetSchema.index({ houseId: 1, room: 1, category: 1 });
householdAssetSchema.index({ houseId: 1, warrantyExpiry: 1 });

export default mongoose.model('HouseholdAsset', householdAssetSchema);
