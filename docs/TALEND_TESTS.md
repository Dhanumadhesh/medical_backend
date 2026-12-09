# Talend API Tester walkthrough
1. Start the server (`npm start`). **Restart it before a run** so the seed numbers below match.
2. For each case, create a request with the method and URL (`http://localhost:5000/api` + path).
3. Add header `Content-Type: application/json` and paste the body in the BODY panel (text/JSON).
4. Run T01 and T02, copy each `data.token`, and add header `Authorization: Bearer <token>`. "Admin" and "Staff" below mean which token to use.
5. Save the requests in a project to reuse them. Tokens stop working after a restart; log in again.

Passwords are in `.env`. Run the cases in order.

## Authentication
| ID | Request | Body | Expect |
|---|---|---|---|
| T01 | POST /auth/login | `{"email":"dhanuadmin@gmail.com","password":"<SEED_ADMIN_PASSWORD>"}` | 200, token |
| T02 | POST /auth/login | `{"email":"arjun@greenleaf.example","password":"<STAFF>"}` | 200, token |
| T03 | POST /auth/login | `{"email":"sanjay@greenleaf.example","password":"<STAFF>"}` | 403 inactive |
| T04 | POST /auth/login | `{"email":"dhanuadmin@gmail.com","password":"wrong"}` | 401 |
| T05 | GET /auth/me (no token) | | 401 |

## Permissions
| ID | Who | Request | Expect |
|---|---|---|---|
| T10 | Admin | GET /admin/dashboard | 200: 10 medicines, 1532 units, 19 batches, 3 low, 3 expired |
| T11 | Staff | GET /admin/dashboard | 403 |
| T12 | Staff | POST /medicines `{}` | 403 |
| T13 | Staff | GET /employees | 403 |
| T14 | Staff | GET /medicines/med-2 | 200, batches have no `purchasePrice` |
| T15 | Staff | PUT /profile `{"role":"ADMIN"}` | 400 |

## FEFO and duplicate protection (Staff)
All POST /sales; add header `Idempotency-Key`.

| ID | Key | Body | Expect |
|---|---|---|---|
| T20 | fefo-test-01 | `{"items":[{"medicineId":"med-2","quantity":50}],"paymentMethod":"CASH"}` | 201: bat-4 × 40, then bat-5 × 10; total 170; expired bat-3 unused |
| T21 | fefo-test-01 | same as T20 | 200, same invoice, no second deduction |
| T22 | fefo-test-01 | quantity 51 | 409 key reused |
| T23 | — | GET /medicines/med-2 | `availableStock` 140 |

## Expired and insufficient stock (Staff)
| ID | Key | Body | Expect |
|---|---|---|---|
| T30 | expired-test-01 | `{"items":[{"medicineId":"med-5","quantity":1}],"paymentMethod":"CASH","prescriptionChecked":true}` | 409 only expired stock |
| T31 | expired-test-02 | `{"items":[{"medicineId":"med-8","quantity":91}],"paymentMethod":"CASH"}` | 409, available 90 (the batch expiring today is excluded) |
| T32 | short-test-01 | `{"items":[{"medicineId":"med-1","quantity":5},{"medicineId":"med-2","quantity":141}],"paymentMethod":"CASH"}` | 409; med-1 stock unchanged |
| T33 | short-test-02 | `{"items":[{"medicineId":"med-10","quantity":1}],"paymentMethod":"CASH","prescriptionChecked":true}` | 409 available 0 |

## Invalid input (Staff, POST /sales with a fresh key each)
| ID | Change | Expect |
|---|---|---|
| T40 | `"items": []` | 400 |
| T41 | quantity `0`, `-1`, `1.5` or `"2"` | 400 |
| T42 | add `"unitPrice": 0.01` to an item | 400 unknown field |
| T43 | `"paymentMethod": "CHEQUE"` | 400 |
| T44 | no Idempotency-Key header | 400 |
| T45 | med-3 without `prescriptionChecked` | 400 |
| T46 | `"discountPercent": 5` | 403 |
| T47 | body `{bad` | 400 invalid JSON |

## Purchases and adjustments (Admin)
| ID | Request | Body | Expect |
|---|---|---|---|
| T50 | POST /purchases/pur-2/receive | | 200; med-10 stock becomes 30 |
| T51 | POST /purchases/pur-2/receive | | 409; stock stays 30 |
| T52 | POST /adjustments | `{"batchId":"bat-3","type":"EXPIRED_REMOVAL","quantity":19,"reason":"Disposed per policy"}` | 409 would go negative |
| T53 | POST /adjustments | same with quantity 18 | 201, `performedBy` emp-1 |
| T54 | GET /expiry/risk | | `actual.writtenOffToDate.units` 18; `estimate` listed separately |
| T55 | GET /audit-logs | | entries for the sale, receipt and adjustment |

## Logout
| ID | Request | Expect |
|---|---|---|
| T60 | POST /auth/logout (Staff) | 200 |
| T61 | GET /auth/me (same token) | 401 |

Repeating failed logins more than 10 times in 15 minutes returns 429; restart the server to clear it.
