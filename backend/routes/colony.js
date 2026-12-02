import express from 'express';
import Colony from '../models/Colony.js';
import authMiddleware from '../middleware/authMiddleware.js';

const router = express.Router();

// Get Colony details
router.get('/:id', authMiddleware, async (req, res) => {
  try {
    const colony = await Colony.findById(req.params.id)
      .populate('adminIds', 'name email')
      .populate('houses', 'houseName'); // Only populate houseName, keep internal data private
    if (!colony) return res.status(404).json({ message: 'Colony not found' });
    res.json(colony);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.post('/', authMiddleware, async (req, res) => {
    try {
        const colony = new Colony({ colonyName: req.body.colonyName, adminIds: [req.user._id]});
        await colony.save();
        res.status(201).json(colony);
    } catch(err) {
        res.status(500).json({ message: err.message });
    }
})

// Announcements
router.post('/:id/announcements', authMiddleware, async (req, res) => {
  try {
    const announcement = { ...req.body, postedBy: req.user._id, date: new Date() };
    const colony = await Colony.findByIdAndUpdate(
        req.params.id, 
        { $push: { announcements: announcement } },
        { new: true }
    );
    res.status(201).json(colony);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

export default router;
