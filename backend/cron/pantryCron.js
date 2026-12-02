import cron from 'node-cron';

// Run daily at 08:00 server time
cron.schedule('0 8 * * *', () => {
  console.log('Running smart pantry cron job to check for expiring items...');
  // Logic to scan InventoryItem collection and send notifications
});
