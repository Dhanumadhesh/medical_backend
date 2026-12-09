// Demo records only. IDs and names mirror the React frontend's mock data.
import bcrypt from 'bcrypt';
import { env } from '../config/env.js';
import { store } from './store.js';
import { addDays } from '../utils/date.js';
import { multiply, sumMoney, toPaise } from '../utils/money.js';

// [name, genericName, strength, category, form, mrp, reorderLevel, prescriptionRequired]
const medicineRows = [
  ['Calmol 500', 'Paracetamol', '500 mg', 'Analgesic', 'Tablet', 2.1, 100, false],
  ['Ibunova 400', 'Ibuprofen', '400 mg', 'Analgesic', 'Tablet', 3.4, 80, false],
  ['Amoxira 500', 'Amoxicillin', '500 mg', 'Antibiotic', 'Capsule', 9.8, 60, true],
  ['Azivant 500', 'Azithromycin', '500 mg', 'Antibiotic', 'Tablet', 24, 40, true],
  ['Cefadine 200', 'Cefixime', '200 mg', 'Antibiotic', 'Tablet', 12.5, 50, true],
  ['Glucomet 500', 'Metformin', '500 mg', 'Antidiabetic', 'Tablet', 2.6, 150, true],
  ['Amlocor 5', 'Amlodipine', '5 mg', 'Cardiac', 'Tablet', 3.1, 90, true],
  ['Omezol 20', 'Omeprazole', '20 mg', 'Gastro', 'Capsule', 4.7, 60, false],
  ['Cetriz 10', 'Cetirizine', '10 mg', 'Antiallergic', 'Tablet', 2, 80, false],
  ['Salbair Inhaler', 'Salbutamol', '100 mcg', 'Respiratory', 'Inhaler', 165, 15, true],
];

// Per medicine: [days until expiry, quantity]. Chosen so every stock scenario exists.
const stockPlan = [
  [[200, 150], [500, 120]],
  [[-20, 18], [45, 40], [400, 150]], // med-2: expired + FEFO across two valid batches
  [[22, 14], [210, 18]], // med-3: low stock, expiring soon
  [[75, 90], [300, 60]],
  [[-5, 12]], // med-5: only expired stock
  [[55, 190], [300, 260]],
  [[150, 100], [420, 100]],
  [[0, 10], [180, 90]], // med-8: one batch expires today
  [[30, 25], [31, 25], [60, 25], [61, 25], [90, 25], [91, 25]], // med-9: bucket boundaries
  [], // med-10: out of stock
];

