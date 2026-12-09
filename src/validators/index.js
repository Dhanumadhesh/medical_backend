import { z } from 'zod';
import { ADJUSTMENT_TYPES, PAYMENT_METHODS, PERMISSIONS, PURCHASE_STATUS, ROLES, SALE_STATUS, STATUS } from '../constants/index.js';
import { atLeastOne, date, email, gstin, id, listQuery, money, password, phone, quantity, queryBoolean, text } from './common.js';

const status = z.enum(Object.values(STATUS));
const range = { from: date.optional(), to: date.optional() };

export const auth = {
  login: z.strictObject({ email, password: z.string().min(1).max(200) }),
    register: z.strictObject({ name: text(80), email, password, role: z.enum(['ADMIN', 'STAFF']).default('STAFF') }),
  google: z.strictObject({ credential: z.string().min(1).max(8192) }),
  changePassword: z.strictObject({ currentPassword: z.string().min(1).max(200), newPassword: password }),
  profile: atLeastOne(z.strictObject({ name: text(80), phone, address: text(200) }).partial()),
};

const medicineFields = {
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9-]{2,30}$/, 'Use 2-30 letters, digits or hyphens'),
  name: text(), brand: text(), genericName: text(), strength: text(40), category: text(40), form: text(40),
  unit: text(30), manufacturer: text(), mrp: money, reorderLevel: z.number().int().min(0).max(1_000_000),
  prescriptionRequired: z.boolean(),
};
export const medicine = {
  create: z.strictObject({ ...medicineFields, unit: medicineFields.unit.default('Unit'), reorderLevel: medicineFields.reorderLevel.optional(), prescriptionRequired: z.boolean().default(false) }),
  update: atLeastOne(z.strictObject(medicineFields).partial()),
  status: z.strictObject({ status }),
  query: listQuery(['name', 'code', 'category', 'availableStock', 'mrp', 'nextExpiry'], { category: text(40).optional(), status: status.optional(), lowStock: queryBoolean.optional(), inStock: queryBoolean.optional() }),
};

const batchFields = { medicineId: id, supplierId: id, batchNo: text(40), mfgDate: date, expiryDate: date, purchasePrice: money, sellingPrice: money, rack: text(20) };
export const batch = {
  create: z.strictObject({ ...batchFields, quantity: z.number().int().min(0).max(1_000_000), rack: batchFields.rack.default('UNASSIGNED') }),
  update: atLeastOne(z.strictObject({ supplierId: id, sellingPrice: money, rack: text(20) }).partial()),
  status: z.strictObject({ status }),
  query: listQuery(['expiryDate', 'batchNo', 'quantity'], { medicineId: id.optional(), supplierId: id.optional(), status: status.optional() }),
};

export const expiry = {
  query: listQuery([], { window: z.enum(['expired', '30', '60', '90']).optional(), medicineId: id.optional() }),
  risk: z.strictObject({ horizonDays: z.coerce.number().int().min(1).max(365).default(90) }),
};

const supplierFields = { name: text(), contact: text(80), phone, email, city: text(60), gstin };
export const supplier = {
  create: z.strictObject(supplierFields),
  update: atLeastOne(z.strictObject(supplierFields).partial()),
  status: z.strictObject({ status }),
  query: listQuery(['name', 'city', 'status'], { status: status.optional(), city: text(60).optional() }),
};

const purchaseBody = z.strictObject({
  supplierId: id,
  invoiceNo: text(40),
  purchaseDate: date,
  items: z.array(z.strictObject({ medicineId: id, batchNo: text(40), mfgDate: date, expiryDate: date, quantity, purchasePrice: money, sellingPrice: money, rack: text(20).default('UNASSIGNED') })).min(1).max(100),
});
export const purchase = {
  save: purchaseBody,
  cancel: z.strictObject({ reason: text(300, 5) }),
  query: listQuery(['purchaseDate', 'total', 'invoiceNo', 'status'], { status: z.enum(Object.values(PURCHASE_STATUS)).optional(), supplierId: id.optional(), ...range }),
};

