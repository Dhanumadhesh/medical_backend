import { medicineRepository, settingsRepository } from '../repositories/index.js';
import { runInTransaction } from '../repositories/transaction.js';
import { conflict } from '../utils/errors.js';
import { diff, record } from './auditService.js';

export const getSettings = () => settingsRepository.get();

export const updateSettings = (user, patch) =>
  runInTransaction(async () => {
    const before = await settingsRepository.get();
    const medicines = await medicineRepository.findAll();
    for (const [list, field] of [['categories', 'category'], ['units', 'unit']]) {
      const missing = patch[list] && medicines.find((m) => !patch[list].includes(m[field]));
      if (missing) throw conflict(`"${missing[field]}" is still used by a medicine and cannot be removed from ${list}`);
    }
    const settings = await settingsRepository.save(patch);
    await record(user, 'UPDATE', 'settings', 'settings', diff(before, patch));
    return settings;
  });
