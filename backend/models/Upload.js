import mongoose from 'mongoose';

const uploadSchema = new mongoose.Schema({
  houseId: { type: mongoose.Schema.Types.ObjectId, ref: 'House', default: null },
  communityId: { type: mongoose.Schema.Types.ObjectId, ref: 'Community', default: null },
  uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  originalName: { type: String, required: true, trim: true, maxlength: 255 },
  storageKey: { type: String, required: true, unique: true },
  driver: { type: String, enum: ['local', 's3', 'cloudinary'], default: 'local' },
  mimeType: { type: String, required: true },
  sizeBytes: { type: Number, required: true, min: 1 },
}, { timestamps: true });

uploadSchema.index({ houseId: 1, createdAt: -1 });

export default mongoose.model('Upload', uploadSchema);