export const sale = {
  create: z.strictObject({
    items: z.array(z.strictObject({ medicineId: id, quantity })).min(1).max(50),
    customer: text(60, 0).optional(),
    paymentMethod: z.enum(PAYMENT_METHODS),
    discountPercent: z.number().min(0).max(100).multipleOf(0.01).optional(),
    prescriptionChecked: z.boolean().optional(),
  }),
  cancel: z.strictObject({ reason: text(300, 5) }),
  return: z.strictObject({ items: z.array(z.strictObject({ batchId: id, quantity })).min(1).max(100), reason: text(300, 5), restock: z.boolean().default(false) }),
  query: listQuery(['date', 'total', 'invoiceNo'], { status: z.enum(Object.values(SALE_STATUS)).optional(), staffId: id.optional(), ...range }),
};

export const adjustment = {
  create: z.strictObject({ batchId: id, type: z.enum(ADJUSTMENT_TYPES), quantity, direction: z.enum(['INCREASE', 'DECREASE']).optional(), reason: text(300, 5) })
    .refine((v) => (v.type === 'CORRECTION' ? Boolean(v.direction) : v.direction !== 'INCREASE'), { path: ['direction'], message: 'CORRECTION needs a direction; other types can only remove stock' }),
  query: listQuery(['date', 'type'], { type: z.enum(ADJUSTMENT_TYPES).optional(), batchId: id.optional(), medicineId: id.optional(), ...range }),
};

const permissions = z.array(z.enum(Object.values(PERMISSIONS))).transform((list) => [...new Set(list)]);
const employeeFields = { name: text(80), email, phone, designation: text(60), shift: z.enum(['Morning', 'Evening', 'Night', 'Full day']), address: text(200, 0), role: z.enum(Object.values(ROLES)), permissions };
export const employee = {
  create: z.strictObject({ ...employeeFields, password, address: employeeFields.address.default(''), role: employeeFields.role.default(ROLES.STAFF), permissions: permissions.default([]) }),
  update: atLeastOne(z.strictObject(employeeFields).partial()),
  status: z.strictObject({ status }),
  password: z.strictObject({ newPassword: password }),
  query: listQuery(['name', 'email', 'role', 'status'], { role: z.enum(Object.values(ROLES)).optional(), status: status.optional() }),
};

export const report = {
  query: listQuery([], { ...range, days: z.coerce.number().int().min(1).max(730).optional(), groupBy: z.enum(['day', 'month']).optional(), sortBy: z.enum(['name', 'amount', 'total', 'unitsSold', 'availableStock', 'expiryDate', 'costValue', 'date', 'period']).optional() }),
};

export const notification = {
  query: listQuery([], { type: z.enum(['LOW_STOCK', 'EXPIRING_SOON', 'EXPIRED_STOCK', 'PENDING_APPROVAL']).optional(), read: queryBoolean.optional() }),
  read: z.strictObject({ read: z.boolean().default(true) }),
};

export const audit = { query: listQuery([], { entity: text(40).optional(), userId: id.optional(), action: text(40).optional(), ...range }) };

export const settings = {
  update: atLeastOne(z.strictObject({
    pharmacyName: text(), licenseNo: text(40), gstin, phone, email, address: text(200),
    gstRate: z.number().min(0).max(28), expiringSoonDays: z.number().int().min(30).max(365),
    defaultReorderLevel: z.number().int().min(0).max(1_000_000), salesLookbackDays: z.number().int().min(7).max(365),
    maxStaffDiscountPercent: z.number().min(0).max(100),
    invoicePrefix: z.string().trim().regex(/^[A-Z0-9]{1,8}$/, 'Use 1-8 capital letters or digits'), invoiceFooter: text(300, 0),
    categories: z.array(text(40)).min(1).max(100), units: z.array(text(30)).min(1).max(100),
  }).partial()),
};
