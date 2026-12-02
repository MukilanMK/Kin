import mongoose from 'mongoose';

const inventoryItemSchema = new mongoose.Schema({
  name: { type: String, required: true },
  quantity: { type: Number, default: 1 },
  expiryDate: { type: Date, required: false },
  addedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  houseId: { type: mongoose.Schema.Types.ObjectId, ref: 'House', index: true },
  notificationSent: { type: Boolean, default: false },
  usageHistory: [{
      usedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      usedAt: { type: Date, default: Date.now }
  }]
});

export default mongoose.model('InventoryItem', inventoryItemSchema);
