import { adjustmentRepository, batchRepository, purchaseRepository, saleRepository, settingsRepository, supplierRepository } from '../repositories/index.js';
import { PURCHASE_STATUS, ROLES, SALE_STATUS } from '../constants/index.js';
import { addDays, dateKey, daysUntil, inRange, isExpired } from '../utils/date.js';
import { fromPaise, multiply, sumMoney, toPaise } from '../utils/money.js';
import { paginate } from '../utils/list.js';
import { fefoOrder, medicineSummaries, presentBatch } from './stockService.js';
import { salesTotals } from './dashboardService.js';

const batchRows = async (keep = () => true) => {
  const names = new Map((await medicineSummaries()).map((m) => [m.id, m.name]));
  return (await batchRepository.findAll())
    .filter((b) => b.quantity > 0 && keep(b))
    .sort(fefoOrder)
    .map((b) => ({ medicineName: names.get(b.medicineId), ...presentBatch(b, ROLES.ADMIN), costValue: multiply(b.purchasePrice, b.quantity) }));
};
const salesIn = async (from, to) => (await saleRepository.findAll()).filter((s) => s.status !== SALE_STATUS.CANCELLED && inRange(dateKey(s.date), from, to));
const receivedIn = async (from, to) => (await purchaseRepository.findAll({ status: PURCHASE_STATUS.RECEIVED })).filter((p) => inRange(p.purchaseDate, from, to));

async function movement(from = addDays(-29), to = dateKey()) {
  const units = new Map();
  for (const sale of await salesIn(from, to)) {
    for (const i of sale.items) units.set(i.medicineId, (units.get(i.medicineId) ?? 0) + i.quantity - i.returnedQuantity);
  }
  return (await medicineSummaries()).map((m) => ({ medicineId: m.id, name: m.name, unitsSold: units.get(m.id) ?? 0, availableStock: m.availableStock }));
}

// Each report returns { rows, summary }. `from` and `to` apply to the dated reports.
export const reports = {
  'current-stock': async () => {
    const rows = (await medicineSummaries()).map(({ id, code, name, category, availableStock, expiredStock, reorderLevel, status }) => ({ id, code, name, category, availableStock, expiredStock, reorderLevel, status }));
    return { rows, summary: { availableUnits: rows.reduce((s, r) => s + r.availableStock, 0) } };
  },
  'batch-inventory': async () => ({ rows: await batchRows() }),
  expired: async () => {
    const rows = await batchRows((b) => isExpired(b.expiryDate));
    return { rows, summary: { costValue: sumMoney(rows, (r) => r.costValue) } };
  },
  'expiring-soon': async ({ days }) => {
    const window = days ?? (await settingsRepository.get()).expiringSoonDays;
    const rows = await batchRows((b) => !isExpired(b.expiryDate) && daysUntil(b.expiryDate) <= window);
    return { rows, summary: { days: window, costValue: sumMoney(rows, (r) => r.costValue) } };
  },
  'low-stock': async () => ({ rows: (await medicineSummaries()).filter((m) => m.lowStock) }),
  purchases: async ({ from, to }) => {
    const rows = await receivedIn(from, to);
    return { rows, summary: { count: rows.length, amount: sumMoney(rows, (p) => p.total) } };
  },
  sales: async ({ from, to }) => {
    const rows = await salesIn(from, to);
    return { rows, summary: salesTotals(rows) };
  },
  'supplier-purchases': async ({ from, to }) => {
    const purchases = await receivedIn(from, to);
    const rows = (await supplierRepository.findAll()).map((s) => {
      const own = purchases.filter((p) => p.supplierId === s.id);
      return { supplierId: s.id, name: s.name, purchaseCount: own.length, amount: sumMoney(own, (p) => p.total) };
    });
    return { rows };
  },
  'stock-adjustments': async ({ from, to }) => ({ rows: (await adjustmentRepository.findAll()).filter((a) => inRange(dateKey(a.date), from, to)) }),
  'inventory-valuation': async () => {
    const all = await batchRows();
    const rows = all.map((b) => ({ ...b, retailValue: multiply(b.sellingPrice, b.quantity) }));
    const good = rows.filter((r) => !isExpired(r.expiryDate));
    return { rows, summary: { usableCostValue: sumMoney(good, (r) => r.costValue), usableRetailValue: sumMoney(good, (r) => r.retailValue), expiredCostValue: sumMoney(rows.filter((r) => isExpired(r.expiryDate)), (r) => r.costValue) } };
  },
  'best-selling': async ({ from, to }) => ({ rows: (await movement(from, to)).filter((r) => r.unitsSold > 0).sort((a, b) => b.unitsSold - a.unitsSold) }),
  'slow-moving': async ({ from, to }) => ({ rows: (await movement(from, to)).filter((r) => r.availableStock > 0).sort((a, b) => a.unitsSold - b.unitsSold) }),
  'sales-analytics': async ({ from = addDays(-29), to = dateKey(), groupBy = 'day' }) => {
    const groups = new Map();
    for (const sale of await salesIn(from, to)) {
      const period = dateKey(sale.date).slice(0, groupBy === 'month' ? 7 : 10);
      const g = groups.get(period) ?? { period, invoices: 0, netPaise: 0 };
      g.invoices += 1;
      g.netPaise += toPaise(sale.total) - toPaise(sale.refundedTotal);
      groups.set(period, g);
    }
    const rows = [...groups.values()].sort((a, b) => a.period.localeCompare(b.period)).map(({ netPaise, ...g }) => ({ ...g, netAmount: fromPaise(netPaise) }));
    return { rows, summary: { from, to, groupBy, netAmount: sumMoney(rows, (r) => r.netAmount) } };
  },
};

export async function runReport(type, { page, limit, sortBy, order, ...filters }) {
  const { rows, summary = {} } = await reports[type](filters);
  return { report: type, generatedAt: new Date().toISOString(), summary, ...paginate(rows, { page, limit, sortBy, order }) };
}
