import mongoose from 'mongoose';

const budgetSchema = new mongoose.Schema({
  houseId: { type: mongoose.Schema.Types.ObjectId, ref: 'House', required: true },
  // '__overall__' represents the overall monthly house budget
  category: { type: String, required: true, trim: true, lowercase: true, maxlength: 60 },
  limitMinor: { type: Number, required: true, min: 1 },
}, { timestamps: true });

budgetSchema.index({ houseId: 1, category: 1 }, { unique: true });

export default mongoose.model('Budget', budgetSchema);
