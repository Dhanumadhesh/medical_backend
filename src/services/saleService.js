// One sales service for both roles; only the authorisation rules differ.
import { createHash } from 'node:crypto';
import { batchRepository, counterRepository, idempotencyRepository, medicineRepository, saleRepository, settingsRepository } from '../repositories/index.js';
import { runInTransaction } from '../repositories/transaction.js';
import { PERMISSIONS, ROLES, SALE_STATUS, STATUS } from '../constants/index.js';
import { badRequest, conflict, forbidden, notFound } from '../utils/errors.js';
import { paginate, search } from '../utils/list.js';
import { dateKey, inRange, isExpired } from '../utils/date.js';
import { allocatePaise, fromPaise, multiply, sumMoney, toPaise } from '../utils/money.js';
import { allocateFEFO } from './stockService.js';
import { record } from './auditService.js';

const isAdmin = (user) => user.role === ROLES.ADMIN;
const can = (user, permission) => isAdmin(user) || user.permissions.includes(permission);

export function presentSale(sale, user) {
  if (isAdmin(user)) return sale;
  return { ...sale, items: sale.items.map(({ unitCost, ...item }) => item) };
}

/** Runs `work` once per (user, key). A retry returns the original result. */
async function once(user, scope, key, payload, work) {
  const fingerprint = createHash('sha256').update(JSON.stringify(payload)).digest('hex');
  return runInTransaction(async () => {
    const seen = await idempotencyRepository.findOne({ userId: user.id, scope, key });
    if (seen) {
      if (seen.fingerprint !== fingerprint) throw conflict('This Idempotency-Key was already used with a different request');
      return { replayed: true, sale: presentSale(await saleRepository.findById(seen.saleId), user) };
    }
    const sale = await work();
    await idempotencyRepository.create({ userId: user.id, scope, key, fingerprint, saleId: sale.id });
    return { replayed: false, sale: presentSale(sale, user) };
  });
}

/** Validates every item and plans FEFO allocation BEFORE anything is modified. */
async function planSale(items) {
  const requested = new Map();
  for (const { medicineId, quantity } of items) requested.set(medicineId, (requested.get(medicineId) ?? 0) + quantity);

  const lines = [];
  const problems = [];
  let needsPrescription = false;
  for (const [medicineId, quantity] of requested) {
    const medicine = await medicineRepository.findById(medicineId);
    if (!medicine || medicine.status !== STATUS.ACTIVE) {
      problems.push({ medicineId, message: 'Medicine not found or inactive' });
      continue;
    }
    const batches = await batchRepository.findAll({ medicineId });
    const plan = allocateFEFO(batches, quantity);
    if (!plan.ok) {
      const onlyExpired = plan.available === 0 && batches.some((b) => b.quantity > 0 && isExpired(b.expiryDate));
      const message = onlyExpired
        ? `${medicine.name}: only expired stock remains. Expired medicines cannot be sold.`
        : `${medicine.name}: insufficient stock (requested ${quantity}, available ${plan.available})`;
      problems.push({ medicineId, message });
      continue;
    }
    needsPrescription ||= medicine.prescriptionRequired;
    for (const { batch, quantity: take } of plan.lines) lines.push({ medicine, batch, quantity: take });
  }
  if (problems.length) throw conflict('Sale cannot be completed', problems);
  return { lines, needsPrescription };
}

export function createSale(user, key, data) {
  return once(user, 'sale', key, data, async () => {
    const settings = await settingsRepository.get();
    const discountPercent = data.discountPercent ?? 0;
    if (discountPercent > 0) {
      if (!can(user, PERMISSIONS.DISCOUNT)) throw forbidden('You are not permitted to apply discounts');
      if (!isAdmin(user) && discountPercent > settings.maxStaffDiscountPercent) throw forbidden(`Your discount limit is ${settings.maxStaffDiscountPercent}%`);
    }
    const { lines, needsPrescription } = await planSale(data.items);
    if (needsPrescription && !data.prescriptionChecked) throw badRequest('Confirm that the prescription has been checked (prescriptionChecked: true)');

    // Prices come from the batch, never from the client.
    const gross = lines.map((l) => toPaise(l.batch.sellingPrice) * l.quantity);
    const subtotalPaise = gross.reduce((a, b) => a + b, 0);
    const discountPaise = Math.round((subtotalPaise * discountPercent) / 100);
    const shares = allocatePaise(discountPaise, gross);

    const items = [];
    for (const [i, { medicine, batch, quantity }] of lines.entries()) {
      if (!(await batchRepository.changeQuantity(batch.id, -quantity))) throw conflict(`Stock changed for batch ${batch.batchNo}; please retry`);
      items.push({
        medicineId: medicine.id, name: medicine.name, batchId: batch.id, batchNo: batch.batchNo, expiryDate: batch.expiryDate,
        quantity, unitPrice: batch.sellingPrice, unitCost: batch.purchasePrice,
        subtotal: multiply(batch.sellingPrice, quantity), discount: fromPaise(shares[i]), total: fromPaise(gross[i] - shares[i]),
        returnedQuantity: 0, refunded: 0,
      });
    }

    const totalPaise = subtotalPaise - discountPaise;
    const number = await counterRepository.next('invoice');
    const sale = await saleRepository.create({
      invoiceNo: `${settings.invoicePrefix}-${String(number).padStart(6, '0')}`,
      date: new Date().toISOString(),
      staffId: user.id,
      staffName: user.name,
      customer: data.customer || 'Walk-in customer',
      paymentMethod: data.paymentMethod,
      status: SALE_STATUS.COMPLETED,
      items,
      subtotal: fromPaise(subtotalPaise),
      discountPercent,
      discount: fromPaise(discountPaise),
      total: fromPaise(totalPaise),
      taxIncluded: fromPaise(totalPaise - Math.round((totalPaise * 100) / (100 + settings.gstRate))), // prices include GST
      refundedTotal: 0,
      returns: [],
    });
    await record(user, 'CREATE', 'sale', sale.id, { invoiceNo: sale.invoiceNo, total: sale.total, discount: sale.discount });
    return sale;
  });
}

