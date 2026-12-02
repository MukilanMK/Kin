import mongoose from 'mongoose';

const houseSplitSchema = new mongoose.Schema({
  houseId: { type: mongoose.Schema.Types.ObjectId, ref: 'House', required: true },
  amountMinor: { type: Number, required: true, min: 0 },
  residentCount: { type: Number, default: 1, min: 0 },
}, { _id: false });

const colonyExpenseSchema = new mongoose.Schema({
  communityId: { type: mongoose.Schema.Types.ObjectId, ref: 'Community', required: true },
  title: { type: String, required: true, trim: true, maxlength: 160 },
  amountMinor: { type: Number, required: true, min: 1 },
  currency: { type: String, default: 'INR', uppercase: true, trim: true },
  fxRate: { type: Number, default: 1, min: 0 },
  baseAmountMinor: { type: Number, required: true, min: 1 },
  paidByHouseId: { type: mongoose.Schema.Types.ObjectId, ref: 'House', required: true },
  splitType: { type: String, enum: ['equal', 'residents', 'custom'], default: 'equal' },
  houseSplits: [houseSplitSchema],
  category: { type: String, default: 'maintenance', trim: true, lowercase: true, maxlength: 60 },
  date: { type: Date, default: Date.now },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  deletedAt: { type: Date, default: null },
}, { timestamps: true });

colonyExpenseSchema.index({ communityId: 1, deletedAt: 1, date: -1 });

export default mongoose.model('ColonyExpense', colonyExpenseSchema);
