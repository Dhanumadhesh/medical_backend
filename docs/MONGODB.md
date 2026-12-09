# MongoDB Atlas setup and implementation

The backend uses the official MongoDB Node.js driver and persists the current service/repository data model in Atlas. The first server start creates indexes and seeds the demo data only when all application collections are empty. Existing data is not overwritten.

## Atlas setup

1. Create an Atlas cluster and a database user with read/write access to the application database.
2. In Atlas Network Access, allow the IP address of the machine running the backend.
3. Copy the Node.js connection string and put it in `pharmacy-backend/.env` as `MONGODB_URI`. Replace the username, password, and cluster placeholders; URL-encode special characters in the password.
4. Set `MONGODB_DB=meditrack` (or your chosen database name), then run `npm start`.

The `.env` file is git-ignored. Never put the Atlas URI in frontend code or commit it. The API server must be able to reach Atlas, and Atlas transactions require a replica-set cluster.

`STORAGE_MODE=mongodb` is the server default. `STORAGE_MODE=memory` is intended only for local tests or temporary demos. Missing or unreachable MongoDB configuration prevents the server from starting; there is no silent persistence fallback.

MongoDB keeps string `id` values (including demo IDs such as `med-1`) and mirrors each as `_id`. This avoids changing existing services, API responses, or frontend-facing IDs. The frontend itself still uses mock data and is not connected to this API yet.

## Entities
All have `id`, `createdAt`, `updatedAt`.

| Entity | Fields | Indexes |
|---|---|---|
| users | name, email, passwordHash, role, status, permissions[], tokenVersion, phone, address, designation, shift | unique email |
| medicines | code, name, brand, genericName, strength, category, form, unit, manufacturer, mrp, reorderLevel, prescriptionRequired, status | unique code; text search |
| batches | medicineId, supplierId, batchNo, mfgDate, expiryDate, quantity, purchasePrice, sellingPrice, rack, status | {medicineId, status, expiryDate}; {medicineId, batchNo} |
| suppliers | name, contact, phone, email, city, gstin, status | unique gstin |
| purchases | supplierId, invoiceNo, purchaseDate, status, items[], total, createdBy, receivedAt, receivedBy, cancelReason | {supplierId, invoiceNo} unique unless cancelled |
| sales | invoiceNo, date, staffId, staffName, customer, paymentMethod, status, items[] (batch and price snapshot), subtotal, discountPercent, discount, total, taxIncluded, refundedTotal, returns[], cancellation | unique invoiceNo; {staffId, date} |
| adjustments | batchId, batchNo, medicineId, type, change, quantityBefore, quantityAfter, costImpact, reason, performedBy, performedByName, date | {batchId, date} |
| auditLogs | userId, userName, action, entity, entityId, details, timestamp | {entity, timestamp} |
| idempotency | userId, scope, key, fingerprint, saleId | **unique {userId, scope, key}** |
| revokedTokens | jti, expiresAt | unique jti; TTL on expiresAt |
| notificationReads | userId, notificationId | unique pair |
| counters | name, value | unique name |
| settings | pharmacy details, gstRate, expiringSoonDays, defaultReorderLevel, salesLookbackDays, maxStaffDiscountPercent, invoice preferences, categories[], units[] | single document |

Money and business dates use the existing API representations. MongoDB repositories return plain records with string IDs.

## Transactions and atomic updates required
| Operation | Needs |
|---|---|
| Create sale | Transaction: idempotency record, `$inc` each batch with `quantity >= n` filter, counter, sale, audit |
| Cancel / return sale | Transaction with a conditional status or returned-quantity update |
| Receive purchase | Transaction; flip status with filter `{status: "DRAFT"}`, upsert batches |
| Stock adjustment | Transaction; conditional `$inc` |
| Invoice number | `findOneAndUpdate` `$inc` |
| Other edits | Change plus audit entry in one transaction; unique indexes replace check-then-insert |

Repositories pass the active MongoDB session into reads and writes inside `runInTransaction`; batch quantity changes and invoice counters use atomic updates. MongoDB unique-key violations return HTTP 409. Transactions require a replica set.
For production, grant the application database user only the database permissions required by the API; audit records are append-only through the application.
