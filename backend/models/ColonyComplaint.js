import mongoose from 'mongoose';

const colonyComplaintSchema = new mongoose.Schema({
  communityId: { type: mongoose.Schema.Types.ObjectId, ref: 'Community', required: true },
  houseId: { type: mongoose.Schema.Types.ObjectId, ref: 'House', required: true },
  submittedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  category: {
    type: String,
    enum: ['security', 'water', 'electricity', 'cleanliness', 'parking', 'noise', 'other'],
    default: 'other',
  },
  title: { type: String, required: true, trim: true, maxlength: 160 },
  description: { type: String, required: true, trim: true, maxlength: 2000 },
  location: { type: String, default: '', trim: true, maxlength: 140 },
  photos: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Upload' }],
  status: {
    type: String,
    enum: ['open', 'acknowledged', 'in_progress', 'resolved'],
    default: 'open',
  },
  resolutionNote: { type: String, default: '', trim: true, maxlength: 500 },
}, { timestamps: true });

colonyComplaintSchema.index({ communityId: 1, status: 1, category: 1, createdAt: -1 });

export default mongoose.model('ColonyComplaint', colonyComplaintSchema);
