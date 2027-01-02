export type AdminTabKey =
  | 'summary'
  | 'orders'
  | 'menu'
  | 'modifiers'
  | 'tables'
  | 'subscriptions'
  | 'profile'
  | 'settings';

export type OrderStatusKey =
  | 'new'
  | 'accepted'
  | 'preparing'
  | 'ready'
  | 'served'
  | 'bill_requested'
  | 'closed'
  | 'cancelled';

export type OrderItemStatus = 'new' | 'preparing' | 'unavailable';

export interface OrderStatusMeta {
  key: OrderStatusKey;
  label: string;
  color: string;
}

export interface FeatureFlags {
  serviceFeeEnabled: boolean;
  taxEnabled: boolean;
  discountEnabled: boolean;
  couponsEnabled: boolean;
  addonsEnabled: boolean;
  sizesEnabled: boolean;
  notesEnabled: boolean;
  callWaiterEnabled: boolean;
  requestBillEnabled: boolean;
  showOrderStatusToCustomer: boolean;
  showPrepTime: boolean;
  showFeeBreakdownToCustomer: boolean;
  minOrderEnabled: boolean;
  itemAvailabilityTimeEnabled: boolean;
}

export type AfterBillPolicy = 'block' | 'warn_allow' | 'reopen_required';
export type PricingValueType = 'percent' | 'fixed';
export type DiscountScope = 'order' | 'items';

export interface PricingSettings {
  serviceFeeType: PricingValueType;
  serviceFeeValue: number;
  taxPercent: number;
  taxInclusive: boolean;
  discountType: PricingValueType;
  discountValue: number;
  discountScope: DiscountScope;
  minOrderAmount: number;
}

export interface Coupon {
  code: string;
  type: PricingValueType;
  value: number;
  active: boolean;
  label: string;
}

export interface RestaurantSettings {
  restaurantName: string;
  restaurantDesc: string;
  bannerUrl: string;
  isOpen: boolean;
  workingHours: string;
  features: FeatureFlags;
  afterBillPolicy: AfterBillPolicy;
  pricing: PricingSettings;
  coupons: Coupon[];
}

export interface ModifierOption {
  id: string;
  name: string;
  price: number;
  sortOrder?: number;
  isActive?: boolean;
  archivedAt?: string | null;
}

export interface ModifierGroup {
  id: string;
  name: string;
  required: boolean;
  min: number;
  max: number;
  active: boolean;
  sortOrder?: number;
  archivedAt?: string | null;
  options: ModifierOption[];
}

export interface Category {
  id: string;
  titleAr: string;
  titleEn: string;
  icon: string;
  order: number;
  isActive?: boolean;
  archivedAt?: string | null;
}

export interface ItemSize {
  id: string;
  name: string;
  price: number;
  sortOrder?: number;
  isActive?: boolean;
  archivedAt?: string | null;
}

export interface MenuItem {
  id: string;
  categoryId: string;
  order: number;
  name: string;
  desc: string;
  price: number;
  prepTime: string;
  prepTimeMinutes?: number | null;
  available: boolean;
  outOfStock: boolean;
  availableHours: string;
  img: string;
  archivedAt?: string | null;
  sizes: ItemSize[];
  modifierGroupIds: string[];
}

export type TableStatus = 'available' | 'occupied' | 'reserved';
export type TableServiceStatus = 'open' | 'closed';

export interface TableInfo {
  id: string;
  number: string;
  name: string;
  seats: number;
  status: TableStatus;
  /** حالة فتح الطاولة لاستقبال العملاء من قاعدة البيانات (منفصلة عن isActive وحالة الجلسة) */
  serviceStatus?: TableServiceStatus | null;
  qrCardId?: string | null;
  sortOrder?: number;
  isActive?: boolean;
  archivedAt?: string | null;
}

export interface OrderItemModifier {
  name: string;
  price: number;
}

export interface OrderItem {
  cartItemId: string;
  itemId: string;
  batchId: string;
  invoiceId: string;
  name: string;
  img: string;
  sizeName: string | null;
  unitPrice: number;
  qty: number;
  modifiers: OrderItemModifier[];
  note: string;
  status: OrderItemStatus;
  processedAt: string | null;
  unavailableReason?: string | null;
}

export interface OrderBatch {
  id: string;
  batchNumber: number;
  invoiceId: string;
  tableId: string;
  tableNumber: string;
  sentAt: string;
  sentAtIso: string;
  status: OrderStatusKey;
  idempotencyKey: string;
  processedAt: string | null;
  processedAtDisplay: string | null;
  sourceLabel: string;
  replacesNotificationId: string | null;
  items: OrderItem[];
}

export interface Order {
  id: string;
  tableId: string;
  tableNumber: string;
  tableName: string;
  cycleNumber: number;
  createdAt: string;
  createdAtIso: string;
  closedAt: string | null;
  closedAtDisplay: string | null;
  status: OrderStatusKey;
  couponCode: string | null;
  batches: OrderBatch[];
}

export interface UnavailableNotification {
  id: string;
  invoiceId: string;
  tableId: string;
  tableNumber: string;
  batchId: string;
  batchNumber: number;
  itemId: string;
  cartItemId: string;
  itemName: string;
  qty: number;
  unitPrice: number;
  refundAmount: number;
  createdAt: string;
  createdAtIso: string;
  status: 'pending_menu_sync';
  replacementBatchId: string | null;
}

export interface CalculatedTotals {
  grossSubtotal: number;
  unavailableDiscount: number;
  unavailableItemCount: number;
  subtotal: number;
  discountAmount: number;
  couponDiscount: number;
  serviceFee: number;
  taxAmount: number;
  taxInclusive: boolean;
  grandTotal: number;
}

export interface ClosedInvoiceSnapshot {
  id: string;
  tableId: string;
  tableNumber: string;
  tableName: string;
  cycleNumber: number;
  createdAt: string;
  createdAtIso: string;
  closedAt: string;
  closedAtDisplay: string;
  status: 'closed';
  couponCode: string | null;
  batchCount: number;
  itemCount: number;
  unavailableCount: number;
  totals: CalculatedTotals;
  batches: OrderBatch[];
  notifications: UnavailableNotification[];
}

export interface WaiterCall {
  id: string;
  tableId: string;
  tableName: string;
  reason: string;
  note: string;
  createdAt: string;
  status: 'pending' | 'resolved';
}

export interface SettingsSlice {
  schemaVersion: number;
  settings: RestaurantSettings;
  modifierGroups: ModifierGroup[];
  categories: Category[];
  items: MenuItem[];
  tables: TableInfo[];
}

export interface InvoicesSlice {
  schemaVersion: number;
  orders: Order[];
  closedInvoices: ClosedInvoiceSnapshot[];
  notifications: UnavailableNotification[];
  waiterCalls: WaiterCall[];
  processedIdempotencyKeys: string[];
}

export interface AppState {
  schemaVersion: number;
  settings: RestaurantSettings;
  modifierGroups: ModifierGroup[];
  categories: Category[];
  items: MenuItem[];
  tables: TableInfo[];
  orders: Order[];
  closedInvoices: ClosedInvoiceSnapshot[];
  notifications: UnavailableNotification[];
  waiterCalls: WaiterCall[];
  processedIdempotencyKeys: string[];
}

export interface PersistResult {
  ok: boolean;
  error?: string;
}

export interface LoadResult {
  state: AppState;
  warnings: string[];
  migratedFromLegacy: boolean;
}
