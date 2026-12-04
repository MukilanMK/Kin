import mongoose from 'mongoose';

const billInstanceSchema = new mongoose.Schema({
  dueDate: { type: Date, required: true },
  amountMinor: { type: Number, default: null, min: 0 },
  status: { type: String, enum: ['upcoming', 'paid'], default: 'upcoming' },
  paidAt: { type: Date, default: null },
  paidBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  expenseId: { type: mongoose.Schema.Types.ObjectId, ref: 'Expense', default: null },
});

const recurringBillSchema = new mongoose.Schema({
  houseId: { type: mongoose.Schema.Types.ObjectId, ref: 'House', required: true },
  name: { type: String, required: true, trim: true, maxlength: 120 },
  amountMinor: { type: Number, default: 0, min: 0 },
  isVariable: { type: Boolean, default: false },
  currency: { type: String, default: 'INR', uppercase: true, trim: true },
  category: { type: String, default: 'utilities', trim: true, lowercase: true },
  frequency: {
    type: String,
    enum: ['weekly', 'monthly', 'yearly', 'custom'],
    default: 'monthly',
  },
  intervalDays: { type: Number, default: 30, min: 1, max: 365 },
  nextDueDate: { type: Date, required: true },
  splitType: {
    type: String,
    enum: ['equal', 'percentage', 'custom', 'shares', 'none'],
    default: 'equal',
  },
  participants: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
  payerRotation: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
  rotationIndex: { type: Number, default: 0, min: 0 },
  active: { type: Boolean, default: true },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  instances: [billInstanceSchema],
}, { timestamps: true });

recurringBillSchema.index({ houseId: 1, active: 1, nextDueDate: 1 });

export default mongoose.model('RecurringBill', recurringBillSchema);