/** Staff can only reach their own sales; others look like they do not exist. */
async function findVisible(user, id) {
  const sale = await saleRepository.findById(id);
  if (!sale || (!isAdmin(user) && sale.staffId !== user.id)) throw notFound('Sale');
  return sale;
}

export const getSale = async (user, id) => presentSale(await findVisible(user, id), user);

export async function listSales(user, { q, status, staffId, from, to, ...page }) {
  const owner = isAdmin(user) ? staffId : user.id;
  let items = await saleRepository.findAll(owner ? { staffId: owner } : {});
  items = items.filter((s) => (!status || s.status === status) && inRange(dateKey(s.date), from, to));
  const result = paginate(search(items, q, ['invoiceNo', 'customer']), { sortBy: 'date', order: 'desc', ...page });
  return { ...result, items: result.items.map((s) => presentSale(s, user)) };
}

export const cancelSale = (user, id, reason) =>
  runInTransaction(async () => {
    if (!can(user, PERMISSIONS.CANCEL_SALE)) throw forbidden('You are not permitted to cancel sales');
    const sale = await findVisible(user, id);
    if (sale.status !== SALE_STATUS.COMPLETED) throw conflict(`A ${sale.status} sale cannot be cancelled`);
    if (!isAdmin(user) && dateKey(sale.date) !== dateKey()) throw forbidden('Staff can only cancel sales made today');
    for (const item of sale.items) {
      if (!(await batchRepository.changeQuantity(item.batchId, item.quantity))) throw conflict(`Batch ${item.batchNo} could not be restored`);
    }
    const updated = await saleRepository.update(id, { status: SALE_STATUS.CANCELLED, cancellation: { reason, by: user.id, at: new Date().toISOString() } });
    await record(user, 'CANCEL', 'sale', id, { invoiceNo: sale.invoiceNo, reason });
    return presentSale(updated, user);
  });

export function returnSale(user, id, key, data) {
  return once(user, `return:${id}`, key, data, async () => {
    if (!can(user, PERMISSIONS.RETURN_SALE)) throw forbidden('You are not permitted to process returns');
    const sale = await findVisible(user, id);
    if (![SALE_STATUS.COMPLETED, SALE_STATUS.PARTIALLY_RETURNED].includes(sale.status)) throw conflict(`A ${sale.status} sale cannot be returned`);

    const returned = [];
    for (const { batchId, quantity } of data.items) {
      const item = sale.items.find((i) => i.batchId === batchId);
      if (!item) throw badRequest(`Batch ${batchId} is not part of this invoice`);
      const open = item.quantity - item.returnedQuantity;
      if (quantity > open) throw conflict(`Only ${open} unit(s) of batch ${item.batchNo} can still be returned`);
      item.returnedQuantity += quantity;
      // Cumulative rounding: returning every unit refunds exactly the line total.
      const refundToDate = Math.round((toPaise(item.total) * item.returnedQuantity) / item.quantity);
      const refund = fromPaise(refundToDate - toPaise(item.refunded));
      item.refunded = fromPaise(refundToDate);
      // Returned medicine goes back on the shelf only when explicitly marked fit for resale.
      if (data.restock && !(await batchRepository.changeQuantity(batchId, quantity))) throw conflict('Batch could not be restocked');
      returned.push({ batchId, quantity, refund });
    }

    const all = sale.items.every((i) => i.returnedQuantity === i.quantity);
    const entry = { items: returned, reason: data.reason, restock: data.restock, by: user.id, at: new Date().toISOString(), refund: sumMoney(returned, (r) => r.refund) };
    const updated = await saleRepository.update(id, {
      items: sale.items,
      returns: [...sale.returns, entry],
      refundedTotal: sumMoney(sale.items, (i) => i.refunded),
      status: all ? SALE_STATUS.RETURNED : SALE_STATUS.PARTIALLY_RETURNED,
    });
    await record(user, 'RETURN', 'sale', id, { invoiceNo: sale.invoiceNo, refund: entry.refund, reason: data.reason, restock: data.restock });
    return updated;
  });
}
