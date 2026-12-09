import * as medicines from '../services/medicineService.js';
import * as batches from '../services/batchService.js';
import * as expiry from '../services/expiryService.js';
import { send } from '../utils/response.js';

export const listMedicines = async (req, res) => send(res, await medicines.listMedicines(req.user, req.valid.query));
export const getMedicine = async (req, res) => send(res, await medicines.getMedicine(req.user, req.valid.params.id));
export const createMedicine = async (req, res) => send(res, await medicines.createMedicine(req.user, req.valid.body), 'Medicine created', 201);
export const updateMedicine = async (req, res) => send(res, await medicines.updateMedicine(req.user, req.valid.params.id, req.valid.body), 'Medicine updated');
export const setMedicineStatus = async (req, res) => send(res, await medicines.setMedicineStatus(req.user, req.valid.params.id, req.valid.body.status), 'Medicine status updated');

export const listBatches = async (req, res) => send(res, await batches.listBatches(req.user, req.valid.query));
export const medicineBatches = async (req, res) => {
  await medicines.getMedicine(req.user, req.valid.params.id); // 404 for unknown or hidden medicine
  send(res, await batches.listBatches(req.user, { ...req.valid.query, medicineId: req.valid.params.id }));
};
export const getBatch = async (req, res) => send(res, await batches.getBatch(req.user, req.valid.params.id));
export const createBatch = async (req, res) => send(res, await batches.createBatch(req.user, req.valid.body), 'Batch created', 201);
export const updateBatch = async (req, res) => send(res, await batches.updateBatch(req.user, req.valid.params.id, req.valid.body), 'Batch updated');

export const lowStock = async (req, res) => send(res, await medicines.listMedicines(req.user, { ...req.valid.query, lowStock: true, status: 'ACTIVE' }));
export const expirySummary = async (req, res) => send(res, await expiry.expirySummary(req.user));
export const expiringBatches = async (req, res) => send(res, await expiry.expiringBatches(req.user, req.valid.query));
export const riskAnalysis = async (req, res) => send(res, await expiry.riskAnalysis(req.valid.query));
