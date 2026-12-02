import mongoose from 'mongoose';

const houseDocumentSchema = new mongoose.Schema({
  houseId: { type: mongoose.Schema.Types.ObjectId, ref: 'House', required: true },
  uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  title: { type: String, required: true, trim: true, maxlength: 160 },
  category: {
    type: String,
    enum: ['rent_agreement', 'warranty', 'manual', 'id_doc', 'insurance', 'other'],
    default: 'other',
  },
  tags: [{ type: String, trim: true, maxlength: 40 }],
  expiryDate: { type: Date, default: null },
  notes: { type: String, default: '', trim: true, maxlength: 1000 },
  visibility: { type: String, enum: ['all', 'admins'], default: 'all' },
  uploadId: { type: mongoose.Schema.Types.ObjectId, ref: 'Upload', required: true },
}, { timestamps: true });

houseDocumentSchema.index({ houseId: 1, visibility: 1, createdAt: -1 });
houseDocumentSchema.index({ houseId: 1, expiryDate: 1 });

export default mongoose.model('HouseDocument', houseDocumentSchema);
