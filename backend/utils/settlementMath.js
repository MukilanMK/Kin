import { distributeMinor, toMinor } from './money.js';

/**
 * Compute deterministic integer minor-unit splits for an expense.
 * Ensures splits always sum strictly to `totalMinor`.
 * splitType 'none' returns an empty array (no debts generated).
 */
export function computeExpenseSplits(totalMinor, splitType = 'equal', participants = []) {
  const total = Math.round(Number(totalMinor));
  if (!Number.isFinite(total) || total < 0) {
    throw new Error('Expense total must be a non-negative integer');
  }

  // 'none' split: household expense — no debt rows generated
  if (splitType === 'none') return [];

  if (!Array.isArray(participants) || participants.length === 0) {
    throw new Error('At least one participant is required');
  }

  if (splitType === 'equal') {
    const amounts = distributeMinor(total, participants.length);
    return participants.map((p, idx) => ({
      userId: String(p.userId),
      amountMinor: amounts[idx],
      shareValue: 1,
    }));
  }

  if (splitType === 'percentage') {
    const pcts = participants.map((p) => Number(p.shareValue ?? p.percentage ?? 0));
    if (pcts.some((v) => !Number.isFinite(v) || v < 0)) {
      throw new Error('Percentages must be non-negative numbers');
    }
    const sum = pcts.reduce((a, b) => a + b, 0);
    if (Math.abs(sum - 100) > 0.05) {
      throw new Error('Percentages must total 100%');
    }
    const amounts = distributeMinor(total, pcts);
    return participants.map((p, idx) => ({
      userId: String(p.userId),
      amountMinor: amounts[idx],
      shareValue: pcts[idx],
    }));
  }

  if (splitType === 'shares') {
    const shares = participants.map((p) => Number(p.shareValue ?? p.shares ?? 1));
    if (shares.some((v) => !Number.isFinite(v) || v <= 0)) {
      throw new Error('Share weights must be positive numbers');
    }
    const amounts = distributeMinor(total, shares);
    return participants.map((p, idx) => ({
      userId: String(p.userId),
      amountMinor: amounts[idx],
      shareValue: shares[idx],
    }));
  }

  if (splitType === 'custom') {
    const customAmounts = participants.map((p) => Math.round(Number(p.amountMinor ?? 0)));
    if (customAmounts.some((v) => !Number.isFinite(v) || v < 0)) {
      throw new Error('Custom split amounts must be non-negative');
    }
    const sum = customAmounts.reduce((a, b) => a + b, 0);
    if (sum !== total) {
      throw new Error('Custom split amounts must equal the expense total');
    }
    return participants.map((p, idx) => ({
      userId: String(p.userId),
      amountMinor: customAmounts[idx],
      shareValue: customAmounts[idx],
    }));
  }

  throw new Error(`Unsupported splitType: ${splitType}`);
}

/**
 * Compute per-member net balances (in house baseCurrency minor units).
 *
 * Balance rules:
 *   • splitType 'none' → skipped entirely (no credits, no debits)
 *   • partially paid expense (paymentStatus 'partial') → skipped from balances;
 *     returned in `pendingPayments` list instead
 *   • fully paid split expense → each payer credited by payment.amountMinor
 *     (converted to base via fxRate); each participant debited by their split share
 *   • legacy expense (no payments array, paidBy set) → old single-payer logic
 *
 * Returns { netBalances, pendingPayments }
 */
