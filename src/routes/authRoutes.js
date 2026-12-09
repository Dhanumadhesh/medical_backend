import { Router } from 'express';
import * as c from '../controllers/authController.js';
import { authenticate } from '../middleware/auth.js';
import { credentialLimiter } from '../middleware/rateLimit.js';
import { validate } from '../middleware/validate.js';
import { auth } from '../validators/index.js';

export const authRoutes = Router()
  .post('/login', credentialLimiter, validate({ body: auth.login }), c.login)
  .post('/register', credentialLimiter, validate({ body: auth.register }), c.register)
  .post('/google', credentialLimiter, validate({ body: auth.google }), c.googleLogin)
  .get('/me', authenticate, c.me)
  .post('/logout', authenticate, c.logout);

export const profileRoutes = Router()
  .use(authenticate)
  .get('/', c.me)
  .put('/', validate({ body: auth.profile }), c.updateProfile)
  .put('/password', credentialLimiter, validate({ body: auth.changePassword }), c.changePassword);
