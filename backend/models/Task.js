import mongoose from 'mongoose';

const subtaskSchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true, maxlength: 160 },
  done: { type: Boolean, default: false },
});

const nudgeEntrySchema = new mongoose.Schema({
  nudgerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  nudgedAt: { type: Date, default: Date.now },
}, { _id: false });

const taskSchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true, maxlength: 180 },
  description: { type: String, default: '', trim: true, maxlength: 2000 },
  status: {
    type: String,
    enum: ['todo', 'in_progress', 'done', 'Pending', 'In-Progress', 'Done'],
    default: 'todo',
  },
  priority: {
    type: String,
    enum: ['low', 'medium', 'high', 'urgent', 'Low', 'Medium', 'High'],
    default: 'medium',
  },
  // Legacy single assignee kept synced with assignees[0]
  assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  assignees: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
  labels: [{ type: String, trim: true, maxlength: 40 }],
  dueAt: { type: Date, default: null },
  subtasks: [subtaskSchema],
  requirePhotoProof: { type: Boolean, default: false },
  proofUploadId: { type: mongoose.Schema.Types.ObjectId, ref: 'Upload', default: null },
  completedAt: { type: Date, default: null },
  completedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  choreTemplateId: { type: mongoose.Schema.Types.ObjectId, ref: 'ChoreTemplate', default: null },
  nudgeLog: [nudgeEntrySchema],
  houseId: { type: mongoose.Schema.Types.ObjectId, ref: 'House', index: true },
}, { timestamps: true });

taskSchema.index({ houseId: 1, status: 1, dueAt: 1 });
taskSchema.index({ houseId: 1, completedAt: -1 });
taskSchema.index({ houseId: 1, assignees: 1 });

export default mongoose.model('Task', taskSchema);
