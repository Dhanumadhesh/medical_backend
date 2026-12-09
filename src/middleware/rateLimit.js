import rateLimit from 'express-rate-limit';
import { env } from '../config/env.js';

// Counts only failed attempts. The counter is in memory, per server process.
export const credentialLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: env.loginRateLimit,
  skipSuccessfulRequests: true,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { success: false, message: 'Too many attempts. Try again in 15 minutes.' },
});
