import { Router } from 'express';
import * as c from '../controllers/adminController.js';
import { adminOnly, authenticate, authorize } from '../middleware/auth.js';
import { validate, withId } from '../middleware/validate.js';
import { ROLES } from '../constants/index.js';
import { audit, employee, notification, report, settings } from '../validators/index.js';

export const dashboardRoutes = Router()
  .get('/admin/dashboard', authenticate, adminOnly, c.adminDashboard)
  .get('/staff/dashboard', authenticate, authorize(ROLES.STAFF, ROLES.ADMIN), c.staffDashboard);

export const employeeRoutes = Router()
  .use(authenticate, adminOnly)
  .get('/', validate({ query: employee.query }), c.listEmployees)
  .post('/', validate({ body: employee.create }), c.createEmployee)
  .get('/:id', withId(), c.getEmployee)
  .put('/:id', withId({ body: employee.update }), c.updateEmployee)
  .patch('/:id/status', withId({ body: employee.status }), c.updateEmployee)
  .patch('/:id/password', withId({ body: employee.password }), c.resetPassword);

export const reportRoutes = Router()
  .use(authenticate, adminOnly)
  .get('/', c.listReports)
  .get('/:type', validate({ query: report.query }), c.runReport);

export const notificationRoutes = Router()
  .use(authenticate, adminOnly)
  .get('/', validate({ query: notification.query }), c.listNotifications)
  .patch('/read-all', validate({ body: notification.read }), c.markAll)
  .patch('/:id/read', validate({ body: notification.read }), c.markOne);

// Read only: there is deliberately no way to edit or delete audit entries.
export const auditRoutes = Router().use(authenticate, adminOnly).get('/', validate({ query: audit.query }), c.auditLogs);

export const settingsRoutes = Router()
  .use(authenticate)
  .get('/', c.getSettings)
  .put('/', adminOnly, validate({ body: settings.update }), c.updateSettings);
