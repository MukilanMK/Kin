import express from 'express';
import House from '../models/House.js';
import Task from '../models/Task.js';
import Expense from '../models/Expense.js';
import InventoryItem from '../models/InventoryItem.js';
import authMiddleware from '../middleware/authMiddleware.js';
import { isSupportedCurrency, DEFAULT_CURRENCY } from '../config/currencies.js';

const router = express.Router();

import User from '../models/User.js';

// Get House details
router.get('/:id', authMiddleware, async (req, res) => {
  try {
    const house = await House.findById(req.params.id)
      .populate('members', 'name username email')
      .populate('pendingMembers', 'name username email')
      .populate({ path: 'tasks', populate: { path: 'assignedTo', select: 'name username' } })
      .populate('expenses')
      .populate('pantry')
      .populate('stickyNotes.author', 'name username')
      .populate('calendarEvents.author', 'name username');
    if (!house) return res.status(404).json({ message: 'House not found' });
    res.json(house);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Create house
router.post('/', authMiddleware, async (req, res) => {
  try {
    const { houseName, address, baseCurrency } = req.body;
    const uniqueCode = Math.random().toString(36).substring(2, 8).toUpperCase();
    
    const house = new House({ 
        houseName, 
        address, 
        uniqueCode,
        baseCurrency: isSupportedCurrency(baseCurrency) ? String(baseCurrency).toUpperCase() : DEFAULT_CURRENCY,
        adminId: req.user._id,
        members: [req.user._id],
        memberRoles: [{ userId: req.user._id, role: 'admin' }]
    });
    await house.save();
    
    // Update the user with the new houseId and Admin role
    await User.findByIdAndUpdate(req.user._id, { houseId: house._id, role: 'Admin' });
    
    res.status(201).json(house);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Join request to house
router.post('/join-request', authMiddleware, async (req, res) => {
  try {
    const { houseName, uniqueCode } = req.body;
    const house = await House.findOne({ houseName, uniqueCode });
    if (!house) return res.status(404).json({ message: 'House not found with this Name and Code' });
    
    if (house.members.includes(req.user._id)) return res.status(400).json({ message: 'Already a member' });
    if (house.pendingMembers.includes(req.user._id)) return res.status(400).json({ message: 'Request already pending' });

    house.pendingMembers.push(req.user._id);
    await house.save();
    
    res.status(200).json({ message: 'Join request sent to Home Admin' });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Approve join request
router.post('/:id/approve-member', authMiddleware, async (req, res) => {
    try {
        const house = await House.findById(req.params.id);
        if (!house) return res.status(404).json({ message: 'House not found' });
        if (house.adminId.toString() !== req.user._id) return res.status(403).json({ message: 'Only Home Admin can approve' });
        
        const { userId, approve } = req.body;
        
        // Remove from pending
        house.pendingMembers = house.pendingMembers.filter(id => id.toString() !== userId);
        
        if (approve) {
            house.members.push(userId);
            await User.findByIdAndUpdate(userId, { houseId: house._id });
        }
        
        await house.save();
        const populatedHouse = await House.findById(house._id)
            .populate('members', 'name username email')
            .populate('pendingMembers', 'name username email')
            .populate({ path: 'tasks', populate: { path: 'assignedTo', select: 'name username' } })
            .populate('expenses')
            .populate('pantry')
            .populate('stickyNotes.author', 'name username')
            .populate('calendarEvents.author', 'name username');
        res.status(200).json(populatedHouse);
    } catch(err) {
        res.status(500).json({ message: err.message });
    }
});

// Tasks
router.post('/:id/tasks', authMiddleware, async (req, res) => {
  try {
    const task = new Task({ ...req.body, houseId: req.params.id });
    await task.save();
    
    await House.findByIdAndUpdate(req.params.id, { $push: { tasks: task._id } });
    await task.populate('assignedTo', 'name username');
    res.status(201).json(task);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.put('/tasks/:taskId', authMiddleware, async (req, res) => {
    try {
        const task = await Task.findByIdAndUpdate(req.params.taskId, req.body, {new: true}).populate('assignedTo', 'name username');
        res.json(task);
    } catch(err) {
        res.status(500).json({ message: err.message });
    }
})

// Expenses
router.post('/:id/expenses', authMiddleware, async (req, res) => {
  try {
    const expense = new Expense({ ...req.body, houseId: req.params.id, paidBy: req.user._id });
    await expense.save();

    await House.findByIdAndUpdate(req.params.id, { $push: { expenses: expense._id } });
    res.status(201).json(expense);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Pantry
router.get('/:id/pantry', authMiddleware, async (req, res) => {
  try {
    const items = await InventoryItem.find({ houseId: req.params.id }).populate('usageHistory.usedBy', 'name username');
    res.json(items);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.post('/:id/pantry', authMiddleware, async (req, res) => {
  try {
    const item = new InventoryItem({ ...req.body, houseId: req.params.id, addedBy: req.user._id });
    await item.save();

    await House.findByIdAndUpdate(req.params.id, { $push: { pantry: item._id } });
    
    // fetch the populated item to return
    const populatedItem = await InventoryItem.findById(item._id).populate('usageHistory.usedBy', 'name username');
    res.status(201).json(populatedItem);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.put('/:id/pantry/:itemId/use', authMiddleware, async (req, res) => {
  try {
    const item = await InventoryItem.findById(req.params.itemId);
    if (!item) return res.status(404).json({ message: 'Item not found' });
    
    item.quantity -= 1;
    item.usageHistory.push({ usedBy: req.user._id });
    
    if (item.quantity <= 0) {
        await House.findByIdAndUpdate(req.params.id, { $pull: { pantry: item._id } });
        await InventoryItem.findByIdAndDelete(item._id);
        return res.status(200).json({ deleted: true, itemId: item._id });
    } else {
        await item.save();
        const populatedItem = await InventoryItem.findById(item._id).populate('usageHistory.usedBy', 'name username');
        return res.status(200).json(populatedItem);
    }
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});
// TODO (security job): The grocery routes below are superseded by the new
// /api/houses/:houseId/grocery-lists routes (Change 4). Remove these after
// confirming all clients have migrated. They have no authorization checks.
router.post('/:id/grocery', authMiddleware, async (req, res) => {
  try {
    const { name, quantity } = req.body;
    const house = await House.findByIdAndUpdate(
        req.params.id, 
        { $push: { groceryList: { name, quantity: quantity || 1, addedBy: req.user._id } } },
        { new: true }
    )
      .populate('members', 'name username email')
      .populate('pendingMembers', 'name username email')
      .populate({ path: 'tasks', populate: { path: 'assignedTo', select: 'name username' } })
      .populate('expenses')
      .populate('pantry')
      .populate('stickyNotes.author', 'name username')
      .populate('calendarEvents.author', 'name username');
    res.status(201).json(house);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.post('/:id/grocery/bulk-pantry', authMiddleware, async (req, res) => {
  try {
    const { itemIds, expiryDate } = req.body;
    const house = await House.findById(req.params.id);
    if (!house) return res.status(404).json({ message: 'House not found' });

    // Filter out the selected items
    const selectedItems = house.groceryList.filter(item => itemIds.includes(item._id.toString()));
    
    // Create inventory items
    const newInventoryIds = [];
    for (const item of selectedItems) {
        const inventoryItem = new InventoryItem({
            name: item.name,
            quantity: item.quantity,
            expiryDate: expiryDate ? new Date(expiryDate) : new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
            houseId: house._id,
            addedBy: req.user._id
        });
        await inventoryItem.save();
        newInventoryIds.push(inventoryItem._id);
    }

    // Add to pantry array and remove from grocery array
    house.pantry.push(...newInventoryIds);
    house.groceryList = house.groceryList.filter(item => !itemIds.includes(item._id.toString()));
    await house.save();

    const updatedHouse = await House.findById(req.params.id)
      .populate('members', 'name username email')
      .populate('pendingMembers', 'name username email')
      .populate({ path: 'tasks', populate: { path: 'assignedTo', select: 'name username' } })
      .populate('expenses')
      .populate('pantry')
      .populate('stickyNotes.author', 'name username')
      .populate('calendarEvents.author', 'name username');

    res.status(200).json(updatedHouse);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.delete('/:id/grocery/:itemId', authMiddleware, async (req, res) => {
  try {
    const house = await House.findByIdAndUpdate(
        req.params.id, 
        { $pull: { groceryList: { _id: req.params.itemId } } },
        { new: true }
    )
      .populate('members', 'name username email')
      .populate('pendingMembers', 'name username email')
      .populate({ path: 'tasks', populate: { path: 'assignedTo', select: 'name username' } })
      .populate('expenses')
      .populate('pantry')
      .populate('stickyNotes.author', 'name username')
      .populate('calendarEvents.author', 'name username');
    res.status(200).json(house);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Sticky Notes
router.post('/:id/notes', authMiddleware, async (req, res) => {
  try {
    const { message } = req.body;
    const house = await House.findByIdAndUpdate(
        req.params.id, 
        { $push: { stickyNotes: { message, author: req.user._id } } },
        { new: true }
    )
      .populate('members', 'name username email')
      .populate('pendingMembers', 'name username email')
      .populate({ path: 'tasks', populate: { path: 'assignedTo', select: 'name username' } })
      .populate('expenses')
      .populate('pantry')
      .populate('stickyNotes.author', 'name username')
      .populate('calendarEvents.author', 'name username');
    res.status(201).json(house);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.delete('/:id/notes/:noteId', authMiddleware, async (req, res) => {
  try {
    const house = await House.findByIdAndUpdate(
        req.params.id, 
        { $pull: { stickyNotes: { _id: req.params.noteId } } },
        { new: true }
    )
      .populate('members', 'name username email')
      .populate('pendingMembers', 'name username email')
      .populate({ path: 'tasks', populate: { path: 'assignedTo', select: 'name username' } })
      .populate('expenses')
      .populate('pantry')
      .populate('stickyNotes.author', 'name username')
      .populate('calendarEvents.author', 'name username');
    res.status(200).json(house);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});
// Calendar Events
router.post('/:id/calendar', authMiddleware, async (req, res) => {
  try {
    const { date, title, type } = req.body;
    const house = await House.findByIdAndUpdate(
        req.params.id, 
        { $push: { calendarEvents: { date, title, type, author: req.user._id } } },
        { new: true }
    )
      .populate('members', 'name username email')
      .populate('pendingMembers', 'name username email')
      .populate({ path: 'tasks', populate: { path: 'assignedTo', select: 'name username' } })
      .populate('expenses')
      .populate('pantry')
      .populate('stickyNotes.author', 'name username')
      .populate('calendarEvents.author', 'name username');
    res.status(201).json(house);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.put('/:id/calendar/:eventId', authMiddleware, async (req, res) => {
  try {
    const { title, type } = req.body;
    const house = await House.findOneAndUpdate(
        { _id: req.params.id, "calendarEvents._id": req.params.eventId },
        { $set: { "calendarEvents.$.title": title, "calendarEvents.$.type": type } },
        { new: true }
    )
      .populate('members', 'name username email')
      .populate('pendingMembers', 'name username email')
      .populate({ path: 'tasks', populate: { path: 'assignedTo', select: 'name username' } })
      .populate('expenses')
      .populate('pantry')
      .populate('stickyNotes.author', 'name username')
      .populate('calendarEvents.author', 'name username');
    res.status(200).json(house);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.delete('/:id/calendar/:eventId', authMiddleware, async (req, res) => {
  try {
    const house = await House.findByIdAndUpdate(
        req.params.id, 
        { $pull: { calendarEvents: { _id: req.params.eventId } } },
        { new: true }
    )
      .populate('members', 'name username email')
      .populate('pendingMembers', 'name username email')
      .populate({ path: 'tasks', populate: { path: 'assignedTo', select: 'name username' } })
      .populate('expenses')
      .populate('pantry')
      .populate('stickyNotes.author', 'name username')
      .populate('calendarEvents.author', 'name username');
    res.status(200).json(house);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Standing Chores
router.post('/:id/standing-chores', authMiddleware, async (req, res) => {
  try {
    const { title, frequency } = req.body;
    const house = await House.findByIdAndUpdate(
        req.params.id, 
        { $push: { standingChores: { title, frequency } } },
        { new: true }
    )
      .populate('members', 'name username email')
      .populate('pendingMembers', 'name username email')
      .populate({ path: 'tasks', populate: { path: 'assignedTo', select: 'name username' } })
      .populate('expenses')
      .populate('pantry')
      .populate('stickyNotes.author', 'name username')
      .populate('calendarEvents.author', 'name username');
    res.status(201).json(house);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.delete('/:id/standing-chores/:choreId', authMiddleware, async (req, res) => {
  try {
    const house = await House.findByIdAndUpdate(
        req.params.id, 
        { $pull: { standingChores: { _id: req.params.choreId } } },
        { new: true }
    )
      .populate('members', 'name username email')
      .populate('pendingMembers', 'name username email')
      .populate({ path: 'tasks', populate: { path: 'assignedTo', select: 'name username' } })
      .populate('expenses')
      .populate('pantry')
      .populate('stickyNotes.author', 'name username')
      .populate('calendarEvents.author', 'name username');
    res.status(200).json(house);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Recurring Bills
router.post('/:id/recurring-bills', authMiddleware, async (req, res) => {
  try {
    const { title, dueDate } = req.body;
    const house = await House.findByIdAndUpdate(
        req.params.id, 
        { $push: { recurringBills: { title, dueDate } } },
        { new: true }
    )
      .populate('members', 'name username email')
      .populate('pendingMembers', 'name username email')
      .populate({ path: 'tasks', populate: { path: 'assignedTo', select: 'name username' } })
      .populate('expenses')
      .populate('pantry')
      .populate('stickyNotes.author', 'name username')
      .populate('calendarEvents.author', 'name username');
    res.status(201).json(house);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.delete('/:id/recurring-bills/:billId', authMiddleware, async (req, res) => {
  try {
    const house = await House.findByIdAndUpdate(
        req.params.id, 
        { $pull: { recurringBills: { _id: req.params.billId } } },
        { new: true }
    )
      .populate('members', 'name username email')
      .populate('pendingMembers', 'name username email')
      .populate({ path: 'tasks', populate: { path: 'assignedTo', select: 'name username' } })
      .populate('expenses')
      .populate('pantry')
      .populate('stickyNotes.author', 'name username')
      .populate('calendarEvents.author', 'name username');
    res.status(200).json(house);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

export default router;
