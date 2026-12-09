export const ROLES = Object.freeze({ ADMIN: 'ADMIN', STAFF: 'STAFF' });

// Extra capabilities an admin may grant to a staff member. All are off by default.
export const PERMISSIONS = Object.freeze({
  DISCOUNT: 'sales:discount',
  CANCEL_SALE: 'sales:cancel',
  RETURN_SALE: 'sales:return',
  ADJUST_STOCK: 'stock:adjust',
});

export const STATUS = Object.freeze({ ACTIVE: 'ACTIVE', INACTIVE: 'INACTIVE' });
export const PURCHASE_STATUS = Object.freeze({ DRAFT: 'DRAFT', RECEIVED: 'RECEIVED', CANCELLED: 'CANCELLED' });
export const SALE_STATUS = Object.freeze({
  COMPLETED: 'COMPLETED',
  PARTIALLY_RETURNED: 'PARTIALLY_RETURNED',
  RETURNED: 'RETURNED',
  CANCELLED: 'CANCELLED',
});
export const ADJUSTMENT_TYPES = ['DAMAGED', 'MISSING', 'EXPIRED_REMOVAL', 'CORRECTION', 'RETURN_TO_SUPPLIER'];
// The only types a staff member with stock:adjust may record.
export const STAFF_ADJUSTMENT_TYPES = ['DAMAGED', 'EXPIRED_REMOVAL'];
export const PAYMENT_METHODS = ['CASH', 'UPI', 'CARD'];
