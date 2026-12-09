import { batchRepository, medicineRepository, supplierRepository } from '../repositories/index.js';
import { runInTransaction } from '../repositories/transaction.js';
import { ROLES, STATUS } from '../constants/index.js';
import { badRequest, conflict, notFound } from '../utils/errors.js';
import { paginate, search } from '../utils/list.js';
import { dateKey, isExpired } from '../utils/date.js';
import { presentBatch } from './stockService.js';
import { diff, record } from './auditService.js';

/** Rules for any stock entering the pharmacy (manual batches and purchases). */
export async function assertStockRules({ medicineId, mfgDate, expiryDate, sellingPrice }) {
  const medicine = await medicineRepository.findById(medicineId);
  if (!medicine) throw badRequest(`Unknown medicine: ${medicineId}`);
  if (medicine.status !== STATUS.ACTIVE) throw conflict(`${medicine.name} is inactive`);
  if (mfgDate > dateKey()) throw badRequest('Manufacturing date cannot be in the future');
  if (expiryDate <= mfgDate) throw badRequest('Expiry date must be after the manufacturing date');
  if (isExpired(expiryDate)) throw badRequest('Expired stock cannot be added');
  if (sellingPrice > medicine.mrp) throw badRequest(`Selling price cannot exceed the MRP (${medicine.mrp})`);
  return medicine;
}

export async function assertActiveSupplier(id) {
  const supplier = await supplierRepository.findById(id);
  if (!supplier) throw badRequest(`Unknown supplier: ${id}`);
  if (supplier.status !== STATUS.ACTIVE) throw conflict(`Supplier ${supplier.name} is inactive`);
}

/** A batch number identifies one batch per medicine. Emptied, deactivated records do not count. */
export async function findLiveBatch(medicineId, batchNo) {
  const batches = await batchRepository.findAll({ medicineId });
  return batches.find((b) => b.batchNo.toUpperCase() === batchNo.toUpperCase() && !(b.status === STATUS.INACTIVE && b.quantity === 0));
}

export async function listBatches(user, { q, medicineId, supplierId, status, ...page }) {
  let items = await batchRepository.findAll(medicineId ? { medicineId } : {});
  items = items.filter((b) => (!status || b.status === status) && (user.role !== ROLES.ADMIN || !supplierId || b.supplierId === supplierId));
  const result = paginate(search(items, q, ['batchNo']), { sortBy: 'expiryDate', ...page });
  return { ...result, items: result.items.map((b) => presentBatch(b, user.role)) };
}

export async function getBatch(user, id) {
  const batch = await batchRepository.findById(id);
  if (!batch) throw notFound('Batch');
  return presentBatch(batch, user.role);
}

export const createBatch = (user, data) =>
  runInTransaction(async () => {
    await assertStockRules(data);
    await assertActiveSupplier(data.supplierId);
    if (await findLiveBatch(data.medicineId, data.batchNo)) throw conflict(`Batch ${data.batchNo} already exists for this medicine`);
    const batch = await batchRepository.create({ ...data, status: STATUS.ACTIVE });
    await record(user, 'CREATE', 'batch', batch.id, { batchNo: batch.batchNo, quantity: batch.quantity });
    return presentBatch(batch, user.role);
  });

// Quantity and dates are intentionally not editable: quantity changes need an adjustment.
export const updateBatch = (user, id, patch) =>
  runInTransaction(async () => {
    const before = await batchRepository.findById(id);
    if (!before) throw notFound('Batch');
    if (patch.supplierId) await assertActiveSupplier(patch.supplierId);
    if (patch.sellingPrice !== undefined) {
      const medicine = await medicineRepository.findById(before.medicineId);
      if (patch.sellingPrice > medicine.mrp) throw badRequest(`Selling price cannot exceed the MRP (${medicine.mrp})`);
    }
    if (patch.status === STATUS.ACTIVE && before.status === STATUS.INACTIVE) {
      const live = await findLiveBatch(before.medicineId, before.batchNo);
      if (live && live.id !== id) throw conflict('Another live batch already uses this batch number');
    }
    const batch = await batchRepository.update(id, patch);
    await record(user, 'UPDATE', 'batch', id, diff(before, patch));
    return presentBatch(batch, user.role);
  });
