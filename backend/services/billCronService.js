import RecurringBill from '../models/RecurringBill.js';
import House from '../models/House.js';
import { notify } from './notificationService.js';
import { formatMoney } from '../utils/money.js';

export function advanceDueDate(dateInput, frequency, intervalDays = 30) {
  const d = new Date(dateInput);
  if (frequency === 'weekly') {
    d.setUTCDate(d.getUTCDate() + 7);
  } else if (frequency === 'monthly') {
    d.setUTCMonth(d.getUTCMonth() + 1);
  } else if (frequency === 'yearly') {
    d.setUTCFullYear(d.getUTCFullYear() + 1);
  } else {
    d.setUTCDate(d.getUTCDate() + Math.max(1, Number(intervalDays) || 30));
  }
  return d;
}

/**
 * Generates upcoming bill instances (within 7 days ahead) and sends
 * deduped `bill_due_soon` notifications at 3 days and 1 day before dueDate.
 */
export async function runBillCron(now = new Date()) {
  const horizon = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
  const bills = await RecurringBill.find({ active: true });

  let generated = 0;
  let notified = 0;

  for (const bill of bills) {
    let changed = false;

    // Generate next upcoming instance if nextDueDate <= horizon
    while (bill.nextDueDate && new Date(bill.nextDueDate) <= horizon) {
      const targetIso = new Date(bill.nextDueDate).toISOString().slice(0, 10);
      const exists = bill.instances.some(
        (inst) => new Date(inst.dueDate).toISOString().slice(0, 10) === targetIso
      );
      if (!exists) {
        bill.instances.push({
          dueDate: new Date(bill.nextDueDate),
          amountMinor: bill.isVariable ? null : bill.amountMinor,
          status: 'upcoming',
        });
        generated += 1;
        changed = true;
      }
      bill.nextDueDate = advanceDueDate(bill.nextDueDate, bill.frequency, bill.intervalDays);
      changed = true;
    }

    if (changed) {
      await bill.save();
    }

    // Check upcoming instances for 3-day and 1-day reminders
    const house = await House.findById(bill.houseId).select('adminId members').lean();
    if (!house) continue;
    const recipientIds = [house.adminId, ...(house.members || [])];

    for (const inst of bill.instances) {
      if (inst.status !== 'upcoming') continue;
      const msLeft = new Date(inst.dueDate).getTime() - now.getTime();
      const daysLeft = Math.ceil(msLeft / (24 * 60 * 60 * 1000));

      for (const triggerDay of [3, 1]) {
        if (daysLeft >= 0 && daysLeft <= triggerDay) {
          const dedupeKey = `bill_due_soon:${bill._id}:${inst._id}:${triggerDay}d`;
          const amountLabel = inst.amountMinor !== null
            ? formatMoney(inst.amountMinor, bill.currency)
            : 'Variable amount';
          const res = await notify(recipientIds, {
            houseId: bill.houseId,
            type: 'bill_due_soon',
            title: `${bill.name} due ${daysLeft === 0 ? 'today' : `in ${daysLeft}d`}`,
            body: `${amountLabel} · Due ${new Date(inst.dueDate).toLocaleDateString()}`,
            link: { route: '/ledger', entityType: 'bill', entityId: bill._id },
            dedupeKey,
          });
          notified += res.created || 0;
        }
      }
    }
  }

  return { generated, notified };
}
