import { batchRepository, purchaseRepository } from '../repositories/index.js';
import { runInTransaction } from '../repositories/transaction.js';
import { PURCHASE_STATUS, STATUS } from '../constants/index.js';
import { badRequest, conflict, notFound } from '../utils/errors.js';
import { paginate, search } from '../utils/list.js';
import { dateKey, inRange } from '../utils/date.js';
import { multiply, sumMoney } from '../utils/money.js';
import { assertActiveSupplier, assertStockRules, findLiveBatch } from './batchService.js';
import { record } from './auditService.js';

async function validatePurchase(data, ownId) {
  await assertActiveSupplier(data.supplierId);
  if (data.purchaseDate > dateKey()) throw badRequest('Purchase date cannot be in the future');
  const duplicate = (await purchaseRepository.findAll({ supplierId: data.supplierId })).find(
    (p) => p.id !== ownId && p.status !== PURCHASE_STATUS.CANCELLED && p.invoiceNo.toLowerCase() === data.invoiceNo.toLowerCase());
  if (duplicate) throw conflict(`Invoice ${data.invoiceNo} is already recorded for this supplier`);
  const seen = new Set();
  for (const item of data.items) {
    const key = `${item.medicineId}|${item.batchNo.toUpperCase()}`;
    if (seen.has(key)) throw badRequest(`Batch ${item.batchNo} is listed twice for the same medicine`);
    seen.add(key);
    await assertStockRules(item);
  }
}

const withTotal = (data) => ({ ...data, total: sumMoney(data.items, (i) => multiply(i.purchasePrice, i.quantity)) });

export async function listPurchases({ q, status, supplierId, from, to, ...page }) {
  let items = await purchaseRepository.findAll();
  items = items.filter((p) => (!status || p.status === status) && (!supplierId || p.supplierId === supplierId) && inRange(p.purchaseDate, from, to));
  return paginate(search(items, q, ['invoiceNo']), { sortBy: 'purchaseDate', order: 'desc', ...page });
}

export async function getPurchase(id) {
  const purchase = await purchaseRepository.findById(id);
  if (!purchase) throw notFound('Purchase');
  return purchase;
}

async function getDraft(id, verb) {
  const purchase = await getPurchase(id);
  if (purchase.status !== PURCHASE_STATUS.DRAFT) throw conflict(`Only DRAFT purchases can be ${verb}; this one is ${purchase.status}`);
  return purchase;
}

/** A purchase is always created as a DRAFT and adds no stock until received. */
export const createPurchase = (user, data) =>
  runInTransaction(async () => {
    await validatePurchase(data);
    const purchase = await purchaseRepository.create({ ...withTotal(data), status: PURCHASE_STATUS.DRAFT, createdBy: user.id, receivedAt: null, receivedBy: null });
    await record(user, 'CREATE', 'purchase', purchase.id, { invoiceNo: purchase.invoiceNo, total: purchase.total });
    return purchase;
  });

export const updatePurchase = (user, id, data) =>
  runInTransaction(async () => {
    await getDraft(id, 'edited');
    await validatePurchase(data, id);
    const purchase = await purchaseRepository.update(id, withTotal(data));
    await record(user, 'UPDATE', 'purchase', id, { total: purchase.total, items: purchase.items.length });
    return purchase;
  });

/**
 * The only place a purchase increases stock. The DRAFT check and the stock writes share one
 * transaction, so receiving twice (even concurrently) cannot add stock twice.
 */
export const receivePurchase = (user, id) =>
  runInTransaction(async () => {
    const purchase = await getDraft(id, 'received');
    await assertActiveSupplier(purchase.supplierId);
    for (const item of purchase.items) {
      await assertStockRules(item); // re-checked: a draft may have expired while waiting
      const existing = await findLiveBatch(item.medicineId, item.batchNo);
      if (!existing) {
        await batchRepository.create({ ...item, supplierId: purchase.supplierId, status: STATUS.ACTIVE });
        continue;
      }
      const same = ['mfgDate', 'expiryDate', 'purchasePrice', 'sellingPrice'].every((f) => existing[f] === item[f]);
      if (!same || existing.status !== STATUS.ACTIVE) {
        throw conflict(`Batch ${item.batchNo} already exists with different dates, prices or status`);
      }
      await batchRepository.changeQuantity(existing.id, item.quantity);
    }
    const received = await purchaseRepository.update(id, { status: PURCHASE_STATUS.RECEIVED, receivedAt: new Date().toISOString(), receivedBy: user.id });
    await record(user, 'RECEIVE', 'purchase', id, { invoiceNo: received.invoiceNo, units: received.items.reduce((s, i) => s + i.quantity, 0) });
    return received;
  });

export const cancelPurchase = (user, id, reason) =>
  runInTransaction(async () => {
    await getDraft(id, 'cancelled');
    const purchase = await purchaseRepository.update(id, { status: PURCHASE_STATUS.CANCELLED, cancelReason: reason });
    await record(user, 'CANCEL', 'purchase', id, { reason });
    return purchase;
  });
