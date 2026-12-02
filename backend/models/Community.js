import mongoose from 'mongoose';

const communitySchema = new mongoose.Schema({
  communityName: { type: String, required: true },
  address: { type: String, required: true },
  uniqueCode: { type: String, required: true, unique: true },
  adminId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  houses: [{ type: mongoose.Schema.Types.ObjectId, ref: 'House' }],
  pendingHouses: [{ type: mongoose.Schema.Types.ObjectId, ref: 'House' }],
  announcements: [{
    title: String,
    message: String,
    postedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    date: { type: Date, default: Date.now }
  }],
  tasks: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Task' }],
  expenses: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Expense' }]
}, { timestamps: true });

export default mongoose.model('Community', communitySchema);
