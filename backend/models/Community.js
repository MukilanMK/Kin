import mongoose from 'mongoose';

const communitySchema = new mongoose.Schema({
  communityName: { type: String, required: true },
  address: { type: String, required: true },
  uniqueCode: { type: String, required: true, unique: true },
  adminId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  baseCurrency: { type: String, default: 'INR', uppercase: true, trim: true },
  houses: [{ type: mongoose.Schema.Types.ObjectId, ref: 'House' }],
  houseReps: [{
    houseId: { type: mongoose.Schema.Types.ObjectId, ref: 'House', required: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  }],
  pendingHouses: [{ type: mongoose.Schema.Types.ObjectId, ref: 'House' }],
  announcements: [{
    title: String,
    message: String,
    postedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    pinned: { type: Boolean, default: false },
    attachmentUploadId: { type: mongoose.Schema.Types.ObjectId, ref: 'Upload', default: null },
    date: { type: Date, default: Date.now }
  }],
  tasks: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Task' }],
  expenses: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Expense' }]
}, { timestamps: true });

export default mongoose.model('Community', communitySchema);
