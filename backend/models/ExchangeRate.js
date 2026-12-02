import mongoose from 'mongoose';

const exchangeRateSchema = new mongoose.Schema({
  base: { type: String, required: true, unique: true, uppercase: true, trim: true, default: 'USD' },
  rates: { type: Map, of: Number, required: true },
  fetchedAt: { type: Date, default: Date.now },
  source: { type: String, enum: ['api', 'fallback'], default: 'fallback' },
}, { timestamps: true });

export default mongoose.model('ExchangeRate', exchangeRateSchema);
