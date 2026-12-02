import mongoose from 'mongoose';

const houseSchema = new mongoose.Schema({
  houseName: { type: String, required: true },
  address: { type: String, required: true },
  uniqueCode: { type: String, required: true, unique: true },
  adminId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  communityId: { type: mongoose.Schema.Types.ObjectId, ref: 'Community', default: null },
  members: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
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
