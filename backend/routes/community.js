import express from 'express';
import Community from '../models/Community.js';
import House from '../models/House.js';
import User from '../models/User.js';
import Expense from '../models/Expense.js';
import authMiddleware from '../middleware/authMiddleware.js';

const router = express.Router();

// Get Community details
router.get('/:id', authMiddleware, async (req, res) => {
  try {
    const community = await Community.findById(req.params.id)
      .populate('adminId', 'name email')
      .populate('houses', 'houseName uniqueCode')
      .populate({
          path: 'pendingHouses',
          select: 'houseName address'
      })
      .populate({
          path: 'expenses',
          populate: { path: 'paidBy', select: 'name' }
      });
    if (!community) return res.status(404).json({ message: 'Community not found' });
    res.json(community);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Create Community
router.post('/', authMiddleware, async (req, res) => {
    try {
        const { communityName, address } = req.body;
        // User must be a home admin to create a community
        const house = await House.findOne({ adminId: req.user._id });
        if (!house) return res.status(403).json({ message: 'You must be a Home Admin to create a community' });

        const uniqueCode = Math.random().toString(36).substring(2, 8).toUpperCase();

        const community = new Community({ 
            communityName, 
            address,
            uniqueCode,
            adminId: req.user._id,
            houses: [house._id] // automatically add their house
        });
        await community.save();
        
        // Update house to link to this community
        house.communityId = community._id;
        await house.save();

        res.status(201).json(community);
    } catch(err) {
        res.status(500).json({ message: err.message });
    }
});

// Join request to Community
router.post('/join-request', authMiddleware, async (req, res) => {
    try {
      const { communityName, uniqueCode } = req.body;
      const community = await Community.findOne({ communityName, uniqueCode });
      if (!community) return res.status(404).json({ message: 'Community not found with this Name and Code' });
      
      const house = await House.findOne({ adminId: req.user._id });
      if (!house) return res.status(403).json({ message: 'Only Home Admins can request to join a community' });

      if (community.houses.includes(house._id)) return res.status(400).json({ message: 'House is already in this community' });
      if (community.pendingHouses.includes(house._id)) return res.status(400).json({ message: 'Request already pending' });
  
      community.pendingHouses.push(house._id);
      await community.save();
      
      res.status(200).json({ message: 'Join request sent to Community Admin' });
    } catch (err) {
      res.status(500).json({ message: err.message });
    }
});

// Approve join request
router.post('/:id/approve-house', authMiddleware, async (req, res) => {
    try {
        const community = await Community.findById(req.params.id);
        if (!community) return res.status(404).json({ message: 'Community not found' });
        if (community.adminId.toString() !== req.user._id.toString()) return res.status(403).json({ message: 'Only Community Admin can approve' });
        
        const { houseId, approve } = req.body;
        
        // Remove from pending
        community.pendingHouses = community.pendingHouses.filter(id => id.toString() !== houseId);
        
        if (approve) {
            community.houses.push(houseId);
            await House.findByIdAndUpdate(houseId, { communityId: community._id });
        }
        
        await community.save();
        
        const populatedCommunity = await Community.findById(req.params.id)
            .populate('adminId', 'name email')
            .populate('houses', 'houseName uniqueCode')
            .populate({ path: 'pendingHouses', select: 'houseName address' })
            .populate({ path: 'expenses', populate: { path: 'paidBy', select: 'name' } });
            
        res.status(200).json(populatedCommunity);
    } catch(err) {
        res.status(500).json({ message: err.message });
    }
});

// Remove house
router.post('/:id/remove-house', authMiddleware, async (req, res) => {
    try {
        const community = await Community.findById(req.params.id);
        if (!community) return res.status(404).json({ message: 'Community not found' });
        if (community.adminId.toString() !== req.user._id.toString()) return res.status(403).json({ message: 'Only Community Admin can remove houses' });
        
        const { houseId } = req.body;
        
        // Remove from houses array
        community.houses = community.houses.filter(id => id.toString() !== houseId);
        
        await House.findByIdAndUpdate(houseId, { communityId: null });
        
        await community.save();
        
        const populatedCommunity = await Community.findById(req.params.id)
            .populate('adminId', 'name email')
            .populate('houses', 'houseName uniqueCode')
            .populate({ path: 'pendingHouses', select: 'houseName address' })
            .populate({ path: 'expenses', populate: { path: 'paidBy', select: 'name' } });
            
        res.status(200).json(populatedCommunity);
    } catch(err) {
        res.status(500).json({ message: err.message });
    }
});

// Add Shared Expense
router.post('/:id/expenses', authMiddleware, async (req, res) => {
    try {
        const community = await Community.findById(req.params.id);
        if (!community) return res.status(404).json({ message: 'Community not found' });
        
        // Check if user belongs to this community
        const user = await User.findById(req.user._id);
        if (!community.houses.includes(user.houseId) && community.adminId.toString() !== req.user._id) {
            return res.status(403).json({ message: 'Only Community members can add expenses' });
        }

        const { title, amount } = req.body;
        const expense = new Expense({
            title,
            amount,
            paidBy: req.user._id,
            communityId: community._id
        });
        await expense.save();

        community.expenses.push(expense._id);
        await community.save();

        const populatedCommunity = await Community.findById(req.params.id)
            .populate('adminId', 'name email')
            .populate('houses', 'houseName uniqueCode')
            .populate({ path: 'pendingHouses', select: 'houseName address' })
            .populate({ path: 'expenses', populate: { path: 'paidBy', select: 'name' } });
            
        res.status(201).json(populatedCommunity);
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
});

// Announcements
router.post('/:id/announcements', authMiddleware, async (req, res) => {
  try {
    const community = await Community.findById(req.params.id);
    const user = await User.findById(req.user._id);
    if (!community.houses.includes(user.houseId) && community.adminId.toString() !== req.user._id.toString()) {
        return res.status(403).json({ message: 'Only Community members can post announcements' });
    }

    const announcement = { ...req.body, postedBy: req.user._id, date: new Date() };
    community.announcements.push(announcement);
    await community.save();
    
    const populatedCommunity = await Community.findById(req.params.id)
        .populate('adminId', 'name email')
        .populate('houses', 'houseName uniqueCode')
        .populate({ path: 'pendingHouses', select: 'houseName address' })
        .populate({ path: 'expenses', populate: { path: 'paidBy', select: 'name' } });
        
    res.status(201).json(populatedCommunity);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

export default router;