export async function seedStore() {
  for (const list of Object.values(store)) list.length = 0;
  const createdAt = new Date().toISOString();
  const row = (data) => ({ createdAt, updatedAt: createdAt, ...data });

  const adminHash = await bcrypt.hash(env.seedAdminPassword, env.bcryptRounds);
  const staffHash = await bcrypt.hash(env.seedStaffPassword, env.bcryptRounds);
  const user = (id, name, email, role, status, passwordHash) =>
    row({ id, name, email, role, status, passwordHash, permissions: [], tokenVersion: 0, phone: '9876543210', address: 'Pune, Maharashtra', designation: role === 'ADMIN' ? 'Owner & Pharmacist' : 'Pharmacist', shift: 'Full day' });
  store.users.push(
    user('emp-1', 'Dhanu Admin', env.seedAdminEmail, 'ADMIN', 'ACTIVE', adminHash),
    user('emp-2', 'Dhanu User', env.seedStaffEmail, 'STAFF', 'ACTIVE', staffHash),
    user('emp-3', 'Fatima Shaikh', 'fatima@greenleaf.example', 'STAFF', 'ACTIVE', staffHash),
    user('emp-4', 'Sanjay Gupta', 'sanjay@greenleaf.example', 'STAFF', 'INACTIVE', staffHash),
  );

  store.settings.push(row({
    id: 'settings', pharmacyName: 'GreenLeaf Pharmacy', licenseNo: 'MH-PZ1-204518', gstin: '27AAGCG1234K1Z5',
    phone: '9876501234', email: 'hello@greenleaf.example', address: '14 Karve Road, Pune 411004',
    gstRate: 12, expiringSoonDays: 90, defaultReorderLevel: 50, salesLookbackDays: 30, maxStaffDiscountPercent: 10,
    invoicePrefix: 'INV', invoiceFooter: 'Thank you. Medicines once sold are returnable only as per store policy.',
    categories: ['Analgesic', 'Antiallergic', 'Antibiotic', 'Antidiabetic', 'Cardiac', 'Gastro', 'Respiratory', 'Supplement'],
    units: ['Unit', 'Tablet', 'Capsule', 'Bottle', 'Sachet', 'Tube', 'Inhaler'],
  }));

  store.suppliers.push(
    ...[['Deccan Medical Distributors', 'Ramesh Iyer', 'Hyderabad', 'ACTIVE'], ['Konkan Pharma Wholesale', 'Sneha Patil', 'Mumbai', 'ACTIVE'], ['Aravalli Surgicals', 'Vikram Rathore', 'Jaipur', 'INACTIVE']]
      .map(([name, contact, city, status], i) => row({ id: `sup-${i + 1}`, name, contact, city, status, phone: `984501230${i}`, email: `orders@supplier${i + 1}.example`, gstin: `27ABCDE123${i}F1Z${i}` })),
  );

  let batchCount = 0;
  medicineRows.forEach(([name, genericName, strength, category, form, mrp, reorderLevel, prescriptionRequired], i) => {
    const medicineId = `med-${i + 1}`;
    store.medicines.push(row({ id: medicineId, code: `MED-${1001 + i}`, name, brand: name.split(' ')[0], genericName, strength, category, form, unit: 'Unit', manufacturer: 'Demo Labs', mrp, reorderLevel, prescriptionRequired, status: 'ACTIVE' }));
    for (const [days, quantity] of stockPlan[i]) {
      batchCount += 1;
      store.batches.push(row({ id: `bat-${batchCount}`, batchNo: `${genericName.slice(0, 3).toUpperCase()}${2400 + batchCount}`, medicineId, supplierId: `sup-${(i % 2) + 1}`, mfgDate: addDays(days - 720), expiryDate: addDays(days), quantity, purchasePrice: Math.round(mrp * 68) / 100, sellingPrice: mrp, rack: `A-${(i % 6) + 1}`, status: 'ACTIVE' }));
    }
  });

  // Historic sales feed reports and demand estimates. They do not change present stock.
  let invoice = 0;
  for (let daysAgo = 29; daysAgo >= 0; daysAgo -= 1) {
    for (const index of [daysAgo % 4, 5 + (daysAgo % 2)]) {
      const medicine = store.medicines[index];
      const batch = store.batches.filter((b) => b.medicineId === medicine.id).at(-1);
      const quantity = 10 + (daysAgo % 3) * 5;
      const subtotal = multiply(batch.sellingPrice, quantity);
      const seller = store.users[daysAgo % 2 === 0 ? 1 : 2];
      invoice += 1;
      const at = daysAgo === 0 ? new Date() : new Date(`${addDays(-daysAgo)}T06:30:00Z`);
      store.sales.push(row({
        id: `sale-${invoice}`, invoiceNo: `INV-${String(invoice).padStart(6, '0')}`, date: at.toISOString(), createdAt: at.toISOString(),
        staffId: seller.id, staffName: seller.name, customer: 'Walk-in customer', paymentMethod: 'CASH', status: 'COMPLETED',
        items: [{ medicineId: medicine.id, name: medicine.name, batchId: batch.id, batchNo: batch.batchNo, expiryDate: batch.expiryDate, quantity, unitPrice: batch.sellingPrice, unitCost: batch.purchasePrice, subtotal, discount: 0, total: subtotal, returnedQuantity: 0, refunded: 0 }],
        subtotal, discountPercent: 0, discount: 0, total: subtotal, refundedTotal: 0,
        taxIncluded: (toPaise(subtotal) - Math.round(toPaise(subtotal) / 1.12)) / 100, returns: [],
      }));
    }
  }
  store.counters.push(row({ id: 'ctr-invoice', name: 'invoice', value: invoice }));

  const purchase = (id, status, daysAgo, items) => row({
    id, supplierId: 'sup-1', invoiceNo: `SUP-${id.toUpperCase()}`, purchaseDate: addDays(-daysAgo), status, items,
    total: sumMoney(items, (x) => multiply(x.purchasePrice, x.quantity)), createdBy: 'emp-1',
    receivedAt: status === 'RECEIVED' ? new Date().toISOString() : null, receivedBy: status === 'RECEIVED' ? 'emp-1' : null,
  });
  const line = (medicineId, batchNo, quantity, purchasePrice, sellingPrice) => ({ medicineId, batchNo, mfgDate: addDays(-60), expiryDate: addDays(600), quantity, purchasePrice, sellingPrice, rack: 'B-2' });
  store.purchases.push(
    purchase('pur-1', 'RECEIVED', 0, [line('med-1', 'PAR2402', 120, 1.43, 2.1)]),
    purchase('pur-2', 'DRAFT', 0, [line('med-10', 'SAL9001', 30, 112, 165), line('med-3', 'AMO9002', 100, 6.5, 9.8)]),
  );
}
