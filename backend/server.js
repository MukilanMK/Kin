import express from 'express';
import mongoose from 'mongoose';
import cors from 'cors';
import dotenv from 'dotenv';
import authRoutes from './routes/auth.js';
import houseRoutes from './routes/house.js';
import communityRoutes from './routes/community.js';
import './cron/pantryCron.js';

dotenv.config();

const app = express();

app.use(cors());
app.use(express.json());

// Fake DB connection for prototype or real connection if MONGO_URI is present
if (process.env.MONGO_URI) {
  mongoose.connect(process.env.MONGO_URI)
    .then(() => console.log('MongoDB Connected'))
    .catch(err => console.error(err));
}

app.use('/api/auth', authRoutes);
app.use('/api/house', houseRoutes);
app.use('/api/community', communityRoutes);

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
