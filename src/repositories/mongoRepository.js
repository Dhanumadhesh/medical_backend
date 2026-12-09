import { randomUUID } from 'node:crypto';
import { getDatabase } from '../database/mongodb.js';
import { getMongoSession } from './transaction.js';

export function createMongoRepository(collectionName, prefix) {
  const collection = () => getDatabase().collection(collectionName);
  const plain = (row) => {
    if (!row) return null;
    const result = { ...row };
    delete result._id;
    return result;
  };
  const options = () => {
    const session = getMongoSession();
    return session ? { session } : {};
  };

  return {
    async findAll(filter = {}) {
      return (await collection().find(filter, options()).toArray()).map(plain);
    },
    async findById(id) {
      return plain(await collection().findOne({ _id: id }, options()));
    },
    async findOne(filter) {
      return plain(await collection().findOne(filter, options()));
    },
    async create(data) {
      const now = new Date().toISOString();
      const id = data.id || `${prefix}-${randomUUID()}`;
      const row = { ...structuredClone(data), id, _id: id, createdAt: data.createdAt || now, updatedAt: data.updatedAt || now };
      await collection().insertOne(row, options());
      return plain(row);
    },
    async update(id, patch) {
      const update = { ...structuredClone(patch) };
      delete update._id;
      delete update.id;
      const result = await collection().updateOne(
        { _id: id },
        { $set: { ...update, updatedAt: new Date().toISOString() } },
        options(),
      );
      return result.matchedCount ? this.findById(id) : null;
    },
    async remove(id) {
      const result = await collection().deleteOne({ _id: id }, options());
      return result.deletedCount > 0;
    },
    async changeQuantity(id, delta) {
      const filter = { _id: id };
      if (delta < 0) filter.quantity = { $gte: -delta };
      const result = await collection().updateOne(
        filter,
        { $inc: { quantity: delta }, $set: { updatedAt: new Date().toISOString() } },
        options(),
      );
      return result.matchedCount ? this.findById(id) : null;
    },
    async nextCounter(name) {
      const id = `${prefix}-${name}`;
      await collection().updateOne(
        { _id: id },
        {
          $setOnInsert: { _id: id, id, name, createdAt: new Date().toISOString() },
          $inc: { value: 1 },
          $set: { updatedAt: new Date().toISOString() },
        },
        { ...options(), upsert: true },
      );
      return collection().findOne({ _id: id }, options());
    },
  };
}
