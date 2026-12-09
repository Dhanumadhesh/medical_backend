import { getDatabase, getMongoClient } from './mongodb.js';
import { store } from '../data/store.js';
import { seedStore } from '../data/seed.js';

const collectionNames = Object.keys(store);

async function createIndexes() {
  const db = getDatabase();
  await Promise.all([
    db.collection('users').createIndex({ email: 1 }, { unique: true, name: 'users_email_unique' }),
    db.collection('users').createIndex({ googleSubject: 1 }, { unique: true, sparse: true, name: 'users_google_subject_unique' }),
    db.collection('medicines').createIndex({ code: 1 }, { unique: true, name: 'medicines_code_unique' }),
    db.collection('medicines').createIndex({ name: 'text', genericName: 'text', brand: 'text' }, { name: 'medicines_text_search' }),
    db.collection('batches').createIndex({ medicineId: 1, batchNo: 1 }, { unique: true, name: 'batches_medicine_batch_unique' }),
    db.collection('batches').createIndex({ medicineId: 1, status: 1, expiryDate: 1 }, { name: 'batches_medicine_status_expiry' }),
    db.collection('suppliers').createIndex({ gstin: 1 }, { unique: true, name: 'suppliers_gstin_unique' }),
    db.collection('purchases').createIndex(
      { supplierId: 1, invoiceNo: 1 },
      { unique: true, partialFilterExpression: { status: { $in: ['DRAFT', 'RECEIVED'] } }, name: 'purchases_active_invoice_unique' },
    ),
    db.collection('sales').createIndex({ invoiceNo: 1 }, { unique: true, name: 'sales_invoice_unique' }),
    db.collection('sales').createIndex({ staffId: 1, date: 1 }, { name: 'sales_staff_date' }),
    db.collection('adjustments').createIndex({ batchId: 1, date: 1 }, { name: 'adjustments_batch_date' }),
    db.collection('auditLogs').createIndex({ entity: 1, timestamp: 1 }, { name: 'audit_entity_timestamp' }),
    db.collection('idempotency').createIndex({ userId: 1, scope: 1, key: 1 }, { unique: true, name: 'idempotency_user_scope_key_unique' }),
    db.collection('revokedTokens').createIndex({ jti: 1 }, { unique: true, name: 'revoked_tokens_jti_unique' }),
    db.collection('revokedTokens').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0, name: 'revoked_tokens_expiry_ttl' }),
    db.collection('notificationReads').createIndex({ userId: 1, notificationId: 1 }, { unique: true, name: 'notification_reads_pair_unique' }),
    db.collection('counters').createIndex({ name: 1 }, { unique: true, name: 'counters_name_unique' }),
  ]);
}

export async function seedMongoIfEmpty() {
  await createIndexes();
  const db = getDatabase();
  const counts = await Promise.all(collectionNames.map((name) => db.collection(name).countDocuments()));
  if (counts.some((count) => count > 0)) {
    if (counts[collectionNames.indexOf('users')] === 0) {
      throw new Error('MongoDB contains records but no users; refusing to seed a partially initialized database.');
    }
    return;
  }

  await seedStore();
  const session = getMongoClient().startSession();
  try {
    await session.withTransaction(async () => {
      for (const name of collectionNames) {
        const rows = store[name];
        if (rows.length) {
          await db.collection(name).insertMany(rows.map((row) => ({ ...row, _id: row.id })), { session });
        }
      }
    });
    console.log('MongoDB initialized with the demo pharmacy records.');
  } finally {
    await session.endSession();
  }
}
