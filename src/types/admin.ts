export type AdminTabKey =
  | 'summary'
  | 'orders'
  | 'menu'
  | 'modifiers'
  | 'tables'
  | 'settings'
  | 'testing';

export type OrderStatusKey =
  | 'new'
  | 'accepted'
  | 'preparing'
  | 'ready'
  | 'served'
  | 'bill_requested'
  | 'closed'
  | 'cancelled';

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
}

export interface ModifierGroup {
  id: string;
  name: string;
  required: boolean;
  min: number;
  max: number;
  active: boolean;
  options: ModifierOption[];
}

export interface Category {
  id: string;
  titleAr: string;
  titleEn: string;
  icon: string;
  order: number;
}

export interface ItemSize {
  id: string;
  name: string;
  price: number;
}

export interface MenuItem {
  id: string;
  categoryId: string;
  order: number;
  name: string;
  desc: string;
  price: number;
  prepTime: string;
  available: boolean;
  outOfStock: boolean;
  availableHours: string;
  img: string;
  sizes: ItemSize[];
  modifierGroupIds: string[];
}

export type TableStatus = 'available' | 'occupied' | 'reserved';

export interface TableInfo {
  id: string;
  number: string;
  name: string;
  seats: number;
  status: TableStatus;
}

export interface OrderItemModifier {
  name: string;
  price: number;
}

export interface OrderItem {
  cartItemId: string;
  itemId: string;
  name: string;
  img: string;
  sizeName: string | null;
  unitPrice: number;
  qty: number;
  modifiers: OrderItemModifier[];
  note: string;
}

export interface OrderBatch {
  id: string;
  batchNumber: number;
  sentAt: string;
  status: OrderStatusKey;
  items: OrderItem[];
}

export interface Order {
  id: string;
  tableId: string;
  createdAt: string;
  status: OrderStatusKey;
  couponCode: string | null;
  batches: OrderBatch[];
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

export interface AppState {
  settings: RestaurantSettings;
  modifierGroups: ModifierGroup[];
  categories: Category[];
  items: MenuItem[];
  tables: TableInfo[];
  orders: Order[];
  waiterCalls: WaiterCall[];
}

export interface CalculatedTotals {
  subtotal: number;
  discountAmount: number;
  couponDiscount: number;
  serviceFee: number;
  taxAmount: number;
  taxInclusive: boolean;
  grandTotal: number;
}
