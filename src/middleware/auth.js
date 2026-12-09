import { authenticateToken } from '../services/authService.js';
import { ROLES } from '../constants/index.js';
import { forbidden, unauthorized } from '../utils/errors.js';

export async function authenticate(req, res, next) {
  const [scheme, token] = (req.get('authorization') ?? '').split(' ');
  if (scheme !== 'Bearer' || !token) throw unauthorized();
  const { user, payload } = await authenticateToken(token);
  req.user = user;
  req.token = payload;
  next();
}

export const authorize = (...roles) => (req, res, next) => {
  if (!roles.includes(req.user.role)) throw forbidden();
  next();
};

export const adminOnly = authorize(ROLES.ADMIN);
