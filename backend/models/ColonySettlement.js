import mongoose from 'mongoose';

const colonySettlementSchema = new mongoose.Schema({
  communityId: { type: mongoose.Schema.Types.ObjectId, ref: 'Community', required: true },
  payerHouseId: { type: mongoose.Schema.Types.ObjectId, ref: 'House', required: true },
  receiverHouseId: { type: mongoose.Schema.Types.ObjectId, ref: 'House', required: true },
  amountMinor: { type: Number, required: true, min: 1 },
  currency: { type: String, default: 'INR', uppercase: true, trim: true },
  date: { type: Date, default: Date.now },
  note: { type: String, default: '', trim: true, maxlength: 240 },
  recordedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
}, { timestamps: true });

colonySettlementSchema.index({ communityId: 1, date: -1 });

export default mongoose.model('ColonySettlement', colonySettlementSchema);
