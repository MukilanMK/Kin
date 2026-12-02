import express from 'express';
import { z } from 'zod';
import authMiddleware from '../middleware/authMiddleware.js';
import { validate } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { CURRENCY_CODES, SUPPORTED_CURRENCIES } from '../config/currencies.js';
import { getRates } from '../services/exchangeRateService.js';
import User from '../models/User.js';

const router = express.Router();

const preferenceSchema = z.object({
  preferredCurrency: z
    .string()
    .trim()
    .transform((v) => v.toUpperCase())
    .refine((v) => CURRENCY_CODES.includes(v), {
      message: `Unsupported currency. Supported: ${CURRENCY_CODES.join(', ')}`,
    }),
});

// GET /api/currency/rates
router.get(
  '/rates',
  asyncHandler(async (_req, res) => {
    const data = await getRates();
    res.json({
      ...data,
      currencies: SUPPORTED_CURRENCIES,
    });
  })
);

// PATCH /api/currency/preference
router.patch(
  '/preference',
  authMiddleware,
  validate({ body: preferenceSchema }),
  asyncHandler(async (req, res) => {
    const { preferredCurrency } = req.validatedBody;
    const user = await User.findByIdAndUpdate(
      req.user._id,
      { $set: { preferredCurrency } },
      { returnDocument: 'after' }
    ).select('preferredCurrency');

    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    return res.json({ preferredCurrency: user.preferredCurrency });
  })
);

export default router;
