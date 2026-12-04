import express from 'express';
import PDFDocument from 'pdfkit';
import authMiddleware from '../middleware/authMiddleware.js';
import { requireHouseMember } from '../middleware/houseAccess.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { formatMoney, fromMinor, toMinor } from '../utils/money.js';
import { computeNetBalances, simplifyDebts } from '../utils/settlementMath.js';
import { getMonthWindow } from '../services/budgetService.js';
import Expense from '../models/Expense.js';
import Settlement from '../models/Settlement.js';
import House from '../models/House.js';

const router = express.Router({ mergeParams: true });

function csvEscape(val) {
  const str = String(val ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

// GET /api/houses/:houseId/ledger/summary?month=YYYY-MM
router.get(
  '/summary',
  authMiddleware,
  requireHouseMember('houseId'),
  asyncHandler(async (req, res) => {
    const house = await House.findById(req.house._id).populate('members', 'name username').lean();
    const baseCurrency = house.baseCurrency || 'INR';

    const refDate = typeof req.query.month === 'string' && /^\d{4}-\d{2}$/.test(req.query.month)
      ? new Date(`${req.query.month}-01T00:00:00Z`)
      : new Date();
    const { start, end, monthKey } = getMonthWindow(refDate);

    // 6-month trend window ending at `end`
    const trendStart = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() - 5, 1));

    const [allExpenses, trendExpenses, settlements] = await Promise.all([
      Expense.find({ houseId: house._id, deletedAt: null }).populate('paidBy', 'name username').lean(),
      Expense.find({
        houseId: house._id,
        deletedAt: null,
        date: { $gte: trendStart, $lt: end },
      }).lean(),
      Settlement.find({ houseId: house._id }).lean(),
    ]);

    const monthExpenses = allExpenses.filter((e) => {
      const d = new Date(e.date || e.createdAt);
      return d >= start && d < end;
    });

    let totalMinor = 0;
    const byCategoryMap = new Map();
    const byMemberMap = new Map();

    for (const exp of monthExpenses) {
      const val = Number.isFinite(exp.baseAmountMinor) && exp.baseAmountMinor !== null
        ? exp.baseAmountMinor
        : toMinor(exp.amount || 0, baseCurrency);
      totalMinor += val;

      const cat = String(exp.category || 'other').toLowerCase();
      byCategoryMap.set(cat, (byCategoryMap.get(cat) || 0) + val);

      const payerId = exp.paidBy?._id ? String(exp.paidBy._id) : String(exp.paidBy || 'unknown');
      const payerName = exp.paidBy?.name || 'Unknown';
      const prev = byMemberMap.get(payerId) || { userId: payerId, name: payerName, totalMinor: 0 };
      prev.totalMinor += val;
      byMemberMap.set(payerId, prev);
    }

    const byCategory = Array.from(byCategoryMap.entries())
      .map(([category, amountMinor]) => ({ category, amountMinor, amount: fromMinor(amountMinor, baseCurrency) }))
      .sort((a, b) => b.amountMinor - a.amountMinor);

    const byMember = Array.from(byMemberMap.values())
      .map((m) => ({ ...m, amount: fromMinor(m.totalMinor, baseCurrency) }))
      .sort((a, b) => b.totalMinor - a.totalMinor);

    // 6-month trend buckets
    const trendBuckets = [];
    for (let i = 5; i >= 0; i -= 1) {
      const d = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() - i, 1));
      const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
      trendBuckets.push({ month: key, totalMinor: 0, amount: 0 });
    }
    const bucketMap = new Map(trendBuckets.map((b) => [b.month, b]));
    for (const exp of trendExpenses) {
      const d = new Date(exp.date || exp.createdAt);
      const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
      const bucket = bucketMap.get(key);
      if (bucket) {
        const val = Number.isFinite(exp.baseAmountMinor) && exp.baseAmountMinor !== null
          ? exp.baseAmountMinor
          : toMinor(exp.amount || 0, baseCurrency);
        bucket.totalMinor += val;
        bucket.amount = fromMinor(bucket.totalMinor, baseCurrency);
      }
    }

    const memberIds = (house.members || []).map((m) => String(m._id));
    const { netBalances, pendingPayments: _pp } = computeNetBalances({
      memberIds,
      expenses: allExpenses,
      settlements,
      baseCurrency,
    });
    const simplifiedDebts = simplifyDebts(netBalances);

    res.json({
      month: monthKey,
      baseCurrency,
      totalMinor,
      totalAmount: fromMinor(totalMinor, baseCurrency),
      expenseCount: monthExpenses.length,
      topCategory: byCategory[0] || null,
      topPayer: byMember[0] || null,
      byCategory,
      byMember,
      monthlyTrend: trendBuckets,
      settlementSummary: {
        netBalances,
        simplifiedDebts,
      },
    });
  })
);

