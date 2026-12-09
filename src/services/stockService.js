// The single definition of "usable stock" and FEFO, used by every module and both roles.
import { batchRepository, medicineRepository } from '../repositories/index.js';
import { ROLES, STATUS } from '../constants/index.js';
import { daysUntil, expiryBucket, isExpired } from '../utils/date.js';

/** Usable = active batch, has units, not expired. */
export const isUsable = (batch, today) => batch.status === STATUS.ACTIVE && batch.quantity > 0 && !isExpired(batch.expiryDate, today);

export const fefoOrder = (a, b) => a.expiryDate.localeCompare(b.expiryDate) || a.batchNo.localeCompare(b.batchNo);

/** First Expiry, First Out. Pure: plans the allocation and changes nothing. */
export function allocateFEFO(batches, quantity, today) {
  const eligible = batches.filter((b) => isUsable(b, today)).sort(fefoOrder);
  const available = eligible.reduce((sum, b) => sum + b.quantity, 0);
  if (quantity > available) return { ok: false, available, lines: [] };
  const lines = [];
  let remaining = quantity;
  for (const batch of eligible) {
    if (!remaining) break;
    const take = Math.min(remaining, batch.quantity);
    lines.push({ batch, quantity: take });
    remaining -= take;
  }
  return { ok: true, available, lines };
}

/** Adds expiry information and hides cost and supplier details from staff. */
export function presentBatch(batch, role, today) {
  const view = { ...batch, daysRemaining: daysUntil(batch.expiryDate, today), expiryBucket: expiryBucket(batch.expiryDate, today), usable: isUsable(batch, today) };
  if (role !== ROLES.ADMIN) {
    delete view.purchasePrice;
    delete view.supplierId;
  }
  return view;
}

/** One row per medicine with its stock position. */
export async function medicineSummaries(today) {
  const [medicines, batches] = await Promise.all([medicineRepository.findAll(), batchRepository.findAll()]);
  const byMedicine = groupByMedicine(batches);
  return medicines.map((medicine) => {
    const own = byMedicine.get(medicine.id) ?? [];
    const usable = medicine.status === STATUS.ACTIVE ? own.filter((b) => isUsable(b, today)).sort(fefoOrder) : [];
    const availableStock = usable.reduce((sum, b) => sum + b.quantity, 0);
    return {
      ...medicine,
      availableStock,
      expiredStock: own.filter((b) => isExpired(b.expiryDate, today)).reduce((sum, b) => sum + b.quantity, 0),
      nextExpiry: usable[0]?.expiryDate ?? null,
      sellingPrice: usable[0]?.sellingPrice ?? medicine.mrp,
      // "Low" includes out of stock: usable units at or below the reorder level.
      lowStock: medicine.status === STATUS.ACTIVE && availableStock <= medicine.reorderLevel,
    };
  });
}

function groupByMedicine(batches) {
  const map = new Map();
  for (const b of batches) map.set(b.medicineId, [...(map.get(b.medicineId) ?? []), b]);
  return map;
}