export function computeNetBalances({ memberIds = [], expenses = [], settlements = [], baseCurrency = 'INR' }) {
  const balances = new Map();
  const pendingPayments = [];

  const ensure = (id) => {
    const str = String(id);
    if (!balances.has(str)) balances.set(str, 0);
    return str;
  };

  for (const mId of memberIds) ensure(mId);

  for (const exp of expenses) {
    if (exp.deletedAt) continue;

    // 'none' split → household expense; skip balances entirely
    if (exp.splitType === 'none') continue;

    const total = Number.isFinite(exp.baseAmountMinor) && exp.baseAmountMinor !== null
      ? Math.round(exp.baseAmountMinor)
      : toMinor(exp.amount || 0, exp.currency || baseCurrency);

    // Determine payment status
    const hasPaymentsArray = Array.isArray(exp.payments) && exp.payments.length > 0;

    if (hasPaymentsArray) {
      const paidMinor = exp.payments.reduce((s, p) => s + (p.amountMinor || 0), 0);
      const isPartial = paidMinor < total;

      if (isPartial) {
        // Exclude from balances; surface in pending payments instead
        pendingPayments.push({
          expenseId: String(exp._id),
          title: exp.title,
          totalMinor: total,
          paidMinor,
          remainingMinor: total - paidMinor,
          currency: exp.currency || baseCurrency,
          date: exp.date,
          participants: (exp.splits || []).map((s) => ({
            userId: String(s.userId?._id || s.userId),
            amountMinor: s.amountMinor,
          })),
        });
        continue;
      }

      // Fully paid: credit each payer by what they paid (converted to base currency)
      const rate = Number.isFinite(exp.fxRate) && exp.fxRate > 0 ? exp.fxRate : 1;
      for (const payment of exp.payments) {
        const payerId = ensure(payment.userId?._id || payment.userId);
        // payment is stored in expense currency; convert to base
        const creditMinor = exp.currency === baseCurrency
          ? Math.round(payment.amountMinor)
          : Math.round(payment.amountMinor * rate);
        balances.set(payerId, balances.get(payerId) + creditMinor);
      }
    } else {
      // Legacy path: single paidBy, no payments array
      if (exp.paidBy) {
        const payer = ensure(exp.paidBy._id || exp.paidBy);
        balances.set(payer, balances.get(payer) + total);
      }
    }

    // Debit each participant by their split share
    const splits = Array.isArray(exp.splits) && exp.splits.length > 0
      ? exp.splits
      : (() => {
        if (memberIds.length === 0) return [];
        const parts = distributeMinor(total, memberIds.length);
        return memberIds.map((mId, idx) => ({ userId: mId, amountMinor: parts[idx] }));
      })();

    for (const s of splits) {
      const uid = ensure(s.userId?._id || s.userId);
      balances.set(uid, balances.get(uid) - Math.round(s.amountMinor || 0));
    }
  }

  for (const st of settlements) {
    if (st.status && st.status !== 'confirmed') continue;
    const amount = Math.round(st.amountMinor || 0);
    if (amount <= 0) continue;
    const payer = ensure(st.payerId?._id || st.payerId);
    const receiver = ensure(st.receiverId?._id || st.receiverId);
    balances.set(payer, balances.get(payer) + amount);
    balances.set(receiver, balances.get(receiver) - amount);
  }

  return {
    netBalances: Object.fromEntries(balances.entries()),
    pendingPayments,
  };
}

/**
 * Greedy minimum-transfer debt simplification.
 * Input: { [userId]: netMinor }  (the netBalances object from computeNetBalances)
 * Output: [{ from, to, amountMinor }]
 */
export function simplifyDebts(netBalances = {}) {
  const creditors = [];
  const debtors = [];

  for (const [userId, rawNet] of Object.entries(netBalances)) {
    const net = Math.round(rawNet || 0);
    if (net > 0) creditors.push({ userId, amount: net });
    else if (net < 0) debtors.push({ userId, amount: -net });
  }

  creditors.sort((a, b) => b.amount - a.amount || a.userId.localeCompare(b.userId));
  debtors.sort((a, b) => b.amount - a.amount || a.userId.localeCompare(b.userId));

  const transfers = [];
  let i = 0;
  let j = 0;

  while (i < debtors.length && j < creditors.length) {
    const d = debtors[i];
    const c = creditors[j];
    const amountMinor = Math.min(d.amount, c.amount);

    if (amountMinor > 0) {
      transfers.push({ from: d.userId, to: c.userId, amountMinor });
    }

    d.amount -= amountMinor;
    c.amount -= amountMinor;

    if (d.amount === 0) i += 1;
    if (c.amount === 0) j += 1;
  }

  return transfers;
}
