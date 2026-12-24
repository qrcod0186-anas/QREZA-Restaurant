import type {
  AppState,
  OrderStatusKey,
  OrderStatusMeta,
} from '../types/admin';
import {
  formatTimeAr,
  generateUid,
} from '../utils/invoiceEngine';

export {
  calculateTotals,
  flattenOrderItems,
  getActiveInvoiceForTable as getOpenOrderForTable,
} from '../utils/invoiceEngine';

export const SCHEMA_VERSION = 2;

export const ORDER_STATUSES: OrderStatusMeta[] = [
  { key: 'new', label: 'طلب جديد', color: 'bg-blue-500/20 text-blue-300 border-blue-500/40' },
  { key: 'accepted', label: 'تم استلام الطلب', color: 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40' },
  { key: 'preparing', label: 'جاري التجهيز', color: 'bg-amber-500/20 text-amber-300 border-amber-500/40' },
  { key: 'ready', label: 'جاهز', color: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40' },
  { key: 'served', label: 'تم تقديمه', color: 'bg-teal-500/20 text-teal-300 border-teal-500/40' },
  { key: 'bill_requested', label: 'تم طلب الفاتورة', color: 'bg-gold/20 text-gold-light border-gold/50' },
  { key: 'closed', label: 'مغلقة', color: 'bg-neutral-500/20 text-neutral-300 border-neutral-500/40' },
  { key: 'cancelled', label: 'ملغي / غير متوفر', color: 'bg-red-500/20 text-red-300 border-red-500/40' },
];

export function uid(prefix = 'id'): string {
  return generateUid(prefix);
}

export function nowTimeStr(): string {
  return formatTimeAr();
}

export function getStatusMeta(key: OrderStatusKey | string): OrderStatusMeta {
  return ORDER_STATUSES.find((s) => s.key === key) || ORDER_STATUSES[0];
}

export function createDefaultState(): AppState {
  return {
    schemaVersion: SCHEMA_VERSION,
    settings: {
      restaurantName: '',
      restaurantDesc: '',
      bannerUrl: '',
      isOpen: true,
      workingHours: '',
      features: {
        serviceFeeEnabled: false,
        taxEnabled: false,
        discountEnabled: false,
        couponsEnabled: false,
        addonsEnabled: true,
        sizesEnabled: true,
        notesEnabled: true,
        callWaiterEnabled: true,
        requestBillEnabled: true,
        showOrderStatusToCustomer: true,
        showPrepTime: true,
        showFeeBreakdownToCustomer: true,
        minOrderEnabled: false,
        itemAvailabilityTimeEnabled: false,
      },
      afterBillPolicy: 'block',
      pricing: {
        serviceFeeType: 'percent',
        serviceFeeValue: 0,
        taxPercent: 0,
        taxInclusive: false,
        discountType: 'percent',
        discountValue: 0,
        discountScope: 'order',
        minOrderAmount: 0,
      },
      coupons: [],
    },
    modifierGroups: [],
    categories: [],
    items: [],
    tables: [],
    orders: [],
    closedInvoices: [],
    notifications: [],
    waiterCalls: [],
    processedIdempotencyKeys: [],
  };
}
