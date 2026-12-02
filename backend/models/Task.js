import mongoose from 'mongoose';

const taskSchema = new mongoose.Schema({
  title: { type: String, required: true },
  description: { type: String },
  status: { type: String, enum: ['Pending', 'In-Progress', 'Done'], default: 'Pending' },
  priority: { type: String, enum: ['Low', 'Medium', 'High'], default: 'Medium' },
  assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  houseId: { type: mongoose.Schema.Types.ObjectId, ref: 'House', index: true }
}, { timestamps: true });

export default mongoose.model('Task', taskSchema);
