import mongoose from 'mongoose';

const userSchema = new mongoose.Schema({
  name: { type: String, required: true },
  username: { type: String, required: true, unique: true, trim: true, lowercase: true },
  email: { type: String, required: true, unique: true, trim: true, lowercase: true },
  passwordHash: { type: String, required: true },
  dob: { type: Date, required: true },
  age: { type: Number, required: true },
  gender: { type: String, required: true },
  houseId: { type: mongoose.Schema.Types.ObjectId, ref: 'House', default: null },
  role: { type: String, enum: ['Admin', 'Member'], default: 'Member' }, // Role within house/community
  preferredCurrency: { type: String, default: 'INR', uppercase: true, trim: true },
  awayPeriods: [{
    from: { type: Date, required: true },
    to: { type: Date, required: true },
    note: { type: String, default: '', trim: true, maxlength: 160 },
    createdAt: { type: Date, default: Date.now },
  }]
}, { timestamps: true });

export default mongoose.model('User', userSchema);
