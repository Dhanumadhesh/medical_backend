import { randomUUID } from 'node:crypto';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { OAuth2Client } from 'google-auth-library';
import { env } from '../config/env.js';
import { revokedTokenRepository, userRepository } from '../repositories/index.js';
import { runInTransaction } from '../repositories/transaction.js';
import { ROLES, STATUS } from '../constants/index.js';
import { AppError, unauthorized, forbidden, conflict } from '../utils/errors.js';
import { record } from './auditService.js';

const bootId = randomUUID();
const googleClient = new OAuth2Client();
// Compared against when the email is unknown, to keep response timing similar.
const dummyHash = bcrypt.hashSync(randomUUID(), env.bcryptRounds);

export const publicUser = ({ passwordHash, tokenVersion, googleSubject, ...user }) => user;
export const hashPassword = (password) => bcrypt.hash(password, env.bcryptRounds);

async function createSession(user, action = 'LOGIN') {
  if (user.status !== STATUS.ACTIVE) throw forbidden('This account is inactive. Contact the pharmacy owner.');
  const token = jwt.sign({ sub: user.id, ver: user.tokenVersion, ...(env.storageMode === 'memory' ? { sid: bootId } : {}) }, env.jwtSecret, { algorithm: 'HS256', expiresIn: env.jwtExpiresIn, jwtid: randomUUID() });
  await runInTransaction(() => record(user, action, 'auth', user.id));
  return { token, tokenType: 'Bearer', expiresIn: env.jwtExpiresIn, user: publicUser(user) };
}

export async function login({ email, password }) {
  const user = await userRepository.findOne({ email });
  const valid = await bcrypt.compare(password, user?.passwordHash ?? dummyHash);
  if (!user || !valid) throw unauthorized('Invalid email or password');
  return createSession(user);
}

export async function register({ name, email, password,role=ROLES.STAFF }) {
  const passwordHash = await hashPassword(password);
  return runInTransaction(async () => {
    if (await userRepository.findOne({ email })) throw conflict('An account with this email already exists');
    let user;
    try {
      user = await userRepository.create({
        name,
        email,
        phone: '',
        address: '',
        designation: 'Pharmacist',
        shift: 'Full day',
        role,
        status: STATUS.ACTIVE,
        permissions: [],
        tokenVersion: 0,
        passwordHash,
      });
    } catch (error) {
      if (error.code === 11000) throw conflict('An account with this email already exists');
      throw error;
    }
    return createSession(user, 'REGISTER');
  });
}

export async function googleLogin({ credential }) {
  if (!env.googleClientId) throw new AppError(503, 'Google sign-in is not configured on the backend');

  let claims;
  try {
    const ticket = await googleClient.verifyIdToken({ idToken: credential, audience: env.googleClientId });
    claims = ticket.getPayload();
  } catch {
    throw unauthorized('Google sign-in could not be verified');
  }
  if (!claims?.sub || !claims.email || claims.email_verified !== true) {
    throw unauthorized('Google must provide a verified email address');
  }

  const email = claims.email.trim().toLowerCase();
  return runInTransaction(async () => {
    let user = await userRepository.findOne({ googleSubject: claims.sub });
    let isNew = false;
    if (!user) {
      user = await userRepository.findOne({ email });
      if (user?.googleSubject && user.googleSubject !== claims.sub) {
        throw unauthorized('This Google account is not linked to the existing account');
      }
      if (user) {
        user = await userRepository.update(user.id, { googleSubject: claims.sub });
      } else {
        isNew = true;
        try {
          user = await userRepository.create({
            name: (claims.name || email.split('@')[0]).trim().slice(0, 80),
            email,
            phone: '',
            address: '',
            designation: 'Pharmacist',
            shift: 'Full day',
            role: ROLES.STAFF,
            status: STATUS.ACTIVE,
            permissions: [],
            tokenVersion: 0,
            googleSubject: claims.sub,
          });
        } catch (error) {
          if (error.code === 11000) throw conflict('An account with this email already exists');
          throw error;
        }
      }
    }
    return createSession(user, isNew ? 'REGISTER' : 'LOGIN');
  });
}

/** Role and status are read from the repository on every request, never from the token or body. */
export async function authenticateToken(token) {
  let payload;
  try {
    payload = jwt.verify(token, env.jwtSecret, { algorithms: ['HS256'] });
  } catch {
    throw unauthorized('Invalid or expired token');
  }
  const user = await userRepository.findById(payload.sub);
  const revoked = await revokedTokenRepository.findOne({ jti: payload.jti });
  if (!user || revoked || (env.storageMode === 'memory' && payload.sid !== bootId) || payload.ver !== user.tokenVersion) throw unauthorized('Session is no longer valid. Please log in again.');
  if (user.status !== STATUS.ACTIVE) throw forbidden('This account is inactive');
  return { user: publicUser(user), payload };
}

export const logout = (user, { jti, exp }) =>
  runInTransaction(async () => {
    await revokedTokenRepository.create({ jti, expiresAt: new Date(exp * 1000) });
    await record(user, 'LOGOUT', 'auth', user.id);
  });
