import express from 'express';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import authMiddleware from '../middleware/authMiddleware.js';
import { isSupportedCurrency } from '../config/currencies.js';

const router = express.Router();

router.post('/register', async (req, res) => {
  try {
    const { name, username, email, password, dob, age, gender, preferredCurrency } = req.body;
    let user = await User.findOne({ email });
    if (user) return res.status(400).json({ message: 'User already exists' });
    let existingUsername = await User.findOne({ username });
    if (existingUsername) return res.status(400).json({ message: 'Username already taken' });

    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(password, salt);

    // Accept preferredCurrency at sign-up only; validate and default to INR
    const resolvedCurrency = (preferredCurrency && isSupportedCurrency(preferredCurrency))
      ? String(preferredCurrency).toUpperCase()
      : 'INR';

    user = new User({ name, username, email, passwordHash, dob, age, gender, preferredCurrency: resolvedCurrency });
    await user.save();

    res.status(201).json({ message: 'User registered successfully' });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    // preferredCurrency is intentionally ignored at login — it is set at
    // sign-up and changed in Settings (Profile). Never mutate it here.
    const user = await User.findOne({ email });
    if (!user) return res.status(400).json({ message: 'Invalid email or password' });

    const validPassword = await bcrypt.compare(password, user.passwordHash);
    if (!validPassword) return res.status(400).json({ message: 'Invalid email or password' });

    const token = jwt.sign({ _id: user._id, role: user.role, houseId: user.houseId }, process.env.JWT_SECRET || 'fallback_secret');
    res.json({
      token,
      user: {
        _id: user._id,
        name: user.name,
        email: user.email,
        houseId: user.houseId,
        preferredCurrency: user.preferredCurrency || 'INR',
      },
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.get('/profile', authMiddleware, async (req, res) => {
  try {
    const user = await User.findById(req.user._id)
      .select('-passwordHash')
      .populate({
        path: 'houseId',
        populate: { path: 'communityId' }
      });
    res.json(user);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.put('/profile', authMiddleware, async (req, res) => {
  try {
    const { name, email, password } = req.body;
    
    // Build update object
    let updateData = { name, email };
    
    // If user provided a new password, hash it and update
    if (password) {
        const salt = await bcrypt.genSalt(10);
        updateData.passwordHash = await bcrypt.hash(password, salt);
    }
    
    const user = await User.findByIdAndUpdate(req.user._id, updateData, { new: true })
      .select('-passwordHash')
      .populate({
        path: 'houseId',
        populate: { path: 'communityId' }
      });
    res.json(user);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.put('/reset-password', authMiddleware, async (req, res) => {
  try {
    const { oldPassword, newPassword } = req.body;
    
    const user = await User.findById(req.user._id);
    const validPassword = await bcrypt.compare(oldPassword, user.passwordHash);
    
    if (!validPassword) {
      return res.status(400).json({ message: 'Incorrect old password' });
    }
    
    const isSamePassword = await bcrypt.compare(newPassword, user.passwordHash);
    if (isSamePassword) {
      return res.status(400).json({ message: 'New password must be different from the old one' });
    }
    
    const salt = await bcrypt.genSalt(10);
    user.passwordHash = await bcrypt.hash(newPassword, salt);
    await user.save();
    
    res.json({ message: 'Password reset successfully' });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

export default router;
