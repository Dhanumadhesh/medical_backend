// Alerts are derived from live data; only each user's read markers are stored.
import { batchRepository, notificationReadRepository, purchaseRepository, settingsRepository } from '../repositories/index.js';
import { runInTransaction } from '../repositories/transaction.js';
import { PURCHASE_STATUS } from '../constants/index.js';
import { dateKey, daysUntil, isExpired } from '../utils/date.js';
import { notFound } from '../utils/errors.js';
import { paginate } from '../utils/list.js';
import { medicineSummaries } from './stockService.js';

async function currentAlerts() {
  const today = dateKey();
  const { expiringSoonDays } = await settingsRepository.get();
  const medicines = await medicineSummaries(today);
  const names = new Map(medicines.map((m) => [m.id, m.name]));
  const alerts = medicines.filter((m) => m.lowStock).map((m) => ({
    id: `low:${m.id}:${m.availableStock ? 'low' : 'out'}`, type: 'LOW_STOCK',
    message: `${m.name}: ${m.availableStock} usable units (reorder level ${m.reorderLevel})`,
  }));
  for (const b of (await batchRepository.findAll()).filter((x) => x.quantity > 0)) {
    if (isExpired(b.expiryDate, today)) {
      alerts.push({ id: `expired:${b.id}`, type: 'EXPIRED_STOCK', message: `${names.get(b.medicineId)} batch ${b.batchNo} has expired (${b.quantity} units)` });
    } else if (daysUntil(b.expiryDate, today) <= expiringSoonDays) {
      alerts.push({ id: `expiring:${b.id}`, type: 'EXPIRING_SOON', message: `${names.get(b.medicineId)} batch ${b.batchNo} expires in ${daysUntil(b.expiryDate, today)} days` });
    }
  }
  for (const p of await purchaseRepository.findAll({ status: PURCHASE_STATUS.DRAFT })) {
    alerts.push({ id: `pending:${p.id}`, type: 'PENDING_APPROVAL', message: `Purchase ${p.invoiceNo} is waiting to be received or cancelled` });
  }
  return alerts;
}

export async function listNotifications(user, { type, read, ...page }) {
  const readIds = new Set((await notificationReadRepository.findAll({ userId: user.id })).map((r) => r.notificationId));
  const all = (await currentAlerts()).map((a) => ({ ...a, read: readIds.has(a.id) }));
  const items = all.filter((a) => (!type || a.type === type) && (read === undefined || a.read === read));
  return { unreadCount: all.filter((a) => !a.read).length, ...paginate(items, page) };
}

/** Marks one alert (id) or all current alerts as read or unread. */
export const setRead = (user, id, read) =>
  runInTransaction(async () => {
    const ids = (await currentAlerts()).map((a) => a.id);
    if (id && !ids.includes(id)) throw notFound('Notification');
    const targets = id ? [id] : ids;
    for (const notificationId of targets) {
      const marker = await notificationReadRepository.findOne({ userId: user.id, notificationId });
      if (read && !marker) await notificationReadRepository.create({ userId: user.id, notificationId });
      if (!read && marker) await notificationReadRepository.remove(marker.id);
    }
    return { updated: targets.length, read };
  });
