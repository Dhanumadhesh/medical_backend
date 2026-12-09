// Test configuration is set before the app is imported.
process.env.JWT_SECRET = 'test-secret-'.padEnd(48, 'x');
process.env.NODE_ENV = 'test';
process.env.STORAGE_MODE = 'memory';
process.env.CORS_ORIGINS = 'http://localhost:5173,http://localhost:5174';
process.env.GOOGLE_CLIENT_ID = '';
process.env.SEED_ADMIN_EMAIL = 'priya@greenleaf.example';
process.env.SEED_STAFF_EMAIL = 'arjun@greenleaf.example';
process.env.SEED_ADMIN_PASSWORD = 'AdminPass123';
process.env.SEED_STAFF_PASSWORD = 'StaffPass123';
process.env.BCRYPT_ROUNDS = '4';
process.env.LOGIN_RATE_LIMIT = '10';

const { createApp } = await import('../src/app.js');
const { seedStore } = await import('../src/data/seed.js');

let base;
let server;
let keys = 0;

export async function start() {
  await seedStore();
  server = createApp().listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://localhost:${server.address().port}/api`;
}
export const stop = () => server.close();
export const reset = () => seedStore();
export const key = () => `test-key-${++keys}-${Date.now()}`;

export async function call(method, path, { token, body, headers = {}, raw } = {}) {
  const response = await fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers },
    body: raw ?? (body ? JSON.stringify(body) : undefined),
  });
  return { status: response.status, headers: response.headers, ...(await response.json()) };
}

export const login = async (who) => {
  const password = who === 'priya' ? 'AdminPass123' : 'StaffPass123';
  const result = await call('POST', '/auth/login', { body: { email: `${who}@greenleaf.example`, password } });
  return result.data.token;
};

export const sell = (token, items, extra = {}, idem = key()) =>
  call('POST', '/sales', { token, headers: { 'Idempotency-Key': idem }, body: { items, paymentMethod: 'CASH', ...extra } });
