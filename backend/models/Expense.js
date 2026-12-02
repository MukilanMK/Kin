import mongoose from 'mongoose';

const expenseSplitSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  amountMinor: { type: Number, required: true, min: 0 },
  shareValue: { type: Number, default: 1 },
}, { _id: false });

const editHistorySchema = new mongoose.Schema({
  editedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  editedAt: { type: Date, default: Date.now },
  changes: { type: mongoose.Schema.Types.Mixed, default: {} },
}, { _id: false });

const expenseSchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true, maxlength: 160 },
  // Legacy major-unit field kept in sync for backward compatibility
  amount: { type: Number, required: true, min: 0 },
  // Phase 2 minor-unit fields
  amountMinor: { type: Number, default: null, min: 0 },
  currency: { type: String, default: 'INR', uppercase: true, trim: true },
  fxRate: { type: Number, default: 1, min: 0 },
  baseAmountMinor: { type: Number, default: null, min: 0 },
  splitType: {
    type: String,
    enum: ['equal', 'percentage', 'custom', 'shares'],
    default: 'equal',
  },
  splits: [expenseSplitSchema],
  paidBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  houseId: { type: mongoose.Schema.Types.ObjectId, ref: 'House', index: true, required: false },
  communityId: { type: mongoose.Schema.Types.ObjectId, ref: 'Community', index: true, required: false },
  category: { type: String, default: 'other', trim: true, lowercase: true, maxlength: 60 },
  date: { type: Date, default: Date.now },
  receipts: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Upload' }],
  deletedAt: { type: Date, default: null },
  deletedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  editHistory: [editHistorySchema],
}, { timestamps: true });

expenseSchema.index({ houseId: 1, deletedAt: 1, date: -1 });
expenseSchema.index({ houseId: 1, category: 1, date: -1 });

export default mongoose.model('Expense', expenseSchema);
