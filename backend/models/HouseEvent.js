import mongoose from 'mongoose';

const guestInviteSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 80 },
  count: { type: Number, default: 1, min: 1, max: 50 },
}, { _id: false });

const rsvpSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  status: { type: String, enum: ['going', 'maybe', 'declined'], required: true },
  updatedAt: { type: Date, default: Date.now },
}, { _id: false });

const houseEventSchema = new mongoose.Schema({
  houseId: { type: mongoose.Schema.Types.ObjectId, ref: 'House', required: true },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  title: { type: String, required: true, trim: true, maxlength: 160 },
  description: { type: String, default: '', trim: true, maxlength: 1500 },
  startAt: { type: Date, required: true },
  endAt: { type: Date, required: true },
  allDay: { type: Boolean, default: false },
  location: { type: String, default: '', trim: true, maxlength: 160 },
  recurrence: {
    type: String,
    enum: ['none', 'daily', 'weekly', 'monthly'],
    default: 'none',
  },
  invitedMemberIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
  guests: [guestInviteSchema],
  rsvps: [rsvpSchema],
}, { timestamps: true });

houseEventSchema.index({ houseId: 1, startAt: 1 });

export default mongoose.model('HouseEvent', houseEventSchema);
