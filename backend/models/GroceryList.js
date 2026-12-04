import mongoose from 'mongoose';

const groceryItemSchema = new mongoose.Schema({
  name:      { type: String, required: true, trim: true, maxlength: 120 },
  quantity:  { type: String, default: '1', trim: true, maxlength: 40 }, // free text e.g. "2 kg"
  note:      { type: String, default: '', trim: true, maxlength: 200 },
  category:  { type: String, default: '', trim: true, lowercase: true, maxlength: 60 },
  checked:   { type: Boolean, default: false },
  order:     { type: Number, default: 0 },
  addedBy:   { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  checkedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  checkedAt: { type: Date, default: null },
}, { timestamps: true });

const groceryListSchema = new mongoose.Schema({
  houseId:   { type: mongoose.Schema.Types.ObjectId, ref: 'House', required: true, index: true },
  name:      { type: String, required: true, trim: true, maxlength: 80, default: 'Groceries' },
  isDefault: { type: Boolean, default: false },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  items:     [groceryItemSchema],
}, { timestamps: true });

groceryListSchema.index({ houseId: 1, isDefault: 1 });

export default mongoose.model('GroceryList', groceryListSchema);
