import mongoose from 'mongoose';

const houseSchema = new mongoose.Schema({
  houseName: { type: String, required: true },
  address: { type: String, required: true },
  uniqueCode: { type: String, required: true, unique: true },
  adminId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  communityId: { type: mongoose.Schema.Types.ObjectId, ref: 'Community', default: null },
  baseCurrency: { type: String, default: 'INR', uppercase: true, trim: true },
  requireInviteApproval: { type: Boolean, default: false },
  requireSettlementConfirmation: { type: Boolean, default: false },
  // 'none' means expenses default to "no split" (household spend, no debts).
  // Existing houses keep 'equal' via the default value.
  defaultSplitType: { type: String, enum: ['equal', 'none'], default: 'equal' },
  expenseCategories: {
    type: [String],
    default: ['rent', 'groceries', 'utilities', 'maintenance', 'internet', 'other'],
  },
  taskLabels: {
    type: [{
      name: { type: String, required: true, trim: true, maxlength: 40 },
      color: { type: String, default: 'accent', enum: ['accent', 'success', 'warning', 'danger', 'neutral'] },
    }],
    default: [
      { name: 'cleaning', color: 'accent' },
      { name: 'kitchen', color: 'warning' },
      { name: 'errands', color: 'success' },
      { name: 'repairs', color: 'danger' },
    ],
  },
  taskReminderLeadHours: { type: Number, default: 24, min: 1, max: 168 },
  members: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
  memberRoles: [{
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    role: { type: String, enum: ['admin', 'member', 'guest'], default: 'member' },
  }],
  pendingMembers: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
  tasks: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Task' }],
  expenses: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Expense' }],
  pantry: [{ type: mongoose.Schema.Types.ObjectId, ref: 'InventoryItem' }],
  groceryList: [{
      name: { type: String, required: true },
      quantity: { type: Number, default: 1 },
      addedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      createdAt: { type: Date, default: Date.now }
  }],
  stickyNotes: [{
      message: { type: String, required: true },
      author: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      createdAt: { type: Date, default: Date.now }
  }],
  calendarEvents: [{
      date: { type: String, required: true }, // Format: YYYY-MM-DD
      title: { type: String, required: true },
      type: { type: String, enum: ['reminder', 'memory'], required: true },
      author: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      createdAt: { type: Date, default: Date.now }
  }],
  standingChores: [{
      title: { type: String, required: true },
      frequency: { type: String, required: true },
      createdAt: { type: Date, default: Date.now }
  }],
  recurringBills: [{
      title: { type: String, required: true },
      dueDate: { type: String, required: true },
      createdAt: { type: Date, default: Date.now }
  }]
}, { timestamps: true });

export default mongoose.model('House', houseSchema);
