import * as suppliers from '../services/supplierService.js';
import * as purchases from '../services/purchaseService.js';
import * as sales from '../services/saleService.js';
import * as adjustments from '../services/adjustmentService.js';
import { send } from '../utils/response.js';

export const listSuppliers = async (req, res) => send(res, await suppliers.listSuppliers(req.valid.query));
export const getSupplier = async (req, res) => send(res, await suppliers.getSupplier(req.valid.params.id));
export const supplierPurchases = async (req, res) => send(res, await suppliers.purchaseHistory(req.valid.params.id, req.valid.query));
export const createSupplier = async (req, res) => send(res, await suppliers.createSupplier(req.user, req.valid.body), 'Supplier created', 201);
export const updateSupplier = async (req, res) => send(res, await suppliers.updateSupplier(req.user, req.valid.params.id, req.valid.body), 'Supplier updated');

export const listPurchases = async (req, res) => send(res, await purchases.listPurchases(req.valid.query));
export const getPurchase = async (req, res) => send(res, await purchases.getPurchase(req.valid.params.id));
export const createPurchase = async (req, res) => send(res, await purchases.createPurchase(req.user, req.valid.body), 'Draft purchase created', 201);
export const updatePurchase = async (req, res) => send(res, await purchases.updatePurchase(req.user, req.valid.params.id, req.valid.body), 'Purchase updated');
export const receivePurchase = async (req, res) => send(res, await purchases.receivePurchase(req.user, req.valid.params.id), 'Purchase received and stock added');
export const cancelPurchase = async (req, res) => send(res, await purchases.cancelPurchase(req.user, req.valid.params.id, req.valid.body.reason), 'Purchase cancelled');

export const listSales = async (req, res) => send(res, await sales.listSales(req.user, req.valid.query));
export const getSale = async (req, res) => send(res, await sales.getSale(req.user, req.valid.params.id));
export const createSale = async (req, res) => {
  const { sale, replayed } = await sales.createSale(req.user, req.idempotencyKey, req.valid.body);
  send(res, sale, replayed ? 'Sale was already processed' : 'Sale completed', replayed ? 200 : 201);
};
export const cancelSale = async (req, res) => send(res, await sales.cancelSale(req.user, req.valid.params.id, req.valid.body.reason), 'Sale cancelled and stock restored');
export const returnSale = async (req, res) => {
  const { sale, replayed } = await sales.returnSale(req.user, req.valid.params.id, req.idempotencyKey, req.valid.body);
  send(res, sale, replayed ? 'Return was already processed' : 'Return recorded');
};

export const listAdjustments = async (req, res) => send(res, await adjustments.listAdjustments(req.valid.query));
export const createAdjustment = async (req, res) => send(res, await adjustments.createAdjustment(req.user, req.valid.body), 'Stock adjusted', 201);
