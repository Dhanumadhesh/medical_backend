import { batchRepository, purchaseRepository, saleRepository, settingsRepository } from '../repositories/index.js';
import { PURCHASE_STATUS, SALE_STATUS, STATUS } from '../constants/index.js';
import { dateKey, daysUntil, isExpired } from '../utils/date.js';
import { fromPaise, sumMoney, toPaise } from '../utils/money.js';
import { fefoOrder, isUsable, medicineSummaries, presentBatch } from './stockService.js';
import { expirySummary } from './expiryService.js';
import { presentSale } from './saleService.js';

export function salesTotals(sales) {
  const valid = sales.filter((s) => s.status !== SALE_STATUS.CANCELLED);
  const gross = sumMoney(valid, (s) => s.total);
  const refunds = sumMoney(valid, (s) => s.refundedTotal);
  return { count: valid.length, grossAmount: gross, refunds, netAmount: fromPaise(toPaise(gross) - toPaise(refunds)) };
}

export async function adminDashboard(user) {
  const today = dateKey();
  const medicines = await medicineSummaries(today);
  const batches = await batchRepository.findAll();
  const activeIds = new Set(medicines.filter((m) => m.status === STATUS.ACTIVE).map((m) => m.id));
  const usable = batches.filter((b) => activeIds.has(b.medicineId) && isUsable(b, today));
  const expired = batches.filter((b) => b.quantity > 0 && isExpired(b.expiryDate, today));
  const sales = (await saleRepository.findAll()).filter((s) => dateKey(s.date) === today);
  const purchases = await purchaseRepository.findAll();
  const received = purchases.filter((p) => p.status === PURCHASE_STATUS.RECEIVED && dateKey(p.receivedAt) === today);
  const { buckets, cumulative } = await expirySummary(user);

  return {
    asOf: today,
    totalMedicines: medicines.length,
    totalAvailableStock: usable.reduce((sum, b) => sum + b.quantity, 0),
    activeBatches: usable.length,
    lowStockMedicines: medicines.filter((m) => m.lowStock).length,
    expiredMedicines: new Set(expired.map((b) => b.medicineId)).size,
    expiringSoon: { buckets: { days1to30: buckets.days1to30, days31to60: buckets.days31to60, days61to90: buckets.days61to90 }, cumulative },
    today: {
      sales: salesTotals(sales),
      purchases: {
        receivedCount: received.length,
        receivedAmount: sumMoney(received, (p) => p.total),
        pendingDrafts: purchases.filter((p) => p.status === PURCHASE_STATUS.DRAFT).length,
      },
    },
  };
}

export async function staffDashboard(user) {
  const today = dateKey();
  const { expiringSoonDays } = await settingsRepository.get();
  const medicines = await medicineSummaries(today);
  const activeNames = new Map(medicines.filter((m) => m.status === STATUS.ACTIVE).map((m) => [m.id, m.name]));
  const own = await saleRepository.findAll({ staffId: user.id });
  const todays = salesTotals(own.filter((s) => dateKey(s.date) === today));
  const expiring = (await batchRepository.findAll())
    .filter((b) => activeNames.has(b.medicineId) && isUsable(b, today) && daysUntil(b.expiryDate, today) <= expiringSoonDays)
    .sort(fefoOrder);
  const low = medicines.filter((m) => m.lowStock);

  return {
    asOf: today,
    todaySalesCount: todays.count,
    todaySalesAmount: todays.netAmount,
    medicinesAvailableForSale: medicines.filter((m) => m.availableStock > 0).length,
    lowStockAlerts: { count: low.length, items: low.slice(0, 5).map(({ id, name, availableStock, reorderLevel }) => ({ id, name, availableStock, reorderLevel })) },
    expiringSoonAlerts: { windowDays: expiringSoonDays, count: expiring.length, items: expiring.slice(0, 5).map((b) => ({ medicineName: activeNames.get(b.medicineId), ...presentBatch(b, user.role, today) })) },
    recentTransactions: own.sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5).map((s) => presentSale(s, user)),
  };
}
