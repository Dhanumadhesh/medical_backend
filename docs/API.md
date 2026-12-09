# API reference
Base URL: `http://localhost:5000/api`

## Headers
| Header | When |
|---|---|
| `Content-Type: application/json` | Any request with a body |
| `Authorization: Bearer <token>` | Everything except `/health`, `/auth/login`, `/auth/register`, and `/auth/google` |
| `Idempotency-Key: <8-80 chars>` | `POST /sales` and `POST /sales/:id/returns`. New value per new operation; reuse only to retry |

## Responses
    { "success": true,  "message": "...", "data": {} }
    { "success": false, "message": "...", "errors": [ { "field": "body.items.0.quantity", "message": "..." } ] }

`errors` appears only for validation and sale problems. Lists return `data.items` and `data.pagination {page, limit, total, totalPages}`.

| Status | Meaning |
|---|---|
| 200 / 201 | Success / created |
| 400 | Invalid input or rule broken |
| 401 | Missing, invalid or ended session |
| 403 | Role or permission not allowed, or inactive account |
| 404 | Not found (also another staff member's sale) |
| 409 | Conflict: duplicate, insufficient stock, wrong status |
| 413 / 429 / 500 | Body too large / too many failed attempts / server error |

List query parameters: `page`, `limit` (max 100), `q`, `sortBy`, `order=asc|desc`, plus the filters below.

## Endpoints
A = admin, S = staff.

| Method and path | Who | Notes |
|---|---|---|
| GET /health | public | |
| POST /auth/login | public | `{email,password}` |
| POST /auth/register | public | `{name,email,password}`; always creates a Staff account |
| POST /auth/google | public | `{credential}`; verifies a Google ID token; new accounts are Staff |
| GET /auth/me · POST /auth/logout | A S | |
| GET, PUT /profile | A S | PUT: `name`, `phone`, `address` |
| PUT /profile/password | A S | `{currentPassword,newPassword}`; ends sessions |
| GET /admin/dashboard | A | |
| GET /staff/dashboard | A S | Sales figures are the caller's own |
| GET /medicines, /medicines/:id | A S | `category`, `status`, `lowStock`, `inStock`; `sortBy`: name, code, category, availableStock, mrp, nextExpiry |
| GET /medicines/:id/batches | A S | |
| POST /medicines · PUT /medicines/:id | A | |
| PATCH /medicines/:id/status | A | `{status: ACTIVE or INACTIVE}` |
| GET /batches, /batches/:id | A S | `medicineId`, `supplierId`, `status` |
| POST /batches | A | |
| PUT /batches/:id | A | `sellingPrice`, `rack`, `supplierId` only |
| PATCH /batches/:id/status | A | |
| GET /stock, /stock/low | A S | |
| GET /expiry/summary | A S | |
| GET /expiry/batches | A S | `window=expired|30|60|90`, `medicineId` |
| GET /expiry/risk | A | `horizonDays` |
| GET, POST /suppliers · GET, PUT /suppliers/:id | A | `status`, `city` |
| PATCH /suppliers/:id/status · GET /suppliers/:id/purchases | A | |
| GET, POST /purchases · GET, PUT /purchases/:id | A | `status`, `supplierId`, `from`, `to`; PUT drafts only |
| POST /purchases/:id/receive | A | No body |
| POST /purchases/:id/cancel | A | `{reason}` |
| GET /sales, /sales/:id | A S | `from`, `to`, `status`, `staffId` (admin), `q` = invoice or customer |
| POST /sales | A S | Needs Idempotency-Key |
| POST /sales/:id/cancel | A, S with permission | `{reason}` |
| POST /sales/:id/returns | A, S with permission | Needs Idempotency-Key |
| GET /adjustments | A | `type`, `batchId`, `medicineId`, `from`, `to` |
| POST /adjustments | A, S with permission | |
| GET, POST /employees · GET, PUT /employees/:id | A | `role`, `status` |
| PATCH /employees/:id/status · /password | A | `{status}` · `{newPassword}` |
| GET /reports, /reports/:type | A | `from`, `to`, `days`, `groupBy=day|month` |
| GET /notifications | A | `type`, `read` |
| PATCH /notifications/:id/read · /read-all | A | `{read: true or false}` |
| GET /audit-logs | A | `entity`, `userId`, `action`, `from`, `to` |
| GET /settings | A S | Pharmacy and billing settings used by the UI |
| PUT /settings | A | Update any subset |

Report types: `current-stock`, `batch-inventory`, `expired`, `expiring-soon`, `low-stock`, `purchases`, `sales`, `supplier-purchases`, `stock-adjustments`, `inventory-valuation`, `best-selling`, `slow-moving`, `sales-analytics`.

## Request bodies
Dates are `YYYY-MM-DD`. Use future/past dates relative to today.

Login → `data {token, tokenType, expiresIn, user}`

    { "email": "dhanuadmin@gmail.com", "password": "<SEED_ADMIN_PASSWORD from .env>" }

Register → `data {token, tokenType, expiresIn, user}` (password must be at least 8 characters and contain a letter and a number)

    { "name": "New Staff", "email": "staff@example.com", "password": "Welcome123" }

Google sign-in uses the Google Identity Services credential from the frontend. Configure the same Web client ID as `GOOGLE_CLIENT_ID` in the backend `.env` and `VITE_GOOGLE_CLIENT_ID` in the frontend `.env`.

Medicine (`unit`, `reorderLevel`, `prescriptionRequired` optional)

    { "code": "MED-2001", "name": "Dolo Test 650", "brand": "Dolo Test", "genericName": "Paracetamol",
      "strength": "650 mg", "category": "Analgesic", "form": "Tablet", "unit": "Unit",
      "manufacturer": "Demo Labs", "mrp": 3.5, "reorderLevel": 40, "prescriptionRequired": false }

Batch

    { "medicineId": "med-1", "supplierId": "sup-1", "batchNo": "TEST001", "mfgDate": "2026-06-01",
      "expiryDate": "2028-05-31", "quantity": 100, "purchasePrice": 1.4, "sellingPrice": 2.1, "rack": "A-1" }

Supplier

    { "name": "Test Distributors", "contact": "Asha Rao", "phone": "9876512345",
      "email": "asha@test.example", "city": "Coimbatore", "gstin": "33ABCDE1234F1Z5" }

Purchase (POST creates a DRAFT; PUT takes the same body)

    { "supplierId": "sup-1", "invoiceNo": "DMD-7781", "purchaseDate": "2026-12-09",
      "items": [ { "medicineId": "med-10", "batchNo": "SAL100", "mfgDate": "2026-08-01", "expiryDate": "2028-07-31",
                   "quantity": 20, "purchasePrice": 112, "sellingPrice": 165, "rack": "C-1" } ] }

Sale (`customer`, `discountPercent` optional; `prescriptionChecked` required for Rx items)

    { "items": [ { "medicineId": "med-2", "quantity": 50 } ], "paymentMethod": "UPI", "customer": "Meera" }

Return

    { "items": [ { "batchId": "bat-4", "quantity": 5 } ], "reason": "Unopened strips returned", "restock": true }

Adjustment (`direction` INCREASE/DECREASE is required for CORRECTION only)

    { "batchId": "bat-3", "type": "EXPIRED_REMOVAL", "quantity": 18, "reason": "Disposed per policy" }

Employee

    { "name": "Ravi Kumar", "email": "ravi@greenleaf.example", "phone": "9876500011", "designation": "Pharmacist",
      "shift": "Morning", "password": "Welcome123", "role": "STAFF", "permissions": ["sales:discount"] }

## Example responses
Sale (201), shortened:

    { "success": true, "message": "Sale completed",
      "data": { "invoiceNo": "INV-000061", "status": "COMPLETED",
        "items": [ { "batchId": "bat-4", "quantity": 40, "unitPrice": 3.4, "total": 136 },
                   { "batchId": "bat-5", "quantity": 10, "unitPrice": 3.4, "total": 34 } ],
        "subtotal": 170, "discount": 0, "total": 170, "taxIncluded": 18.21 } }

Expired stock (409):

    { "success": false, "message": "Sale cannot be completed",
      "errors": [ { "medicineId": "med-5", "message": "Cefadine 200: only expired stock remains. Expired medicines cannot be sold." } ] }

Forbidden (403): `{ "success": false, "message": "You do not have permission to perform this action" }`
