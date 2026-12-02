import mongoose from 'mongoose';

const expenseSchema = new mongoose.Schema({
  title: { type: String, required: true },
  amount: { type: Number, required: true },
  paidBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  houseId: { type: mongoose.Schema.Types.ObjectId, ref: 'House', index: true, required: false },
  communityId: { type: mongoose.Schema.Types.ObjectId, ref: 'Community', index: true, required: false },
  category: { type: String, default: 'other' },
  date: { type: Date, default: Date.now }
});

export default mongoose.model('Expense', expenseSchema);
