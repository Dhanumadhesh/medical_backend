import { after, before, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { call, key, login, reset, sell, start, stop } from './helpers.js';
import { addDays, expiryBucket, isExpired } from '../src/utils/date.js';
import { allocatePaise } from '../src/utils/money.js';

let admin;
let staff;
const stock = async (id) => (await call('GET', `/medicines/${id}`, { token: admin })).data.availableStock;
const batch = async (id) => (await call('GET', `/batches/${id}`, { token: admin })).data;

before(start);
after(stop);
beforeEach(async () => {
  await reset();
  admin = await login('priya');
  staff = await login('arjun');
});

describe('pure rules', () => {
  test('expiry boundaries', () => {
    assert.equal(isExpired('2026-03-10', '2026-03-10'), true);
    assert.equal(isExpired('2026-03-11', '2026-03-10'), false);
    const at = (n) => expiryBucket(addDays(n, '2026-01-01'), '2026-01-01');
    assert.deepEqual([0, 1, 30, 31, 60, 61, 90, 91].map(at),
      ['expired', 'days1to30', 'days1to30', 'days31to60', 'days31to60', 'days61to90', 'days61to90', 'later']);
  });
  test('discount allocation adds up exactly', () => {
    assert.equal(allocatePaise(100, [1, 1, 1]).reduce((a, b) => a + b), 100);
  });
});

describe('authentication', () => {
  test('login, me, logout; no password hash returned', async () => {
    const me = await call('GET', '/auth/me', { token: admin });
    assert.equal(me.data.role, 'ADMIN');
    assert.equal('passwordHash' in me.data, false);
    await call('POST', '/auth/logout', { token: admin });
    assert.equal((await call('GET', '/auth/me', { token: admin })).status, 401);
  });
  test('public registration creates a staff account and signs it in', async () => {
    const result = await call('POST', '/auth/register', {
      body: { name: 'New Staff', email: ' New.Staff@Example.com ', password: 'Welcome123' },
    });
    assert.equal(result.status, 201);
    assert.equal(result.data.user.email, 'new.staff@example.com');
    assert.equal(result.data.user.role, 'STAFF');
    assert.equal('passwordHash' in result.data.user, false);
    assert.equal('googleSubject' in result.data.user, false);
    assert.equal((await call('GET', '/auth/me', { token: result.data.token })).data.id, result.data.user.id);

    const elevated = await call('POST', '/auth/register', {
      body: { name: 'Owner', email: 'owner@example.com', password: 'Welcome123', role: 'ADMIN' },
    });
    assert.equal(elevated.status, 400);
    const duplicate = await call('POST', '/auth/register', {
      body: { name: 'Duplicate', email: 'priya@greenleaf.example', password: 'Welcome123' },
    });
    assert.equal(duplicate.status, 409);
  });
  test('Google login reports missing server configuration', async () => {
    const result = await call('POST', '/auth/google', { body: { credential: 'test-token' } });
    assert.equal(result.status, 503);
  });
  test('wrong password, inactive account, missing and forged tokens', async () => {
    const body = { email: 'priya@greenleaf.example', password: 'nope' };
    assert.equal((await call('POST', '/auth/login', { body })).status, 401);
    const inactive = await call('POST', '/auth/login', { body: { email: 'sanjay@greenleaf.example', password: 'StaffPass123' } });
    assert.equal(inactive.status, 403);
    assert.equal((await call('GET', '/medicines')).status, 401);
    assert.equal((await call('GET', '/medicines', { token: 'a.b.c' })).status, 401);
  });
  test('deactivation ends existing sessions', async () => {
    await call('PATCH', '/employees/emp-2/status', { token: admin, body: { status: 'INACTIVE' } });
    assert.equal((await call('GET', '/auth/me', { token: staff })).status, 401);
  });
  test('password change invalidates the old token and password', async () => {
    const change = await call('PUT', '/profile/password', { token: staff, body: { currentPassword: 'StaffPass123', newPassword: 'Changed456x' } });
    assert.equal(change.status, 200);
    assert.equal((await call('GET', '/auth/me', { token: staff })).status, 401);
    const again = await call('POST', '/auth/login', { body: { email: 'arjun@greenleaf.example', password: 'Changed456x' } });
    assert.equal(again.status, 200);
  });
});

describe('authorization', () => {
  test('staff cannot reach admin operations', async () => {
    const cases = [['GET', '/admin/dashboard'], ['GET', '/employees'], ['GET', '/suppliers'], ['GET', '/purchases'], ['GET', '/reports/sales'],
      ['GET', '/audit-logs'], ['GET', '/expiry/risk'], ['GET', '/notifications'], ['GET', '/adjustments'],
      ['POST', '/medicines'], ['POST', '/batches'], ['POST', '/purchases/pur-2/receive']];
    for (const [method, path] of cases) assert.equal((await call(method, path, { token: staff })).status, 403, `${method} ${path}`);
    assert.equal((await call('GET', '/settings', { token: staff })).status, 200);
    const adjust = await call('POST', '/adjustments', { token: staff, body: { batchId: 'bat-1', type: 'DAMAGED', quantity: 1, reason: 'broken strip' } });
    assert.equal(adjust.status, 403);
  });
  test('cost fields are hidden from staff', async () => {
    const detail = await call('GET', '/medicines/med-2', { token: staff });
    assert.equal('purchasePrice' in detail.data.batches[0], false);
    const sale = await sell(staff, [{ medicineId: 'med-1', quantity: 1 }]);
    assert.equal('unitCost' in sale.data.items[0], false);
  });
  test('role in the body is rejected, and cannot be self-assigned', async () => {
    assert.equal((await call('PUT', '/profile', { token: staff, body: { role: 'ADMIN' } })).status, 400);
  });
  test('staff see only their own sales', async () => {
    const list = await call('GET', '/sales?limit=100&staffId=emp-3', { token: staff });
    assert.ok(list.data.items.every((s) => s.staffId === 'emp-2'));
    const other = (await call('GET', '/sales?staffId=emp-3', { token: admin })).data.items[0];
    assert.equal((await call('GET', `/sales/${other.id}`, { token: staff })).status, 404);
  });
});

describe('FEFO and sales', () => {
  test('allocates across batches, earliest valid expiry first, skipping expired', async () => {
    const sale = await sell(staff, [{ medicineId: 'med-2', quantity: 50 }]);
    assert.equal(sale.status, 201);
    assert.deepEqual(sale.data.items.map((i) => [i.batchId, i.quantity]), [['bat-4', 40], ['bat-5', 10]]);
    assert.equal(sale.data.total, 170);
    assert.equal((await batch('bat-3')).quantity, 18); // expired batch untouched
    assert.equal(await stock('med-2'), 140);
  });
  test('expired stock cannot be sold, including a batch expiring today', async () => {
    const only = await sell(staff, [{ medicineId: 'med-5', quantity: 1 }], { prescriptionChecked: true });
    assert.equal(only.status, 409);
    assert.match(only.errors[0].message, /expired/i);
    const today = await sell(staff, [{ medicineId: 'med-8', quantity: 91 }]);
    assert.equal(today.status, 409);
    assert.match(today.errors[0].message, /available 90/);
  });
  test('insufficient stock changes nothing, even for the valid lines', async () => {
    const before = await stock('med-1');
    const result = await sell(staff, [{ medicineId: 'med-1', quantity: 5 }, { medicineId: 'med-2', quantity: 191 }]);
    assert.equal(result.status, 409);
    assert.equal(await stock('med-1'), before);
    assert.equal(await stock('med-2'), 190);
  });
  test('repeated lines are merged before the stock check', async () => {
    const result = await sell(staff, [{ medicineId: 'med-2', quantity: 100 }, { medicineId: 'med-2', quantity: 100 }]);
    assert.equal(result.status, 409);
  });
  test('Idempotency-Key deducts stock once, even concurrently', async () => {
    const idem = key();
    const [a, b] = await Promise.all([1, 2].map(() => sell(staff, [{ medicineId: 'med-2', quantity: 10 }], {}, idem)));
    assert.deepEqual([a.status, b.status].sort(), [200, 201]);
    assert.equal(a.data.invoiceNo, b.data.invoiceNo);
    assert.equal(await stock('med-2'), 180);
    assert.equal((await sell(staff, [{ medicineId: 'med-2', quantity: 11 }], {}, idem)).status, 409);
  });
  test('competing sales cannot oversell; invoice numbers are unique', async () => {
    const results = await Promise.all([1, 2].map(() => sell(staff, [{ medicineId: 'med-2', quantity: 100 }])));
    assert.deepEqual(results.map((r) => r.status).sort(), [201, 409]);
    const next = await sell(staff, [{ medicineId: 'med-1', quantity: 1 }]);
    assert.notEqual(next.data.invoiceNo, results.find((r) => r.status === 201).data.invoiceNo);
  });
  test('prescription confirmation and discount permission', async () => {
    assert.equal((await sell(staff, [{ medicineId: 'med-3', quantity: 1 }])).status, 400);
    assert.equal((await sell(staff, [{ medicineId: 'med-1', quantity: 1 }], { discountPercent: 5 })).status, 403);
    await call('PUT', '/employees/emp-2', { token: admin, body: { permissions: ['sales:discount'] } });
    staff = await login('arjun');
    assert.equal((await sell(staff, [{ medicineId: 'med-1', quantity: 1 }], { discountPercent: 11 })).status, 403);
    const ok = await sell(staff, [{ medicineId: 'med-1', quantity: 100 }], { discountPercent: 10 });
    assert.deepEqual([ok.data.subtotal, ok.data.discount, ok.data.total], [210, 21, 189]);
  });
  test('cancel restores stock once', async () => {
    const sale = (await sell(staff, [{ medicineId: 'med-2', quantity: 50 }])).data;
    const body = { reason: 'Billed by mistake' };
    assert.equal((await call('POST', `/sales/${sale.id}/cancel`, { token: staff, body })).status, 403);
    assert.equal((await call('POST', `/sales/${sale.id}/cancel`, { token: admin, body })).status, 200);
    assert.equal((await call('POST', `/sales/${sale.id}/cancel`, { token: admin, body })).status, 409);
    assert.equal(await stock('med-2'), 190);
  });
  test('returns refund exactly and cannot exceed the quantity sold', async () => {
    const sale = (await sell(admin, [{ medicineId: 'med-1', quantity: 3 }], { discountPercent: 7 })).data;
    const give = (quantity, idem = key()) => call('POST', `/sales/${sale.id}/returns`, {
      token: admin, headers: { 'Idempotency-Key': idem }, body: { items: [{ batchId: 'bat-1', quantity }], reason: 'Customer return', restock: true } });
    const idem = key();
    await give(1, idem);
    await give(1, idem); // retry is ignored
    assert.equal((await batch('bat-1')).quantity, 148);
    assert.equal((await give(3)).status, 409);
    const done = await give(2);
    assert.equal(done.data.status, 'RETURNED');
    assert.equal(done.data.refundedTotal, sale.total);
  });
});

describe('purchases, inventory and adjustments', () => {
  test('stock rises on receipt only, and only once', async () => {
    assert.equal(await stock('med-10'), 0);
    const [a, b] = await Promise.all([1, 2].map(() => call('POST', '/purchases/pur-2/receive', { token: admin })));
    assert.deepEqual([a.status, b.status].sort(), [200, 409]);
    assert.equal(await stock('med-10'), 30);
  });
  test('a failed receipt is rolled back completely', async () => {
    // Second line of pur-2 collides with a batch created after the draft, with other prices.
    await call('POST', '/batches', { token: admin, body: { medicineId: 'med-3', supplierId: 'sup-1', batchNo: 'AMO9002', mfgDate: addDays(-60), expiryDate: addDays(300), quantity: 5, purchasePrice: 6, sellingPrice: 9 } });
    assert.equal((await call('POST', '/purchases/pur-2/receive', { token: admin })).status, 409);
    assert.equal(await stock('med-10'), 0); // first line was undone
    assert.equal((await call('GET', '/purchases/pur-2', { token: admin })).data.status, 'DRAFT');
  });
  test('create, duplicate invoice, cancel', async () => {
    const body = { supplierId: 'sup-1', invoiceNo: 'A-100', purchaseDate: addDays(0), items: [{ medicineId: 'med-1', batchNo: 'NEW1', mfgDate: addDays(-30), expiryDate: addDays(400), quantity: 10, purchasePrice: 1.1, sellingPrice: 2 }] };
    const created = await call('POST', '/purchases', { token: admin, body });
    assert.equal(created.data.total, 11);
    assert.equal((await call('POST', '/purchases', { token: admin, body })).status, 409);
    await call('POST', `/purchases/${created.data.id}/cancel`, { token: admin, body: { reason: 'Order withdrawn' } });
    assert.equal((await call('POST', `/purchases/${created.data.id}/receive`, { token: admin })).status, 409);
  });
  test('adjustments need a reason, never go negative, and respect permissions', async () => {
    const post = (token, body) => call('POST', '/adjustments', { token, body: { batchId: 'bat-3', type: 'EXPIRED_REMOVAL', quantity: 18, reason: 'Disposed safely', ...body } });
    assert.equal((await post(admin, { reason: '' })).status, 400);
    assert.equal((await post(admin, { quantity: 19 })).status, 409);
    assert.equal((await post(admin, { batchId: 'bat-1' })).status, 400); // not expired
    await call('PUT', '/employees/emp-2', { token: admin, body: { permissions: ['stock:adjust'] } });
    staff = await login('arjun');
    assert.equal((await post(staff, { type: 'MISSING' })).status, 403);
    const done = await post(staff, {});
    assert.equal(done.data.performedBy, 'emp-2');
    const risk = await call('GET', '/expiry/risk', { token: admin });
    assert.equal(risk.data.actual.writtenOffToDate.units, 18);
  });
  test('medicine and batch rules', async () => {
    const medicine = { code: 'med-1001', name: 'Copy', brand: 'X', genericName: 'Y', strength: '1 mg', category: 'Analgesic', form: 'Tablet', manufacturer: 'Z', mrp: 5 };
    assert.equal((await call('POST', '/medicines', { token: admin, body: medicine })).status, 409);
    assert.equal((await call('POST', '/medicines', { token: admin, body: { ...medicine, code: 'NEW-1' } })).status, 201);
    assert.equal((await call('PUT', '/batches/bat-1', { token: admin, body: { quantity: 999 } })).status, 400);
    const bad = { medicineId: 'med-1', supplierId: 'sup-1', batchNo: 'B1', mfgDate: addDays(-10), expiryDate: addDays(100), quantity: 5, purchasePrice: 1, sellingPrice: 2 };
    for (const patch of [{ expiryDate: addDays(-1) }, { mfgDate: addDays(5) }, { sellingPrice: 3 }, { quantity: -1 }, { expiryDate: '2027-02-30' }]) {
      assert.equal((await call('POST', '/batches', { token: admin, body: { ...bad, ...patch } })).status, 400, JSON.stringify(patch));
    }
  });
});

describe('read models and input handling', () => {
  test('dashboards, expiry buckets and low stock', async () => {
    const d = (await call('GET', '/admin/dashboard', { token: admin })).data;
    assert.equal(d.totalMedicines, 10);
    assert.equal(d.expiredMedicines, 3);
    const { days1to30: a, days31to60: b, days61to90: c } = d.expiringSoon.buckets;
    assert.equal(a.batches + b.batches + c.batches, d.expiringSoon.cumulative.within90.batches);
    assert.equal(d.today.purchases.receivedCount, 1);
    const s = (await call('GET', '/staff/dashboard', { token: staff })).data;
    assert.ok(s.lowStockAlerts.count >= 3);
    assert.equal(s.recentTransactions.length, 5);
  });
  test('every report runs', async () => {
    const names = (await call('GET', '/reports', { token: admin })).data;
    assert.equal(names.length, 13);
    for (const name of names) assert.equal((await call('GET', `/reports/${name}`, { token: admin })).status, 200, name);
    assert.equal((await call('GET', '/reports/toString', { token: admin })).status, 404);
  });
  test('search, filter, pagination, notifications, audit, settings, employees', async () => {
    const found = await call('GET', '/medicines?q=ibupro&limit=1', { token: staff });
    assert.equal(found.data.items[0].id, 'med-2');
    const page = await call('GET', '/medicines?limit=3&page=2&sortBy=code&order=desc', { token: admin });
    assert.deepEqual(page.data.items.map((m) => m.code), ['MED-1007', 'MED-1006', 'MED-1005']);
    const unread = (await call('GET', '/notifications', { token: admin })).data.unreadCount;
    await call('PATCH', '/notifications/pending:pur-2/read', { token: admin, body: { read: true } });
    assert.equal((await call('GET', '/notifications', { token: admin })).data.unreadCount, unread - 1);
    assert.ok((await call('GET', '/audit-logs', { token: admin })).data.items.length);
    assert.equal((await call('PUT', '/settings', { token: admin, body: { categories: ['Cardiac'] } })).status, 409);
    const person = { name: 'New Person', email: 'new@greenleaf.example', phone: '9876500000', designation: 'Assistant', shift: 'Night', password: 'Welcome123' };
    const made = await call('POST', '/employees', { token: admin, body: person });
    assert.equal(made.status, 201);
    assert.equal('passwordHash' in made.data, false);
    assert.equal((await call('PATCH', '/employees/emp-1/status', { token: admin, body: { status: 'INACTIVE' } })).status, 409);
  });
  test('invalid input gets a consistent error', async () => {
    const empty = await sell(staff, []);
    assert.equal(empty.status, 400);
    assert.equal(empty.success, false);
    for (const quantity of [0, -1, 1.5, '2']) assert.equal((await sell(staff, [{ medicineId: 'med-1', quantity }])).status, 400);
    assert.equal((await sell(staff, [{ medicineId: 'med-1', quantity: 1, unitPrice: 0.01 }])).status, 400);
    assert.equal((await call('POST', '/sales', { token: staff, body: {} })).status, 400); // no key
    assert.equal((await call('POST', '/auth/login', { raw: '{bad' })).status, 400);
    assert.equal((await call('GET', '/medicines?limit=1000', { token: admin })).status, 400);
    assert.equal((await call('GET', '/nope')).status, 404);
  });
  test('security headers and CORS', async () => {
    const allowed = await call('GET', '/health', { headers: { Origin: 'http://localhost:5173' } });
    assert.equal(allowed.headers.get('access-control-allow-origin'), 'http://localhost:5173');
    const viteFallback = await call('GET', '/health', { headers: { Origin: 'http://localhost:5174' } });
    assert.equal(viteFallback.headers.get('access-control-allow-origin'), 'http://localhost:5174');
    assert.equal(allowed.headers.get('x-content-type-options'), 'nosniff');
    const denied = await call('GET', '/health', { headers: { Origin: 'https://evil.example' } });
    assert.equal(denied.headers.get('access-control-allow-origin'), null);
  });
});

describe('rate limiting', () => {
  test('repeated failed logins are blocked', async () => {
    let last;
    for (let i = 0; i < 12; i += 1) last = await call('POST', '/auth/login', { body: { email: 'x@y.example', password: 'wrong' } });
    assert.equal(last.status, 429);
  });
});
