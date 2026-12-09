# Pharmacy Backend — Medicine Expiry & Stock Management API

Node.js + Express 5 (ES modules) REST API for the MediTrack frontend.

> By default, the server uses MongoDB. Configure `MONGODB_URI` in `.env` before starting it. Tests explicitly use the in-memory repository.

## Setup
Requires Node.js 20.19+.

    npm install
    npm run setup    # creates .env with a random JWT secret and demo passwords
    # Set MONGODB_URI in .env to your MongoDB Atlas connection string
    npm start        # http://localhost:5000/api   (npm run dev to auto-restart)
    npm test         # end-to-end and business-rule tests

Users can create an account through `POST /api/auth/register`; public sign-ups always receive the `STAFF` role. Default demo emails are `dhanuadmin@gmail.com` (ADMIN) and `dhanuuser@gmail.com` (STAFF). Their passwords are the private `SEED_ADMIN_PASSWORD` and `SEED_STAFF_PASSWORD` values in `.env`; do not commit real passwords.

Demo accounts are seeded when MongoDB is empty. For an existing development database, set the email and password variables in `.env`, then run `npm run sync-demo-accounts -- --confirm` to create or update only these two accounts without deleting pharmacy data. This invalidates their existing sessions. Do not run this command against production data.

Google sign-in is optional. Set `GOOGLE_CLIENT_ID` in this backend's `.env` and the matching `VITE_GOOGLE_CLIENT_ID` in the frontend's `.env`. Use a Google OAuth **Web application** client and add the frontend origin (for example, `http://localhost:5174`) as an authorized JavaScript origin. The backend verifies each Google ID token; new Google accounts are created as `STAFF`.

Docs: [API reference](docs/API.md) · [Talend test cases](docs/TALEND_TESTS.md) · [MongoDB setup](docs/MONGODB.md)

## Architecture
    routes -> middleware (auth, role, validation) -> controllers -> services -> repositories -> MongoDB

    server.js          start-up only
    src/app.js         Express app: Helmet, CORS, JSON, routes, errors
    src/config         environment validation
    src/routes         endpoints and who may call them
    src/middleware     auth, authorization, validation, rate limit, errors
    src/validators     strict Zod schemas
    src/controllers    HTTP in and out
    src/services       all business rules (shared by Admin and Staff)
    src/repositories   data access and the transaction helper
    src/data           in-memory test store and demo seed data
    src/database       MongoDB Atlas connection and first-run indexes/seed
    src/utils          dates, money, lists, errors, responses

## Business rules
- **FEFO:** earliest valid expiry first, split across batches. Expired or inactive batches are never allocated.
- **Expired** means on or after the expiry date. Dates are date-only, in `APP_TIMEZONE`.
- **Expiry buckets** are exclusive: 1–30, 31–60, 61–90 days. `cumulative` / `window=N` mean 1..N.
- **Usable stock:** active, unexpired batches of active medicines. **Low stock:** usable ≤ `reorderLevel` (includes zero).
- **Sales:** every line is validated before any stock changes; prices come from the batch; GST is included in prices.
- **Money:** rupees with 2 decimals in the API, integer paise in calculations.
- **Purchases:** DRAFT → RECEIVED or CANCELLED. Only receipt adds stock, once.
- **Returns:** not restocked unless `restock: true`. Cancellation always restores stock.

## Permissions
Admin can do everything. Staff can search medicines and stock, check expiry, sell, see **their own** sales and manage their profile. Staff never see purchase cost or supplier on stock records.

Optional grants (off by default), set by an admin in an employee's `permissions`:

| Permission | Allows |
|---|---|
| `sales:discount` | Discount up to `maxStaffDiscountPercent` |
| `sales:cancel` | Cancel own sales made today |
| `sales:return` | Process returns on own sales |
| `stock:adjust` | Record DAMAGED and EXPIRED_REMOVAL only |

## Security
Helmet, CORS allow-list, bcrypt, HS256 JWT, role and status read from the data layer on every request, strict schemas (unknown fields rejected), 100 kB body limit, failed-login rate limiting, no password hashes in responses.

**Logout and invalidation:** logout persists the token ID in MongoDB with a TTL expiry. Password change, reset, deactivation, role or permission change bump `tokenVersion`, ending that user's sessions. In memory test mode, logout records and process-bound session IDs are temporary.

## Implemented
Authentication and roles; admin and staff dashboards; medicine catalogue; batches; expiry and risk estimate; suppliers; purchases; sales, cancellation and returns; stock adjustments; employees; 13 reports; notifications; audit log; settings; profile.

## Limitations
- MongoDB persistence requires a replica-set deployment for transactions (Atlas clusters support this). The rate limiter is per process.
- Filtering, sorting and reports run in memory over all records; move them into database queries later.
- Seeded historical sales exist for reports and estimates but did not deduct the seeded stock, so cancelling or restocking one adds units.
- The risk figure is a projection from recent sales, not a forecast model (no seasonality).
- A received purchase cannot be cancelled; correct it with stock adjustments.
- Batch dates, number and purchase price are not editable. To fix a mistake, adjust the batch to zero, deactivate it and create it again.
- Stock adjustments have no idempotency key: submitting twice records two adjustments.
- A read marker on an alert stays while the same condition persists.
- No refresh tokens, forgot-password email, payment processing, image upload, Docker or deployment setup.
- Audit logs are append-only through the API, but are not tamper-proof storage.

## React frontend
The frontend calls this API using `VITE_API_BASE_URL` (defaults to `http://localhost:5001/api`). Its display values are adapted to the API in the frontend service layer:

| Frontend | API |
|---|---|
| `Active` / `Inactive` | `ACTIVE` / `INACTIVE` |
| Purchase `Ordered`, one medicine per order | `DRAFT`, `items[]` |
| `Cash`, `UPI`, `Card` | `CASH`, `UPI`, `CARD` |
| Adjustment `Damaged`, `Count shortage`, `Count surplus` | `DAMAGED`, `MISSING`, `CORRECTION` + `direction` |
| Admin cannot create sales | Admin can (as your backend brief asks) |
| Delete buttons | Deactivate (`PATCH .../status`) |

Checkout sends an `Idempotency-Key` header and reuses it on retry. API permissions and business rules remain enforced by the backend.
