import { purchaseRepository, supplierRepository } from '../repositories/index.js';
import { runInTransaction } from '../repositories/transaction.js';
import { STATUS } from '../constants/index.js';
import { conflict, notFound } from '../utils/errors.js';
import { paginate, search } from '../utils/list.js';
import { diff, record } from './auditService.js';

export async function listSuppliers({ q, status, city, ...page }) {
  let items = await supplierRepository.findAll(status ? { status } : {});
  if (city) items = items.filter((s) => s.city.toLowerCase() === city.toLowerCase());
  return paginate(search(items, q, ['name', 'contact', 'phone', 'email', 'gstin']), { sortBy: 'name', ...page });
}

export async function getSupplier(id) {
  const supplier = await supplierRepository.findById(id);
  if (!supplier) throw notFound('Supplier');
  return supplier;
}

export async function purchaseHistory(id, page) {
  await getSupplier(id);
  return paginate(await purchaseRepository.findAll({ supplierId: id }), { sortBy: 'purchaseDate', order: 'desc', ...page });
}

async function checkUniqueGstin(gstin, ownId) {
  const existing = await supplierRepository.findOne({ gstin });
  if (existing && existing.id !== ownId) throw conflict('A supplier with this GSTIN already exists');
}

export const createSupplier = (user, data) =>
  runInTransaction(async () => {
    await checkUniqueGstin(data.gstin);
    const supplier = await supplierRepository.create({ ...data, status: STATUS.ACTIVE });
    await record(user, 'CREATE', 'supplier', supplier.id, { name: supplier.name });
    return supplier;
  });

export const updateSupplier = (user, id, patch) =>
  runInTransaction(async () => {
    const before = await getSupplier(id);
    if (patch.gstin) await checkUniqueGstin(patch.gstin, id);
    const supplier = await supplierRepository.update(id, patch);
    await record(user, 'UPDATE', 'supplier', id, diff(before, patch));
    return supplier;
  });
