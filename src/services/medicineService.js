import { batchRepository, medicineRepository, settingsRepository } from '../repositories/index.js';
import { runInTransaction } from '../repositories/transaction.js';
import { ROLES, STATUS } from '../constants/index.js';
import { badRequest, conflict, notFound } from '../utils/errors.js';
import { paginate, search } from '../utils/list.js';
import { fefoOrder, medicineSummaries, presentBatch } from './stockService.js';
import { diff, record } from './auditService.js';

const SEARCH_FIELDS = ['name', 'brand', 'genericName', 'code'];

export async function listMedicines(user, { q, category, status, lowStock, inStock, ...page }) {
  let items = await medicineSummaries();
  // Staff only ever see active medicines, whatever they ask for.
  const wanted = user.role === ROLES.ADMIN ? status : STATUS.ACTIVE;
  items = items.filter((m) =>
    (!wanted || m.status === wanted) &&
    (!category || m.category.toLowerCase() === category.toLowerCase()) &&
    (lowStock === undefined || m.lowStock === lowStock) &&
    (inStock === undefined || m.availableStock > 0 === inStock));
  return paginate(search(items, q, SEARCH_FIELDS), { sortBy: 'name', ...page });
}

export async function getMedicine(user, id) {
  const medicine = (await medicineSummaries()).find((m) => m.id === id);
  if (!medicine || (user.role !== ROLES.ADMIN && medicine.status !== STATUS.ACTIVE)) throw notFound('Medicine');
  const batches = (await batchRepository.findAll({ medicineId: id })).sort(fefoOrder);
  return { ...medicine, batches: batches.map((b) => presentBatch(b, user.role)) };
}

async function checkReferences(data) {
  const settings = await settingsRepository.get();
  if (data.category && !settings.categories.includes(data.category)) throw badRequest(`Unknown category. Allowed: ${settings.categories.join(', ')}`);
  if (data.unit && !settings.units.includes(data.unit)) throw badRequest(`Unknown unit. Allowed: ${settings.units.join(', ')}`);
}

async function checkUniqueCode(code, ownId) {
  const existing = await medicineRepository.findOne({ code });
  if (existing && existing.id !== ownId) throw conflict(`Medicine code ${code} already exists`);
}

export const createMedicine = (user, data) =>
  runInTransaction(async () => {
    await checkReferences(data);
    await checkUniqueCode(data.code);
    const reorderLevel = data.reorderLevel ?? (await settingsRepository.get()).defaultReorderLevel;
    const medicine = await medicineRepository.create({ ...data, reorderLevel, status: STATUS.ACTIVE });
    await record(user, 'CREATE', 'medicine', medicine.id, { code: medicine.code, name: medicine.name });
    return medicine;
  });

export const updateMedicine = (user, id, patch) =>
  runInTransaction(async () => {
    const before = await medicineRepository.findById(id);
    if (!before) throw notFound('Medicine');
    await checkReferences(patch);
    if (patch.code) await checkUniqueCode(patch.code, id);
    if (patch.mrp !== undefined) {
      const above = (await batchRepository.findAll({ medicineId: id })).filter((b) => b.quantity > 0 && b.sellingPrice > patch.mrp);
      if (above.length) throw conflict(`MRP is below the selling price of batch(es): ${above.map((b) => b.batchNo).join(', ')}`);
    }
    const medicine = await medicineRepository.update(id, patch);
    await record(user, 'UPDATE', 'medicine', id, diff(before, patch));
    return medicine;
  });

export const setMedicineStatus = (user, id, status) => updateMedicine(user, id, { status });
