import mongoose from 'mongoose';

const houseInviteSchema = new mongoose.Schema({
  houseId: { type: mongoose.Schema.Types.ObjectId, ref: 'House', required: true },
  tokenHash: { type: String, required: true, unique: true },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  label: { type: String, default: '', trim: true, maxlength: 80 },
  expiresAt: { type: Date, required: true },
  maxUses: { type: Number, default: null, min: 1 },
  usedCount: { type: Number, default: 0, min: 0 },
  revokedAt: { type: Date, default: null },
}, { timestamps: true });

houseInviteSchema.index({ houseId: 1, createdAt: -1 });

export default mongoose.model('HouseInvite', houseInviteSchema);
