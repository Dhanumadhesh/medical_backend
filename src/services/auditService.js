import { auditRepository } from '../repositories/index.js';
import { paginate, search } from '../utils/list.js';
import { dateKey, inRange } from '../utils/date.js';

/** Call inside the same transaction as the change, so both succeed or fail together. */
export const record = (user, action, entity, entityId, details = {}) =>
  auditRepository.append({ userId: user.id, userName: user.name, action, entity, entityId, details, timestamp: new Date().toISOString() });

/** Before/after values of the fields that actually changed. */
export const diff = (before, patch) =>
  Object.fromEntries(
    Object.entries(patch)
      .filter(([k, v]) => JSON.stringify(before[k]) !== JSON.stringify(v))
      .map(([k, v]) => [k, { from: before[k], to: v }]),
  );

export async function listLogs({ entity, userId, action, from, to, q, ...page }) {
  let logs = await auditRepository.findAll();
  logs = logs.filter((l) => (!entity || l.entity === entity) && (!userId || l.userId === userId) && (!action || l.action === action) && inRange(dateKey(l.timestamp), from, to));
  return paginate(search(logs.reverse(), q, ['userName', 'action', 'entity', 'entityId']), page);
}
