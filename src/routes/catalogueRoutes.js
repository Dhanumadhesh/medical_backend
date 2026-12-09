// Reads are shared by both roles (cost fields are hidden from staff); writes are admin only.
import { Router } from 'express';
import * as c from '../controllers/catalogueController.js';
import { adminOnly, authenticate } from '../middleware/auth.js';
import { validate, withId } from '../middleware/validate.js';
import { batch, expiry, medicine } from '../validators/index.js';

export const medicineRoutes = Router()
  .use(authenticate)
  .get('/', validate({ query: medicine.query }), c.listMedicines)
  .post('/', adminOnly, validate({ body: medicine.create }), c.createMedicine)
  .get('/:id', withId(), c.getMedicine)
  .get('/:id/batches', withId({ query: batch.query }), c.medicineBatches)
  .put('/:id', adminOnly, withId({ body: medicine.update }), c.updateMedicine)
  .patch('/:id/status', adminOnly, withId({ body: medicine.status }), c.setMedicineStatus);

export const batchRoutes = Router()
  .use(authenticate)
  .get('/', validate({ query: batch.query }), c.listBatches)
  .post('/', adminOnly, validate({ body: batch.create }), c.createBatch)
  .get('/:id', withId(), c.getBatch)
  .put('/:id', adminOnly, withId({ body: batch.update }), c.updateBatch)
  .patch('/:id/status', adminOnly, withId({ body: batch.status }), c.updateBatch);

export const stockRoutes = Router()
  .use(authenticate)
  .get('/', validate({ query: medicine.query }), c.listMedicines)
  .get('/low', validate({ query: medicine.query }), c.lowStock);

export const expiryRoutes = Router()
  .use(authenticate)
  .get('/summary', c.expirySummary)
  .get('/batches', validate({ query: expiry.query }), c.expiringBatches)
  .get('/risk', adminOnly, validate({ query: expiry.risk }), c.riskAnalysis);
