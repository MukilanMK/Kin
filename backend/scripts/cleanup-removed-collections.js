/**
 * cleanup-removed-collections.js
 *
 * Prints the MongoDB shell commands to drop collections that were removed
 * in Change 3 (documents, assets, meters, service reminders).
 *
 * This script does NOT execute anything automatically.
 * Review the output, then run the commands in your MongoDB shell when ready.
 *
 * Usage:
 *   node backend/scripts/cleanup-removed-collections.js
 */

const REMOVED_COLLECTIONS = [
  'housedocuments',
  'householdassets',
  'utilitymeters',
  'servicereminders',
];

console.log('# ── Kin: cleanup removed collections ────────────────────────────');
console.log('# Run these commands in your MongoDB shell (mongosh) when ready.');
console.log('# They are IRREVERSIBLE. Back up first if needed.\n');
console.log(`use kin\n`);
for (const col of REMOVED_COLLECTIONS) {
  console.log(`db.${col}.drop()`);
}
console.log('\n# Done.');
