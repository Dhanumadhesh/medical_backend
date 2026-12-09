import { env } from '../src/config/env.js';
import { closeDatabase, connectDatabase } from '../src/database/mongodb.js';
import { userRepository } from '../src/repositories/index.js';
import { runInTransaction } from '../src/repositories/transaction.js';
import { hashPassword } from '../src/services/authService.js';
import { ROLES, STATUS } from '../src/constants/index.js';

if (!process.argv.includes('--confirm')) {
  throw new Error('Pass --confirm to create or reset the local demo accounts.');
}
if (env.nodeEnv === 'production' || env.storageMode !== 'mongodb') {
  throw new Error('Demo account sync is allowed only with MongoDB in a non-production environment.');
}

await connectDatabase();
try {
  const accounts = [
    { name: 'Dhanu Admin', email: env.seedAdminEmail, role: ROLES.ADMIN, password: env.seedAdminPassword },
    { name: 'Dhanu User', email: env.seedStaffEmail, role: ROLES.STAFF, password: env.seedStaffPassword },
  ];
  const updates = await Promise.all(accounts.map(async (account) => ({
    ...account,
    passwordHash: await hashPassword(account.password),
  })));

  await runInTransaction(async () => {
    for (const account of updates) {
      const existing = await userRepository.findOne({ email: account.email });
      const values = {
        name: account.name,
        email: account.email,
        role: account.role,
        status: STATUS.ACTIVE,
        permissions: [],
        passwordHash: account.passwordHash,
        tokenVersion: (existing?.tokenVersion ?? -1) + 1,
      };
      if (existing) {
        await userRepository.update(existing.id, values);
      } else {
        await userRepository.create({
          ...values,
          phone: '',
          address: '',
          designation: account.role === ROLES.ADMIN ? 'Owner & Pharmacist' : 'Pharmacist',
          shift: 'Full day',
        });
      }
    }
  });

  console.log(`Demo accounts are ready: ${env.seedAdminEmail} (ADMIN), ${env.seedStaffEmail} (STAFF).`);
} finally {
  await closeDatabase();
}
