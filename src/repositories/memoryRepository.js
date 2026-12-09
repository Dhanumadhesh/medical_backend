// Generic in-memory repository. A Mongo implementation must expose the same async methods.
import { randomUUID } from 'node:crypto';
import { store } from '../data/store.js';
import { onRollback } from './transaction.js';

const copy = (value) => (value === undefined || value === null ? null : structuredClone(value));

export function createRepository(collection, prefix) {
  const rows = () => store[collection];
  const matches = (row, filter) => Object.entries(filter).every(([k, v]) => row[k] === v);

  return {
    async findAll(filter = {}) {
      return rows().filter((row) => matches(row, filter)).map(copy);
    },
    async findById(id) {
      return copy(rows().find((row) => row.id === id));
    },
    async findOne(filter) {
      return copy(rows().find((row) => matches(row, filter)));
    },
    async create(data) {
      const now = new Date().toISOString();
      const row = { id: `${prefix}-${randomUUID()}`, createdAt: now, updatedAt: now, ...structuredClone(data) };
      rows().push(row);
      onRollback(() => rows().splice(rows().indexOf(row), 1));
      return copy(row);
    },
    async update(id, patch) {
      const row = rows().find((r) => r.id === id);
      if (!row) return null;
      const before = structuredClone(row);
      Object.assign(row, structuredClone(patch), { updatedAt: new Date().toISOString() });
      onRollback(() => {
        for (const key of Object.keys(row)) delete row[key];
        Object.assign(row, before);
      });
      return copy(row);
    },
    async remove(id) {
      const index = rows().findIndex((r) => r.id === id);
      if (index === -1) return false;
      const [row] = rows().splice(index, 1);
      onRollback(() => rows().splice(index, 0, row));
      return true;
    },
  };
}
