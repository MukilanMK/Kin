import mongoose from 'mongoose';

const requestEntrySchema = new mongoose.Schema({
  requesterId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  houseId: { type: mongoose.Schema.Types.ObjectId, ref: 'House', required: true },
  message: { type: String, default: '', trim: true, maxlength: 300 },
  createdAt: { type: Date, default: Date.now },
});

const marketplacePostSchema = new mongoose.Schema({
  communityId: { type: mongoose.Schema.Types.ObjectId, ref: 'Community', required: true },
  houseId: { type: mongoose.Schema.Types.ObjectId, ref: 'House', required: true },
  authorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  type: { type: String, enum: ['lend', 'borrow', 'sell', 'free'], required: true },
  title: { type: String, required: true, trim: true, maxlength: 140 },
  description: { type: String, default: '', trim: true, maxlength: 1500 },
  priceMinor: { type: Number, default: 0, min: 0 },
  currency: { type: String, default: 'INR', uppercase: true, trim: true },
  photos: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Upload' }],
  status: { type: String, enum: ['open', 'requested', 'closed'], default: 'open' },
  requests: [requestEntrySchema],
}, { timestamps: true });

marketplacePostSchema.index({ communityId: 1, status: 1, type: 1, createdAt: -1 });

export default mongoose.model('MarketplacePost', marketplacePostSchema);
