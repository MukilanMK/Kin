/**
 * Change 4 Migration — idempotent
 *
 * For each house that has items in the legacy `house.groceryList` array,
 * find-or-create a default GroceryList named "Groceries" and copy the items.
 * Items already migrated (matched by name) are skipped.
 */
import mongoose from 'mongoose';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import House from '../models/House.js';
import GroceryList from '../models/GroceryList.js';

export async function migrateChange4() {
  const houses = await House.find({
    'groceryList.0': { $exists: true },
  }).select('_id groceryList adminId members').lean();

  let listsCreated  = 0;
  let itemsMigrated = 0;

  for (const house of houses) {
    if (!house.groceryList?.length) continue;

    // Representative userId for items without addedBy
    const fallbackUser = house.adminId || house.members?.[0];

    // Find or create default list
    let list = await GroceryList.findOne({ houseId: house._id, isDefault: true });
    if (!list) {
      list = await GroceryList.create({
        houseId:   house._id,
        name:      'Groceries',
        isDefault: true,
        createdBy: fallbackUser,
        items:     [],
      });
      listsCreated += 1;
    }

    // Migrate items not already present (case-insensitive name dedup)
    const existingNames = new Set(list.items.map((i) => i.name.toLowerCase()));
    for (const legacy of house.groceryList) {
      const norm = String(legacy.name || '').toLowerCase();
      if (!norm || existingNames.has(norm)) continue;

      list.items.push({
        name:     legacy.name,
        quantity: String(legacy.quantity || '1'),
        note:     '',
        category: '',
        checked:  false,
        order:    list.items.length,
        addedBy:  legacy.addedBy || fallbackUser,
      });
      existingNames.add(norm);
      itemsMigrated += 1;
    }

    await list.save();
  }

  return { listsCreated, itemsMigrated };
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun) {
  dotenv.config();
  if (!process.env.MONGO_URI) { console.error('MONGO_URI required'); process.exit(1); }
  mongoose.connect(process.env.MONGO_URI)
    .then(async () => {
      const result = await migrateChange4();
      console.log('Change 4 migration complete:', result);
      await mongoose.disconnect();
      process.exit(0);
    })
    .catch((err) => { console.error(err); process.exit(1); });
}
