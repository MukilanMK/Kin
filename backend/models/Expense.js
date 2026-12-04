import mongoose from 'mongoose';

const expenseSplitSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  amountMinor: { type: Number, required: true, min: 0 },
  shareValue: { type: Number, default: 1 },
}, { _id: false });

const paymentSchema = new mongoose.Schema({
  userId:      { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  amountMinor: { type: Number, required: true, min: 1 },
  note:        { type: String, default: '', trim: true, maxlength: 240 },
  paidAt:      { type: Date, default: Date.now },
}, { timestamps: true });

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
    // 'none' = household expense: no debts, excluded from balances & settle-up
    enum: ['equal', 'percentage', 'custom', 'shares', 'none'],
    default: 'equal',
  },
  splits: [expenseSplitSchema],
  // payments[] replaces single paidBy for multi-payer support.
  // paidBy is kept as a derived field (largest payer) for backward compat.
  payments: [paymentSchema],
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

// ── Virtual helpers ────────────────────────────────────────────────────────────

/**
 * Sum of all recorded payment amounts (in the expense's own currency).
 * Uses baseAmountMinor conversion equivalent when fxRate is not 1.
 */
expenseSchema.virtual('paidMinor').get(function () {
  if (!this.payments || this.payments.length === 0) {
    // Fallback: if paidBy set and no payments array, treat as fully paid
    return this.baseAmountMinor ?? 0;
  }
  return this.payments.reduce((sum, p) => sum + (p.amountMinor || 0), 0);
});

expenseSchema.virtual('remainingMinor').get(function () {
  const total = this.baseAmountMinor ?? 0;
  return Math.max(0, total - this.paidMinor);
});

/**
 * 'paid'    — total payments === expense total (or no payments array: legacy)
 * 'partial' — total payments < expense total
 * 'unpaid'  — no payments recorded at all
 */
expenseSchema.virtual('paymentStatus').get(function () {
  if (!this.payments || this.payments.length === 0) {
    // Legacy expense without payments array → treat as paid (paidBy was set)
    return this.paidBy ? 'paid' : 'unpaid';
  }
  const total = this.baseAmountMinor ?? 0;
  const paid = this.paidMinor;
  if (paid <= 0) return 'unpaid';
  if (paid >= total) return 'paid';
  return 'partial';
});

/**
 * Derive paidBy from largest payment for backward compat.
 * Call this before saving whenever payments changes.
 */
expenseSchema.methods.syncPaidBy = function () {
  if (!this.payments || this.payments.length === 0) return;
  const largest = this.payments.reduce(
    (max, p) => (p.amountMinor > max.amountMinor ? p : max),
    this.payments[0]
  );
  this.paidBy = largest.userId;
};

export default mongoose.model('Expense', expenseSchema);
