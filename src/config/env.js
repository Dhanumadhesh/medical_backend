import 'dotenv/config';

const fail = (message) => {
  throw new Error(`Configuration error: ${message}. Run "npm run setup" or see .env.example.`);
};
const required = (key, minLength) => {
  const value = process.env[key];
  if (!value || value.length < minLength) fail(`${key} must be set (at least ${minLength} characters)`);
  return value;
};
const integer = (key, fallback, min, max) => {
  const value = Number(process.env[key] || fallback);
  if (!Number.isInteger(value) || value < min || value > max) fail(`${key} must be a whole number from ${min} to ${max}`);
  return value;
};
const nodeEnv = process.env.NODE_ENV || 'development';
const storageMode = process.env.STORAGE_MODE || (nodeEnv === 'test' ? 'memory' : 'mongodb');
if (!['mongodb', 'memory'].includes(storageMode)) fail('STORAGE_MODE must be "mongodb" or "memory"');

export const env = Object.freeze({
  nodeEnv,
  storageMode,
  mongodbUri: process.env.MONGODB_URI || '',
  mongodbDatabase: process.env.MONGODB_DB || 'meditrack',
  googleClientId: process.env.GOOGLE_CLIENT_ID || '',
  port: integer('PORT', 5000, 1, 65535),
  jwtSecret: required('JWT_SECRET', 32),
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '8h',
  bcryptRounds: integer('BCRYPT_ROUNDS', 12, 4, 15),
  corsOrigins: (process.env.CORS_ORIGINS || 'http://localhost:5173').split(',').map((s) => s.trim()),
  timezone: process.env.APP_TIMEZONE || 'Asia/Kolkata',
  loginRateLimit: integer('LOGIN_RATE_LIMIT', 10, 1, 10000),
  seedAdminEmail: (process.env.SEED_ADMIN_EMAIL || 'dhanuadmin@gmail.com').trim().toLowerCase(),
  seedStaffEmail: (process.env.SEED_STAFF_EMAIL || 'dhanuuser@gmail.com').trim().toLowerCase(),
  seedAdminPassword: required('SEED_ADMIN_PASSWORD', 8),
  seedStaffPassword: required('SEED_STAFF_PASSWORD', 8),
});
