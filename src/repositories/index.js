// The single data-access surface used by services.
import { env } from '../config/env.js';
import { createRepository as createMemoryRepository } from './memoryRepository.js';
import { createMongoRepository } from './mongoRepository.js';

const createRepository = (collection, prefix) =>
  env.storageMode === 'mongodb'
    ? createMongoRepository(collection, prefix)
    : createMemoryRepository(collection, prefix);

export const userRepository = createRepository('users', 'emp');
export const medicineRepository = createRepository('medicines', 'med');
export const supplierRepository = createRepository('suppliers', 'sup');
export const purchaseRepository = createRepository('purchases', 'pur');
export const saleRepository = createRepository('sales', 'sale');
export const adjustmentRepository = createRepository('adjustments', 'adj');
export const idempotencyRepository = createRepository('idempotency', 'idem');
export const revokedTokenRepository = createRepository('revokedTokens', 'rev');
export const notificationReadRepository = createRepository('notificationReads', 'read');

const batchBase = createRepository('batches', 'bat');
export const batchRepository = {
  ...batchBase,
  /** Returns null instead of going negative. Mongo: findOneAndUpdate({quantity: {$gte: n}}, {$inc}). */
  async changeQuantity(id, delta) {
    if (env.storageMode === 'mongodb') return batchBase.changeQuantity(id, delta);
    const batch = await batchBase.findById(id);
    if (!batch || batch.quantity + delta < 0) return null;
    return batchBase.update(id, { quantity: batch.quantity + delta });
  },
};

// Append-only: deliberately no update or delete.
const auditBase = createRepository('auditLogs', 'log');
export const auditRepository = { append: auditBase.create, findAll: auditBase.findAll };

const counterBase = createRepository('counters', 'ctr');
export const counterRepository = {
  /** Mongo: findOneAndUpdate({name}, {$inc: {value: 1}}, {upsert: true, new: true}). */
  async next(name) {
    if (env.storageMode === 'mongodb') return counterBase.nextCounter(name).then((counter) => counter.value);
    const current = (await counterBase.findOne({ name })) ?? (await counterBase.create({ name, value: 0 }));
    return (await counterBase.update(current.id, { value: current.value + 1 })).value;
  },
};

const settingsBase = createRepository('settings', 'cfg');
export const settingsRepository = {
  get: () => settingsBase.findById('settings'),
  save: (patch) => settingsBase.update('settings', patch),
};
