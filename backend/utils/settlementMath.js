import { distributeMinor, toMinor } from './money.js';

/**
 * Compute deterministic integer minor-unit splits for an expense.
 * Ensures splits always sum strictly to `totalMinor`.
 */
export function computeExpenseSplits(totalMinor, splitType = 'equal', participants = []) {
  const total = Math.round(Number(totalMinor));
  if (!Number.isFinite(total) || total < 0) {
    throw new Error('Expense total must be a non-negative integer');
  }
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
 * Positive balance = others owe this member. Negative balance = this member owes others.
 */
export function computeNetBalances({ memberIds = [], expenses = [], settlements = [], baseCurrency = 'INR' }) {
  const balances = new Map();
  const ensure = (id) => {
    const str = String(id);
    if (!balances.has(str)) balances.set(str, 0);
    return str;
  };

  for (const mId of memberIds) ensure(mId);

  for (const exp of expenses) {
    if (exp.deletedAt) continue;
    const total = Number.isFinite(exp.baseAmountMinor) && exp.baseAmountMinor !== null
      ? Math.round(exp.baseAmountMinor)
      : toMinor(exp.amount || 0, exp.currency || baseCurrency);

    if (exp.paidBy) {
      const payer = ensure(exp.paidBy._id || exp.paidBy);
      balances.set(payer, balances.get(payer) + total);
    }

    const splits = Array.isArray(exp.splits) && exp.splits.length > 0
      ? exp.splits
      : (() => {
        if (memberIds.length === 0) return [];
        const parts = distributeMinor(total, memberIds.length);
        return memberIds.map((mId, idx) => ({ userId: mId, amountMinor: parts[idx] }));
      })();

    for (const s of splits) {
      const uid = ensure(s.userId._id || s.userId);
      balances.set(uid, balances.get(uid) - Math.round(s.amountMinor || 0));
    }
  }

  for (const st of settlements) {
    if (st.status && st.status !== 'confirmed') continue;
    const amount = Math.round(st.amountMinor || 0);
    if (amount <= 0) continue;
    const payer = ensure(st.payerId._id || st.payerId);
    const receiver = ensure(st.receiverId._id || st.receiverId);
    balances.set(payer, balances.get(payer) + amount);
    balances.set(receiver, balances.get(receiver) - amount);
  }

  return Object.fromEntries(balances.entries());
}

/**
 * Greedy minimum-transfer debt simplification.
 * Input: { [userId]: netMinor }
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
