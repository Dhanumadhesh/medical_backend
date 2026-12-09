import { Router } from 'express';
import * as c from '../controllers/tradeController.js';
import { adminOnly, authenticate } from '../middleware/auth.js';
import { requireIdempotencyKey, validate, withId } from '../middleware/validate.js';
import { adjustment, purchase, sale, supplier } from '../validators/index.js';
import { listQuery } from '../validators/common.js';

export const supplierRoutes = Router()
  .use(authenticate, adminOnly)
  .get('/', validate({ query: supplier.query }), c.listSuppliers)
  .post('/', validate({ body: supplier.create }), c.createSupplier)
  .get('/:id', withId(), c.getSupplier)
  .get('/:id/purchases', withId({ query: listQuery() }), c.supplierPurchases)
  .put('/:id', withId({ body: supplier.update }), c.updateSupplier)
  .patch('/:id/status', withId({ body: supplier.status }), c.updateSupplier);

export const purchaseRoutes = Router()
  .use(authenticate, adminOnly)
  .get('/', validate({ query: purchase.query }), c.listPurchases)
  .post('/', validate({ body: purchase.save }), c.createPurchase)
  .get('/:id', withId(), c.getPurchase)
  .put('/:id', withId({ body: purchase.save }), c.updatePurchase)
  .post('/:id/receive', withId(), c.receivePurchase)
  .post('/:id/cancel', withId({ body: purchase.cancel }), c.cancelPurchase);

// Both roles; ownership and permission rules live in the sales service.
export const saleRoutes = Router()
  .use(authenticate)
  .get('/', validate({ query: sale.query }), c.listSales)
  .post('/', requireIdempotencyKey, validate({ body: sale.create }), c.createSale)
  .get('/:id', withId(), c.getSale)
  .post('/:id/cancel', withId({ body: sale.cancel }), c.cancelSale)
  .post('/:id/returns', requireIdempotencyKey, withId({ body: sale.return }), c.returnSale);

export const adjustmentRoutes = Router()
  .use(authenticate)
  .get('/', adminOnly, validate({ query: adjustment.query }), c.listAdjustments)
  .post('/', validate({ body: adjustment.create }), c.createAdjustment);
