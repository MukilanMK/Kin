import mongoose from 'mongoose';
import dotenv from 'dotenv';
import app from './app.js';
import './cron/pantryCron.js';
import { startCronRunner } from './cron/runner.js';

dotenv.config();

if (!process.env.JWT_SECRET) {
  console.error('FATAL: JWT_SECRET environment variable is required.');
  process.exit(1);
}

// Fake DB connection for prototype or real connection if MONGO_URI is present
if (process.env.MONGO_URI) {
  mongoose.connect(process.env.MONGO_URI)
    .then(() => console.log('MongoDB Connected'))
    .catch(err => console.error(err));
}

startCronRunner();

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
