import ServiceReminder from '../models/ServiceReminder.js';
import House from '../models/House.js';
import { notify } from './notificationService.js';

/**
 * Emits deduped:
 *  - `service_due` when recurring ServiceReminder is due within 3 days (or overdue)
 */
export async function runHouseMgmtCron(now = new Date()) {
  const in3Days = new Date(now.getTime() + 3 * 24 * 60 * 60 * 1000);

  let serviceAlerts = 0;

  const houseCache = new Map();
  async function getHouseRecipients(houseId) {
    const key = String(houseId);
    if (!houseCache.has(key)) {
      const house = await House.findById(houseId).select('adminId members').lean();
      houseCache.set(key, house);
    }
    const h = houseCache.get(key);
    if (!h) return [];
    return [h.adminId, ...(h.members || [])];
  }

  // Service reminders due within 3 days
  const services = await ServiceReminder.find({
    active: true,
    nextDueDate: { $lte: in3Days },
  }).lean();

  for (const svc of services) {
    const recipients = await getHouseRecipients(svc.houseId);
    const dueIso = new Date(svc.nextDueDate).toISOString().slice(0, 10);
    const res = await notify(recipients, {
      houseId: svc.houseId,
      type: 'service_due',
      title: `Service due: ${svc.title}`,
      body: `Scheduled for ${new Date(svc.nextDueDate).toLocaleDateString()}`,
      link: { route: '/house', entityType: 'maintenance', entityId: svc._id },
      dedupeKey: `service_due:${svc._id}:${dueIso}`,
    });
    serviceAlerts += res.created || 0;
  }

  return { serviceAlerts };
}
