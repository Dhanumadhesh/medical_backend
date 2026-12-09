import * as authService from '../services/authService.js';
import * as userService from '../services/userService.js';
import { send } from '../utils/response.js';

export const login = async (req, res) => send(res, await authService.login(req.valid.body), 'Logged in');
export const register = async (req, res) => send(res, await authService.register(req.valid.body), 'Account created', 201);
export const googleLogin = async (req, res) => send(res, await authService.googleLogin(req.valid.body), 'Logged in');
export const me = (req, res) => send(res, req.user);
export const logout = async (req, res) => {
  await authService.logout(req.user, req.token);
  send(res, {}, 'Logged out');
};
export const updateProfile = async (req, res) => send(res, await userService.updateProfile(req.user, req.valid.body), 'Profile updated');
export const changePassword = async (req, res) => {
  await userService.changeOwnPassword(req.user, req.valid.body);
  send(res, {}, 'Password changed. Please log in again.');
};
