import mongoose from 'mongoose';

const userSchema = new mongoose.Schema({
  name: { type: String, required: true },
  username: { type: String, required: true, unique: true },
  email: { type: String, required: true, unique: true },
  passwordHash: { type: String, required: true },
  dob: { type: Date, required: true },
  age: { type: Number, required: true },
  gender: { type: String, required: true },
  houseId: { type: mongoose.Schema.Types.ObjectId, ref: 'House', default: null },
  role: { type: String, enum: ['Admin', 'Member'], default: 'Member' } // Role within house/community
}, { timestamps: true });

export default mongoose.model('User', userSchema);
