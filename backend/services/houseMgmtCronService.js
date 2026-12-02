import HouseDocument from '../models/HouseDocument.js';
import HouseholdAsset from '../models/HouseholdAsset.js';
import ServiceReminder from '../models/ServiceReminder.js';
import House from '../models/House.js';
import { notify } from './notificationService.js';

/**
 * Emits deduped:
 *  - `warranty_expiring` at 30 days and 7 days before expiry for HouseDocument & HouseholdAsset
 *  - `service_due` when recurring ServiceReminder is due within 3 days (or overdue)
 */
export async function runHouseMgmtCron(now = new Date()) {
  const in30Days = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
  const in3Days = new Date(now.getTime() + 3 * 24 * 60 * 60 * 1000);

  let warrantyAlerts = 0;
  let serviceAlerts = 0;

  const houseCache = new Map();
  async function getHouseRecipients(houseId, adminsOnly = false) {
    const key = String(houseId);
    if (!houseCache.has(key)) {
      const house = await House.findById(houseId).select('adminId members memberRoles').lean();
      houseCache.set(key, house);
    }
    const h = houseCache.get(key);
    if (!h) return [];
    if (adminsOnly) {
      const admins = new Set([String(h.adminId)]);
      for (const r of h.memberRoles || []) {
        if (r.role === 'admin') admins.add(String(r.userId));
      }
      return Array.from(admins);
    }
    return [h.adminId, ...(h.members || [])];
  }

  // 1. Household assets warranty expiry (30d & 7d)
  const assets = await HouseholdAsset.find({
    warrantyExpiry: { $gte: now, $lte: in30Days },
  }).lean();

  for (const asset of assets) {
    const daysLeft = Math.ceil((new Date(asset.warrantyExpiry).getTime() - now.getTime()) / (24 * 60 * 60 * 1000));
    const recipients = await getHouseRecipients(asset.houseId, false);
    for (const threshold of [30, 7]) {
      if (daysLeft <= threshold) {
        const res = await notify(recipients, {
          houseId: asset.houseId,
          type: 'warranty_expiring',
          title: `Warranty expiring (${daysLeft}d): ${asset.name}`,
          body: `Expires ${new Date(asset.warrantyExpiry).toLocaleDateString()}`,
          link: { route: '/house', entityType: 'asset', entityId: asset._id },
          dedupeKey: `warranty_expiring:asset:${asset._id}:${threshold}d`,
        });
        warrantyAlerts += res.created || 0;
      }
    }
  }

  // 2. Document vault expiry / renewal (30d & 7d, respecting admins-only visibility)
  const docs = await HouseDocument.find({
    expiryDate: { $gte: now, $lte: in30Days },
  }).lean();

  for (const doc of docs) {
    const daysLeft = Math.ceil((new Date(doc.expiryDate).getTime() - now.getTime()) / (24 * 60 * 60 * 1000));
    const recipients = await getHouseRecipients(doc.houseId, doc.visibility === 'admins');
    for (const threshold of [30, 7]) {
      if (daysLeft <= threshold) {
        const res = await notify(recipients, {
          houseId: doc.houseId,
          type: 'warranty_expiring',
          title: `Document renewal (${daysLeft}d): ${doc.title}`,
          body: `Expires ${new Date(doc.expiryDate).toLocaleDateString()}`,
          link: { route: '/house', entityType: 'document', entityId: doc._id },
          dedupeKey: `warranty_expiring:doc:${doc._id}:${threshold}d`,
        });
        warrantyAlerts += res.created || 0;
      }
    }
  }

  // 3. Service reminders due within 3 days
  const services = await ServiceReminder.find({
    active: true,
    nextDueDate: { $lte: in3Days },
  }).lean();

  for (const svc of services) {
    const recipients = await getHouseRecipients(svc.houseId, false);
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

  return { warrantyAlerts, serviceAlerts };
}
