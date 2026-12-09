import { Router } from 'express';
import { env } from '../config/env.js';
import { authRoutes, profileRoutes } from './authRoutes.js';
import { batchRoutes, expiryRoutes, medicineRoutes, stockRoutes } from './catalogueRoutes.js';
import { adjustmentRoutes, purchaseRoutes, saleRoutes, supplierRoutes } from './tradeRoutes.js';
import { auditRoutes, dashboardRoutes, employeeRoutes, notificationRoutes, reportRoutes, settingsRoutes } from './adminRoutes.js';

export const apiRoutes = Router()
  .get('/health', (req, res) => res.json({ success: true, message: 'OK', data: { storage: env.storageMode } }))
  .use('/auth', authRoutes)
  .use('/profile', profileRoutes)
  .use('/medicines', medicineRoutes)
  .use('/batches', batchRoutes)
  .use('/stock', stockRoutes)
  .use('/expiry', expiryRoutes)
  .use('/suppliers', supplierRoutes)
  .use('/purchases', purchaseRoutes)
  .use('/sales', saleRoutes)
  .use('/adjustments', adjustmentRoutes)
  .use('/employees', employeeRoutes)
  .use('/reports', reportRoutes)
  .use('/notifications', notificationRoutes)
  .use('/audit-logs', auditRoutes)
  .use('/settings', settingsRoutes)
  .use(dashboardRoutes);
