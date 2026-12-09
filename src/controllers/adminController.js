import * as dashboards from '../services/dashboardService.js';
import * as users from '../services/userService.js';
import * as reportService from '../services/reportService.js';
import * as notifications from '../services/notificationService.js';
import * as auditService from '../services/auditService.js';
import * as settingsService from '../services/settingsService.js';
import { notFound } from '../utils/errors.js';
import { send } from '../utils/response.js';

export const adminDashboard = async (req, res) => send(res, await dashboards.adminDashboard(req.user));
export const staffDashboard = async (req, res) => send(res, await dashboards.staffDashboard(req.user));

export const listEmployees = async (req, res) => send(res, await users.listEmployees(req.valid.query));
export const getEmployee = async (req, res) => send(res, await users.getEmployee(req.valid.params.id));
export const createEmployee = async (req, res) => send(res, await users.createEmployee(req.user, req.valid.body), 'Employee created', 201);
export const updateEmployee = async (req, res) => send(res, await users.updateEmployee(req.user, req.valid.params.id, req.valid.body), 'Employee updated');
export const resetPassword = async (req, res) => {
  await users.resetPassword(req.user, req.valid.params.id, req.valid.body.newPassword);
  send(res, {}, 'Password reset');
};

export const listReports = (req, res) => send(res, Object.keys(reportService.reports));
export const runReport = async (req, res) => {
  if (!Object.hasOwn(reportService.reports, req.params.type)) throw notFound('Report');
  send(res, await reportService.runReport(req.params.type, req.valid.query));
};

export const listNotifications = async (req, res) => send(res, await notifications.listNotifications(req.user, req.valid.query));
export const markOne = async (req, res) => send(res, await notifications.setRead(req.user, req.params.id, req.valid.body.read));
export const markAll = async (req, res) => send(res, await notifications.setRead(req.user, null, req.valid.body.read));

export const auditLogs = async (req, res) => send(res, await auditService.listLogs(req.valid.query));
export const getSettings = async (req, res) => send(res, await settingsService.getSettings());
export const updateSettings = async (req, res) => send(res, await settingsService.updateSettings(req.user, req.valid.body), 'Settings updated');
