// Employee management (admin) and self-service profile (everyone).
import bcrypt from 'bcrypt';
import { userRepository } from '../repositories/index.js';
import { runInTransaction } from '../repositories/transaction.js';
import { ROLES, STATUS } from '../constants/index.js';
import { badRequest, conflict, notFound } from '../utils/errors.js';
import { paginate, search } from '../utils/list.js';
import { hashPassword, publicUser } from './authService.js';
import { diff, record } from './auditService.js';

async function find(id) {
  const user = await userRepository.findById(id);
  if (!user) throw notFound('Employee');
  return user;
}

export async function listEmployees({ q, role, status, ...page }) {
  const users = (await userRepository.findAll()).filter((u) => (!role || u.role === role) && (!status || u.status === status));
  return paginate(search(users, q, ['name', 'email', 'phone']).map(publicUser), { sortBy: 'name', ...page });
}

export const getEmployee = async (id) => publicUser(await find(id));

export async function createEmployee(actor, { password, ...data }) {
  const passwordHash = await hashPassword(password); // slow, so done outside the transaction
  return runInTransaction(async () => {
    if (await userRepository.findOne({ email: data.email })) throw conflict('An account with this email already exists');
    const user = await userRepository.create({ ...data, permissions: data.role === ROLES.STAFF ? data.permissions : [], passwordHash, tokenVersion: 0, status: STATUS.ACTIVE });
    await record(actor, 'CREATE', 'employee', user.id, { email: user.email, role: user.role });
    return publicUser(user);
  });
}

export const updateEmployee = (actor, id, patch) =>
  runInTransaction(async () => {
    const before = await find(id);
    // Prevents an admin from locking themselves (and possibly the pharmacy) out.
    if (actor.id === id && ((patch.role && patch.role !== before.role) || patch.status === STATUS.INACTIVE)) {
      throw conflict('You cannot change your own role or deactivate your own account');
    }
    const other = patch.email && (await userRepository.findOne({ email: patch.email }));
    if (other && other.id !== id) throw conflict('An account with this email already exists');
    const next = { ...patch };
    if (next.role === ROLES.ADMIN) next.permissions = [];
    const accessChanged = ['role', 'status', 'permissions'].some((k) => k in next && JSON.stringify(next[k]) !== JSON.stringify(before[k]));
    const user = await userRepository.update(id, { ...next, tokenVersion: before.tokenVersion + (accessChanged ? 1 : 0) });
    await record(actor, 'UPDATE', 'employee', id, diff(before, next));
    return publicUser(user);
  });

async function setPassword(actor, id, password, action) {
  const passwordHash = await hashPassword(password);
  await runInTransaction(async () => {
    const user = await find(id);
    await userRepository.update(id, { passwordHash, tokenVersion: user.tokenVersion + 1 });
    await record(actor, action, 'employee', id);
  });
}

export const resetPassword = (actor, id, password) => setPassword(actor, id, password, 'RESET_PASSWORD');

export async function changeOwnPassword(actor, { currentPassword, newPassword }) {
  const user = await find(actor.id);
  if (!user.passwordHash) throw badRequest('This account uses Google sign-in and has no password set');
  if (!(await bcrypt.compare(currentPassword, user.passwordHash))) throw badRequest('Current password is incorrect');
  if (currentPassword === newPassword) throw badRequest('New password must be different from the current one');
  await setPassword(actor, actor.id, newPassword, 'CHANGE_PASSWORD');
}

export const updateProfile = (actor, patch) =>
  runInTransaction(async () => {
    const before = await find(actor.id);
    const user = await userRepository.update(actor.id, patch);
    await record(actor, 'UPDATE', 'profile', actor.id, diff(before, patch));
    return publicUser(user);
  });
