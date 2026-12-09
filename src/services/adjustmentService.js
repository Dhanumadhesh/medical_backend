import { adjustmentRepository, batchRepository } from '../repositories/index.js';
import { runInTransaction } from '../repositories/transaction.js';
import { PERMISSIONS, ROLES, STAFF_ADJUSTMENT_TYPES } from '../constants/index.js';
import { badRequest, conflict, forbidden, notFound } from '../utils/errors.js';
import { paginate, search } from '../utils/list.js';
import { dateKey, inRange, isExpired } from '../utils/date.js';
import { multiply } from '../utils/money.js';
import { record } from './auditService.js';

export const createAdjustment = (user, { batchId, type, quantity, direction, reason }) =>
  runInTransaction(async () => {
    if (user.role !== ROLES.ADMIN && !(user.permissions.includes(PERMISSIONS.ADJUST_STOCK) && STAFF_ADJUSTMENT_TYPES.includes(type))) {
      throw forbidden('You are not permitted to record this adjustment');
    }
    const batch = await batchRepository.findById(batchId);
    if (!batch) throw notFound('Batch');
    if (type === 'EXPIRED_REMOVAL' && !isExpired(batch.expiryDate)) throw badRequest('This batch has not expired');
    // Only a correction can add units; every other type removes them.
    const change = type === 'CORRECTION' && direction === 'INCREASE' ? quantity : -quantity;
    if (!(await batchRepository.changeQuantity(batchId, change))) throw conflict(`Stock cannot go below zero (batch holds ${batch.quantity})`);
    const adjustment = await adjustmentRepository.create({
      batchId, batchNo: batch.batchNo, medicineId: batch.medicineId, type, change, reason,
      quantityBefore: batch.quantity, quantityAfter: batch.quantity + change,
      costImpact: multiply(batch.purchasePrice, Math.abs(change)),
      performedBy: user.id, performedByName: user.name, date: new Date().toISOString(),
    });
    await record(user, 'ADJUST', 'stock', adjustment.id, { batchNo: batch.batchNo, type, change, reason });
    if (user.role !== ROLES.ADMIN) delete adjustment.costImpact;
    return adjustment;
  });

export async function listAdjustments({ q, type, batchId, medicineId, from, to, ...page }) {
  let items = await adjustmentRepository.findAll();
  items = items.filter((a) => (!type || a.type === type) && (!batchId || a.batchId === batchId) && (!medicineId || a.medicineId === medicineId) && inRange(dateKey(a.date), from, to));
  return paginate(search(items, q, ['batchNo', 'reason', 'performedByName']), { sortBy: 'date', order: 'desc', ...page });
}
