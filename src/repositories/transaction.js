// In-memory unit of work: writers run one at a time and are rolled back on error.
// MongoDB replacement: session.withTransaction(), keeping this same function signature.
import { AsyncLocalStorage } from 'node:async_hooks';
import { env } from '../config/env.js';
import { getMongoClient } from '../database/mongodb.js';

const context = new AsyncLocalStorage();
let queue = Promise.resolve();

/** Repositories register how to undo each write. */
export const onRollback = (undo) => context.getStore()?.push(undo);
export const getMongoSession = () => (env.storageMode === 'mongodb' ? context.getStore() : null);

export function runInTransaction(work) {
  if (env.storageMode === 'mongodb') {
    if (context.getStore()) return work();
    const session = getMongoClient().startSession();
    return session.withTransaction(() => context.run(session, work))
      .finally(() => session.endSession());
  }
  if (context.getStore()) return work(); // join the surrounding transaction
  const result = queue.then(() => {
    const undoLog = [];
    return context.run(undoLog, async () => {
      try {
        return await work();
      } catch (error) {
        for (const undo of undoLog.reverse()) undo();
        throw error;
      }
    });
  });
  queue = result.catch(() => {});
  return result;
}
