import mongoose from 'mongoose';

const houseRsvpSchema = new mongoose.Schema({
  houseId: { type: mongoose.Schema.Types.ObjectId, ref: 'House', required: true },
  status: { type: String, enum: ['going', 'maybe', 'declined'], required: true },
  updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  updatedAt: { type: Date, default: Date.now },
}, { _id: false });

const volunteerSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  houseId: { type: mongoose.Schema.Types.ObjectId, ref: 'House', required: true },
  role: { type: String, default: 'Volunteer', trim: true, maxlength: 80 },
}, { _id: false });

const colonyEventSchema = new mongoose.Schema({
  communityId: { type: mongoose.Schema.Types.ObjectId, ref: 'Community', required: true },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  title: { type: String, required: true, trim: true, maxlength: 160 },
  description: { type: String, default: '', trim: true, maxlength: 1500 },
  startAt: { type: Date, required: true },
  endAt: { type: Date, required: true },
  location: { type: String, default: '', trim: true, maxlength: 160 },
  budgetEstimateMinor: { type: Number, default: 0, min: 0 },
  currency: { type: String, default: 'INR', uppercase: true, trim: true },
  linkedExpenseId: { type: mongoose.Schema.Types.ObjectId, ref: 'ColonyExpense', default: null },
  rsvps: [houseRsvpSchema],
  volunteers: [volunteerSchema],
}, { timestamps: true });

colonyEventSchema.index({ communityId: 1, startAt: 1 });

export default mongoose.model('ColonyEvent', colonyEventSchema);
