import mongoose from 'mongoose';

const pollOptionSchema = new mongoose.Schema({
  text: { type: String, required: true, trim: true, maxlength: 160 },
  votes: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
});

const houseVoteSchema = new mongoose.Schema({
  houseId: { type: mongoose.Schema.Types.ObjectId, ref: 'House', required: true },
  optionIndices: [{ type: Number, min: 0 }],
  votedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  votedAt: { type: Date, default: Date.now },
}, { _id: false });

const pollSchema = new mongoose.Schema({
  houseId: { type: mongoose.Schema.Types.ObjectId, ref: 'House', default: null },
  communityId: { type: mongoose.Schema.Types.ObjectId, ref: 'Community', default: null },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  question: { type: String, required: true, trim: true, maxlength: 240 },
  options: {
    type: [pollOptionSchema],
    validate: [(arr) => Array.isArray(arr) && arr.length >= 2 && arr.length <= 8, 'Polls must have 2 to 8 options'],
  },
  allowMultiple: { type: Boolean, default: false },
  anonymous: { type: Boolean, default: false },
  deadline: { type: Date, default: null },
  closedAt: { type: Date, default: null },
  closedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  unitMode: { type: String, enum: ['member', 'house'], default: 'member' },
  houseVotes: [houseVoteSchema],
}, { timestamps: true });

pollSchema.index({ houseId: 1, createdAt: -1 });
pollSchema.index({ communityId: 1, createdAt: -1 });

export default mongoose.model('Poll', pollSchema);
