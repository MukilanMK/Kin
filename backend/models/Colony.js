import mongoose from 'mongoose';

const colonySchema = new mongoose.Schema({
  colonyName: { type: String, required: true },
  adminIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
  houses: [{ type: mongoose.Schema.Types.ObjectId, ref: 'House' }],
  announcements: [{
    title: String,
    message: String,
    date: Date,
    postedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }
  }],
  sharedExpenses: [{
    title: String,
    amount: Number,
    date: Date
  }]
});

export default mongoose.model('Colony', colonySchema);
