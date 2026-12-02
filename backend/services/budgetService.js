import Budget from '../models/Budget.js';
import Expense from '../models/Expense.js';
import { formatMoney } from '../utils/money.js';
import { notify } from './notificationService.js';

export function getMonthWindow(dateInput = new Date()) {
  const d = new Date(dateInput);
  const year = d.getUTCFullYear();
  const month = d.getUTCMonth();
  const start = new Date(Date.UTC(year, month, 1, 0, 0, 0, 0));
  const end = new Date(Date.UTC(year, month + 1, 1, 0, 0, 0, 0));
  const monthKey = `${year}-${String(month + 1).padStart(2, '0')}`;
  return { start, end, monthKey };
}

/**
 * Evaluate monthly budgets (category + '__overall__') for a house
 * and emit deduped `budget_warning` notifications at 80% and 100%.
 */
export async function checkBudgetThresholds(house, category, date = new Date()) {
  const budgets = await Budget.find({
    houseId: house._id,
    category: { $in: [String(category || 'other').toLowerCase(), '__overall__'] },
  }).lean();

  if (budgets.length === 0) return [];

  const { start, end, monthKey } = getMonthWindow(date);
  const monthExpenses = await Expense.find({
    houseId: house._id,
    deletedAt: null,
    date: { $gte: start, $lt: end },
  }).select('category baseAmountMinor amount').lean();

  let overallMinor = 0;
  const byCategory = new Map();
  for (const exp of monthExpenses) {
    const val = Number.isFinite(exp.baseAmountMinor) ? exp.baseAmountMinor : Math.round((exp.amount || 0) * 100);
    overallMinor += val;
    const cat = String(exp.category || 'other').toLowerCase();
    byCategory.set(cat, (byCategory.get(cat) || 0) + val);
  }

  const baseCurrency = house.baseCurrency || 'INR';
  const recipientIds = [house.adminId, ...(house.members || [])];
  const triggered = [];

  for (const b of budgets) {
    const spent = b.category === '__overall__' ? overallMinor : (byCategory.get(b.category) || 0);
    const ratio = spent / b.limitMinor;
    const label = b.category === '__overall__' ? 'Overall monthly budget' : `${b.category} budget`;

    for (const threshold of [80, 100]) {
      if (ratio >= threshold / 100) {
        const dedupeKey = `budget_warning:${house._id}:${b.category}:${monthKey}:${threshold}`;
        await notify(recipientIds, {
          houseId: house._id,
          type: 'budget_warning',
          title: threshold === 100 ? `${label} reached 100%` : `${label} at ${threshold}%`,
          body: `${formatMoney(spent, baseCurrency)} spent of ${formatMoney(b.limitMinor, baseCurrency)} limit.`,
          link: { route: '/ledger', entityType: 'budget', entityId: b._id },
          dedupeKey,
        });
        triggered.push({ category: b.category, threshold, spent, limit: b.limitMinor });
      }
    }
  }

  return triggered;
}
