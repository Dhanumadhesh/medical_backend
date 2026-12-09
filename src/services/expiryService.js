import { adjustmentRepository, batchRepository, saleRepository, settingsRepository } from '../repositories/index.js';
import { ROLES, SALE_STATUS, STATUS } from '../constants/index.js';
import { addDays, dateKey, daysUntil, expiryBucket, inRange, isExpired } from '../utils/date.js';
import { multiply, sumMoney } from '../utils/money.js';
import { paginate } from '../utils/list.js';
import { fefoOrder, medicineSummaries, presentBatch } from './stockService.js';

const BUCKETS = ['expired', 'days1to30', 'days31to60', 'days61to90'];

/** Every batch physically holding units (inactive ones included: they still carry risk). */
async function stockedBatches() {
  return (await batchRepository.findAll()).filter((b) => b.quantity > 0);
}

const totals = (batches) => ({
  batches: batches.length,
  units: batches.reduce((sum, b) => sum + b.quantity, 0),
  costValue: sumMoney(batches, (b) => multiply(b.purchasePrice, b.quantity)),
  retailValue: sumMoney(batches, (b) => multiply(b.sellingPrice, b.quantity)),
});

export async function expirySummary(user) {
  const today = dateKey();
  const batches = await stockedBatches();
  // A medicine counts once among the expiring buckets: in that of its earliest unexpired batch.
  const earliest = new Map();
  for (const b of batches.filter((x) => !isExpired(x.expiryDate, today)).sort(fefoOrder)) {
    if (!earliest.has(b.medicineId)) earliest.set(b.medicineId, expiryBucket(b.expiryDate, today));
  }
  const buckets = Object.fromEntries(BUCKETS.map((name) => {
    const list = batches.filter((b) => expiryBucket(b.expiryDate, today) === name);
    const medicines = name === 'expired' ? new Set(list.map((b) => b.medicineId)).size : [...earliest.values()].filter((x) => x === name).length;
    const data = { medicines, ...totals(list) };
    if (user.role !== ROLES.ADMIN) delete data.costValue;
    return [name, data];
  }));
  const within = (days) => {
    const list = batches.filter((b) => !isExpired(b.expiryDate, today) && daysUntil(b.expiryDate, today) <= days);
    return { medicines: new Set(list.map((b) => b.medicineId)).size, batches: list.length, units: totals(list).units };
  };
  return { asOf: today, buckets, cumulative: { within30: within(30), within60: within(60), within90: within(90) } };
}

/** window: "expired", or 30/60/90 meaning 1..N days (cumulative, never includes expired). */
export async function expiringBatches(user, { window = '90', medicineId, ...page }) {
  const today = dateKey();
  const names = Object.fromEntries((await medicineSummaries(today)).map((m) => [m.id, m.name]));
  const items = (await stockedBatches()).filter((b) => {
    if (medicineId && b.medicineId !== medicineId) return false;
    if (window === 'expired') return isExpired(b.expiryDate, today);
    return !isExpired(b.expiryDate, today) && daysUntil(b.expiryDate, today) <= Number(window);
  });
  const result = paginate(items.sort(fefoOrder), page);
  return { ...result, items: result.items.map((b) => ({ medicineName: names[b.medicineId], ...presentBatch(b, user.role, today) })) };
}

/** Average units sold per day over the lookback period, net of returns. */
export async function averageDailySales(lookbackDays, today = dateKey()) {
  const from = addDays(1 - lookbackDays, today);
  const units = new Map();
  for (const sale of await saleRepository.findAll()) {
    if (sale.status === SALE_STATUS.CANCELLED || !inRange(dateKey(sale.date), from, today)) continue;
    for (const i of sale.items) units.set(i.medicineId, (units.get(i.medicineId) ?? 0) + i.quantity - i.returnedQuantity);
  }
  return new Map([...units].map(([id, total]) => [id, total / lookbackDays]));
}

/**
 * Projects FEFO consumption at the recent sales rate to find units likely to remain at expiry.
 * These are ESTIMATES; actual losses are reported separately.
 */
export async function riskAnalysis({ horizonDays = 90 }) {
  const today = dateKey();
  const { salesLookbackDays } = await settingsRepository.get();
  const demand = await averageDailySales(salesLookbackDays, today);
  const medicines = await medicineSummaries(today);
  const stocked = await stockedBatches();
  const items = [];

  for (const medicine of medicines) {
    const rate = demand.get(medicine.id) ?? 0;
    let consumedByEarlierBatches = 0;
    const own = stocked
      .filter((b) => b.medicineId === medicine.id && !isExpired(b.expiryDate, today))
      .sort(fefoOrder);
    for (const batch of own) {
      const daysRemaining = daysUntil(batch.expiryDate, today);
      const sellable = batch.status === STATUS.ACTIVE && medicine.status === STATUS.ACTIVE;
      const capacity = sellable ? Math.max(0, Math.floor(rate * daysRemaining - consumedByEarlierBatches)) : 0;
      const sold = Math.min(batch.quantity, capacity);
      consumedByEarlierBatches += sold;
      const unsold = batch.quantity - sold;
      if (daysRemaining > horizonDays || !unsold) continue;
      items.push({
        medicineId: medicine.id, medicineName: medicine.name, batchId: batch.id, batchNo: batch.batchNo,
        expiryDate: batch.expiryDate, daysRemaining, quantity: batch.quantity,
        averageDailySales: Math.round(rate * 100) / 100,
        estimatedUnsoldUnits: unsold,
        estimatedLossAtCost: multiply(batch.purchasePrice, unsold),
      });
    }
  }

  const expiredOnHand = stocked.filter((b) => isExpired(b.expiryDate, today));
  const writtenOff = (await adjustmentRepository.findAll({ type: 'EXPIRED_REMOVAL' }));
  return {
    asOf: today,
    actual: {
      expiredStockOnHand: totals(expiredOnHand),
      writtenOffToDate: { units: writtenOff.reduce((s, a) => s - a.change, 0), costValue: sumMoney(writtenOff, (a) => a.costImpact) },
    },
    estimate: {
      note: `Projection from average sales over the last ${salesLookbackDays} days. Not a realised loss.`,
      horizonDays,
      totalEstimatedUnsoldUnits: items.reduce((s, i) => s + i.estimatedUnsoldUnits, 0),
      totalEstimatedLossAtCost: sumMoney(items, (i) => i.estimatedLossAtCost),
      items: items.sort((a, b) => a.daysRemaining - b.daysRemaining),
    },
  };
}