// GET /api/houses/:houseId/ledger/export?format=csv|pdf&from=&to=&month=
router.get(
  '/export',
  authMiddleware,
  requireHouseMember('houseId'),
  asyncHandler(async (req, res) => {
    const house = req.house;
    const baseCurrency = house.baseCurrency || 'INR';
    const format = String(req.query.format || 'csv').toLowerCase();

    if (format !== 'csv' && format !== 'pdf') {
      return res.status(400).json({ message: 'format must be csv or pdf' });
    }

    const filter = { houseId: house._id, deletedAt: null };
    if (typeof req.query.month === 'string' && /^\d{4}-\d{2}$/.test(req.query.month)) {
      const { start, end } = getMonthWindow(`${req.query.month}-01T00:00:00Z`);
      filter.date = { $gte: start, $lt: end };
    } else if (req.query.from || req.query.to) {
      filter.date = {};
      if (req.query.from) filter.date.$gte = new Date(req.query.from);
      if (req.query.to) {
        const toDate = new Date(req.query.to);
        if (/^\d{4}-\d{2}-\d{2}$/.test(String(req.query.to))) {
          toDate.setUTCHours(23, 59, 59, 999);
        }
        filter.date.$lte = toDate;
      }
    }

    const expenses = await Expense.find(filter)
      .sort({ date: -1 })
      .populate('paidBy', 'name username')
      .lean();

    const totalMinor = expenses.reduce((sum, e) => {
      const val = Number.isFinite(e.baseAmountMinor) && e.baseAmountMinor !== null
        ? e.baseAmountMinor
        : toMinor(e.amount || 0, baseCurrency);
      return sum + val;
    }, 0);

    if (format === 'csv') {
      const lines = [
        `# Kin Expense Export - ${house.houseName} (Base Currency: ${baseCurrency})`,
        ['Date', 'Title', 'Category', 'Split Type', 'Paid By', 'Payers', `Amount (${baseCurrency})`, 'Original Currency', 'Original Amount'].join(','),
      ];

      for (const e of expenses) {
        const baseMin = Number.isFinite(e.baseAmountMinor) && e.baseAmountMinor !== null
          ? e.baseAmountMinor
          : toMinor(e.amount || 0, baseCurrency);
        const origCur = e.currency || baseCurrency;
        const origMin = Number.isFinite(e.amountMinor) && e.amountMinor !== null ? e.amountMinor : baseMin;
        const payersStr = Array.isArray(e.payments) && e.payments.length > 0
          ? e.payments.map((p) => p.userId?.name || 'Member').join('; ')
          : (e.paidBy?.name || 'Unknown');
        lines.push([
          csvEscape(new Date(e.date || e.createdAt).toISOString().slice(0, 10)),
          csvEscape(e.title),
          csvEscape(e.category || 'other'),
          csvEscape(e.splitType || 'equal'),
          csvEscape(e.paidBy?.name || 'Unknown'),
          csvEscape(payersStr),
          csvEscape(fromMinor(baseMin, baseCurrency)),
          csvEscape(origCur),
          csvEscape(fromMinor(origMin, origCur)),
        ].join(','));
      }

      lines.push(['', 'TOTAL', '', '', '', '', csvEscape(fromMinor(totalMinor, baseCurrency)), baseCurrency, ''].join(','));

      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="kin-ledger-${house._id}.csv"`);
      return res.send(lines.join('\n'));
    }

    // PDF generation using pdfkit
    const doc = new PDFDocument({ margin: 40, size: 'A4' });
    const chunks = [];
    doc.on('data', (chunk) => chunks.push(chunk));
    const bufferPromise = new Promise((resolve, reject) => {
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);
    });

    doc.fontSize(18).text(`Kin Ledger Report — ${house.houseName}`);
    doc.fontSize(10).fillColor('#555555').text(`Base currency: ${baseCurrency}   |   Total expenses: ${expenses.length}`);
    doc.moveDown();

    doc.fontSize(12).fillColor('#000000').text(`Total: ${formatMoney(totalMinor, baseCurrency)}`);
    doc.moveDown(0.75);

    if (expenses.length === 0) {
      doc.fontSize(10).text('No expenses recorded in this period.');
    } else {
      for (const e of expenses) {
        const baseMin = Number.isFinite(e.baseAmountMinor) && e.baseAmountMinor !== null
          ? e.baseAmountMinor
          : toMinor(e.amount || 0, baseCurrency);
        const dateStr = new Date(e.date || e.createdAt).toISOString().slice(0, 10);
        doc.fontSize(10).text(
          `${dateStr}  |  ${e.title} (${e.category || 'other'})  —  ${e.paidBy?.name || 'Unknown'}  —  ${formatMoney(baseMin, baseCurrency)}`
        );
      }
    }

    doc.end();
    const pdfBuffer = await bufferPromise;
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="kin-ledger-${house._id}.pdf"`);
    return res.send(pdfBuffer);
  })
);

export default router;
