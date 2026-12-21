import type {
  AppState,
  CalculatedTotals,
  ClosedInvoiceSnapshot,
  FeatureFlags,
  Order,
  OrderBatch,
  OrderItem,
  OrderItemModifier,
  OrderStatusKey,
  PricingSettings,
  UnavailableNotification,
} from '../types/admin';

/**
 * ملاحظة معمارية هامة:
 * هذا المحرك يعمل محليًا على LocalStorage لأغراض النموذج التجريبي فقط.
 * LocalStorage لا يوفر مزامنة حقيقية بين الأجهزة المختلفة ولا قفلًا ذريًا مضمونًا
 * لمنع إنشاء فاتورتين نشطتين لنفس الطاولة عند وصول طلبين في اللحظة نفسها من متصفحين مختلفين.
 * في بيئة الإنتاج الحقيقية يجب تنفيذ الدوال التالية (submitBatchToTable, processBatch, closeTableInvoice)
 * داخل معاملات خادم ذرية مع قيد فريد (Unique Partial Index) يضمن فاتورة نشطة واحدة لكل طاولة.
 */

export function generateUid(prefix = 'id'): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

export function formatTimeAr(date = new Date()): string {
  return date.toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' });
}

export function isBatchProcessed(batch: OrderBatch): boolean {
  return Boolean(batch.processedAt) || batch.status !== 'new';
}

export function isInvoiceActive(invoice: Order): boolean {
  return invoice.status !== 'closed' && invoice.status !== 'cancelled';
}

export function getActiveInvoiceForTable(state: AppState, tableId: string): Order | null {
  return state.orders.find((o) => o.tableId === tableId && isInvoiceActive(o)) || null;
}

export function getActiveInvoices(state: AppState): Order[] {
  return state.orders.filter(isInvoiceActive);
}

export function getUnprocessedBatches(invoice: Order): OrderBatch[] {
  return invoice.batches.filter((b) => !isBatchProcessed(b));
}

export function getProcessedBatches(invoice: Order): OrderBatch[] {
  return invoice.batches.filter(isBatchProcessed);
}

export function hasUnprocessedBatches(invoice: Order): boolean {
  return invoice.batches.some((b) => !isBatchProcessed(b));
}

export function flattenOrderItems(order: Order | null): OrderItem[] {
  if (!order) return [];
  return order.batches.reduce<OrderItem[]>((acc, b) => acc.concat(b.items), []);
}

export function calculateTotals(
  state: AppState,
  itemsArray: OrderItem[],
  couponCode: string | null = null,
): CalculatedTotals {
  const p: PricingSettings = state.settings.pricing;
  const f: FeatureFlags = state.settings.features;

  const grossSubtotal = itemsArray.reduce(
    (sum, it) => sum + Number(it.unitPrice) * Number(it.qty),
    0,
  );

  // تُشتق خصومات الأصناف غير المتوفرة مباشرة من حالة كل صنف (لا تُعدّل يدويًا لمنع تكرار الخصم)
  const unavailableItems = itemsArray.filter((it) => it.status === 'unavailable');
  const unavailableDiscount = unavailableItems.reduce(
    (sum, it) => sum + Number(it.unitPrice) * Number(it.qty),
    0,
  );
  const unavailableItemCount = unavailableItems.length;

  const billableItems = itemsArray.filter((it) => it.status !== 'unavailable');
  const subtotal = billableItems.reduce(
    (sum, it) => sum + Number(it.unitPrice) * Number(it.qty),
    0,
  );

  let discountAmount = 0;
  let couponDiscount = 0;
  if (f.discountEnabled && p.discountValue > 0) {
    discountAmount +=
      p.discountType === 'percent' ? (subtotal * p.discountValue) / 100 : p.discountValue;
  }
  if (f.couponsEnabled && couponCode) {
    const c = state.settings.coupons.find(
      (x) => x.code.toUpperCase() === couponCode.toUpperCase() && x.active,
    );
    if (c) {
      couponDiscount = c.type === 'percent' ? (subtotal * c.value) / 100 : c.value;
      discountAmount += couponDiscount;
    }
  }
  discountAmount = Math.min(discountAmount, subtotal);
  const afterDiscount = Math.max(0, subtotal - discountAmount);

  const feeBase = p.discountScope === 'items' ? afterDiscount : subtotal;

  let serviceFee = 0;
  if (f.serviceFeeEnabled && subtotal > 0) {
    serviceFee =
      p.serviceFeeType === 'percent'
        ? (feeBase * p.serviceFeeValue) / 100
        : p.serviceFeeValue;
  }

  let taxAmount = 0;
  if (f.taxEnabled && subtotal > 0) {
    const taxableBase = afterDiscount + (p.discountScope === 'order' ? serviceFee : 0);
    if (p.taxInclusive) {
      taxAmount = taxableBase - taxableBase / (1 + p.taxPercent / 100);
    } else {
      taxAmount = taxableBase * (p.taxPercent / 100);
    }
  }

  const grandTotal = afterDiscount + serviceFee + (p.taxInclusive ? 0 : taxAmount);

  return {
    grossSubtotal: Math.round(grossSubtotal),
    unavailableDiscount: Math.round(unavailableDiscount),
    unavailableItemCount,
    subtotal: Math.round(subtotal),
    discountAmount: Math.round(discountAmount),
    couponDiscount: Math.round(couponDiscount),
    serviceFee: Math.round(serviceFee),
    taxAmount: Math.round(taxAmount),
    taxInclusive: p.taxInclusive,
    grandTotal: Math.round(grandTotal),
  };
}

export function getNextCycleNumberForTable(state: AppState, tableId: string): number {
  const orderCycles = state.orders
    .filter((o) => o.tableId === tableId)
    .map((o) => o.cycleNumber || 1);
  const archivedCycles = state.closedInvoices
    .filter((inv) => inv.tableId === tableId)
    .map((inv) => inv.cycleNumber || 1);
  const maxCycle = Math.max(0, ...orderCycles, ...archivedCycles);
  return maxCycle + 1;
}

function generateNextInvoiceId(state: AppState, tableNumber: string): string {
  const existingCount = state.orders.length + state.closedInvoices.length;
  const baseNum = 1001 + existingCount;
  let candidate = `INV-${baseNum}-T${tableNumber}`;
  const usedIds = new Set([
    ...state.orders.map((o) => o.id),
    ...state.closedInvoices.map((c) => c.id),
  ]);
  let suffix = 1;
  while (usedIds.has(candidate)) {
    candidate = `INV-${baseNum + suffix}-T${tableNumber}`;
    suffix += 1;
  }
  return candidate;
}

export interface SubmitBatchItemInput {
  itemId: string;
  name: string;
  img: string;
  sizeName?: string | null;
  unitPrice: number;
  qty: number;
  modifiers?: OrderItemModifier[];
  note?: string;
}

export interface SubmitBatchPayload {
  tableId: string;
  idempotencyKey: string;
  sourceLabel?: string;
  replacesNotificationId?: string | null;
  items: SubmitBatchItemInput[];
  couponCode?: string | null;
}

export interface SubmitBatchResult {
  state: AppState;
  duplicate: boolean;
  createdNewInvoice: boolean;
  invoice: Order | null;
  batch: OrderBatch | null;
  error?: string;
}

export function findBatchByIdempotencyKey(
  state: AppState,
  idempotencyKey: string,
): { invoice: Order | ClosedInvoiceSnapshot; batch: OrderBatch } | null {
  for (const order of state.orders) {
    const found = order.batches.find((b) => b.idempotencyKey === idempotencyKey);
    if (found) return { invoice: order, batch: found };
  }
  for (const archived of state.closedInvoices) {
    const found = archived.batches.find((b) => b.idempotencyKey === idempotencyKey);
    if (found) return { invoice: archived, batch: found };
  }
  return null;
}

export function submitBatchToTable(
  state: AppState,
  payload: SubmitBatchPayload,
): SubmitBatchResult {
  const key = payload.idempotencyKey.trim();
  if (!key) {
    return {
      state,
      duplicate: false,
      createdNewInvoice: false,
      invoice: null,
      batch: null,
      error: 'مفتاح منع التكرار (idempotency key) مطلوب',
    };
  }

  if (!payload.items || payload.items.length === 0) {
    return {
      state,
      duplicate: false,
      createdNewInvoice: false,
      invoice: null,
      batch: null,
      error: 'يجب أن تحتوي الدفعة على صنف واحد على الأقل',
    };
  }

  // منع تكرار إرسال نفس الدفعة باستخدام idempotencyKey
  const keyAlreadySeen = state.processedIdempotencyKeys.includes(key);
  const existing = findBatchByIdempotencyKey(state, key);
  if (keyAlreadySeen || existing) {
    const existingInvoice =
      existing && 'closedAt' in existing.invoice && existing.invoice.status !== 'closed'
        ? (existing.invoice as Order)
        : getActiveInvoiceForTable(state, payload.tableId);
    return {
      state,
      duplicate: true,
      createdNewInvoice: false,
      invoice: existingInvoice,
      batch: existing?.batch || null,
    };
  }

  const table = state.tables.find((t) => t.id === payload.tableId);
  if (!table) {
    return {
      state,
      duplicate: false,
      createdNewInvoice: false,
      invoice: null,
      batch: null,
      error: 'الطاولة المحددة غير موجودة',
    };
  }

  const now = new Date();
  const sentAtIso = now.toISOString();
  const sentAt = formatTimeAr(now);

  const activeInvoice = getActiveInvoiceForTable(state, table.id);
  const createdNewInvoice = !activeInvoice;

  const invoiceId = activeInvoice
    ? activeInvoice.id
    : generateNextInvoiceId(state, table.number);
  const batchNumber = activeInvoice ? activeInvoice.batches.length + 1 : 1;
  const batchId = generateUid(`B${batchNumber}`);

  const newItems: OrderItem[] = payload.items.map((item) => ({
    cartItemId: generateUid('ci'),
    itemId: item.itemId,
    batchId,
    invoiceId,
    name: item.name,
    img: item.img,
    sizeName: item.sizeName ?? null,
    unitPrice: Number(item.unitPrice),
    qty: Number(item.qty),
    modifiers: item.modifiers ? item.modifiers.map((m) => ({ ...m })) : [],
    note: item.note ?? '',
    status: 'new',
    processedAt: null,
    unavailableReason: null,
  }));

  const newBatch: OrderBatch = {
    id: batchId,
    batchNumber,
    invoiceId,
    tableId: table.id,
    tableNumber: table.number,
    sentAt,
    sentAtIso,
    status: 'new',
    idempotencyKey: key,
    processedAt: null,
    processedAtDisplay: null,
    sourceLabel: payload.sourceLabel || 'زائر',
    replacesNotificationId: payload.replacesNotificationId ?? null,
    items: newItems,
  };

  let updatedInvoice: Order;
  let nextOrders: Order[];

  if (activeInvoice) {
    // إضافة الدفعة الجديدة فقط دون المساس بحالات الدفعات القديمة أو أصنافها
    updatedInvoice = {
      ...activeInvoice,
      batches: [...activeInvoice.batches, newBatch],
    };
    nextOrders = state.orders.map((o) => (o.id === activeInvoice.id ? updatedInvoice : o));
  } else {
    updatedInvoice = {
      id: invoiceId,
      tableId: table.id,
      tableNumber: table.number,
      tableName: table.name,
      cycleNumber: getNextCycleNumberForTable(state, table.id),
      createdAt: sentAt,
      createdAtIso: sentAtIso,
      closedAt: null,
      closedAtDisplay: null,
      status: 'new',
      couponCode: payload.couponCode ?? null,
      batches: [newBatch],
    };
    nextOrders = [updatedInvoice, ...state.orders];
  }

  // ربط الإشعار بالدفعة البديلة دون حذف الإشعار أو الدفعة الأصلية
  const nextNotifications = payload.replacesNotificationId
    ? state.notifications.map((n) =>
        n.id === payload.replacesNotificationId
          ? { ...n, replacementBatchId: batchId }
          : n,
      )
    : state.notifications;

  const nextTables = state.tables.map((t) =>
    t.id === table.id ? { ...t, status: 'occupied' as const } : t,
  );

  return {
    state: {
      ...state,
      orders: nextOrders,
      tables: nextTables,
      notifications: nextNotifications,
      processedIdempotencyKeys: [...state.processedIdempotencyKeys, key],
    },
    duplicate: false,
    createdNewInvoice,
    invoice: updatedInvoice,
    batch: newBatch,
  };
}

export interface ProcessBatchResult {
  state: AppState;
  alreadyProcessed: boolean;
  error?: string;
  invoice: Order | null;
  batch: OrderBatch | null;
  newNotifications: UnavailableNotification[];
}

export function processBatch(
  state: AppState,
  invoiceId: string,
  batchId: string,
  unavailableCartItemIds: string[],
): ProcessBatchResult {
  const invoice = state.orders.find((o) => o.id === invoiceId);
  if (!invoice || !isInvoiceActive(invoice)) {
    return {
      state,
      alreadyProcessed: false,
      error: 'الفاتورة غير موجودة أو مغلقة بالفعل',
      invoice: null,
      batch: null,
      newNotifications: [],
    };
  }

  const batch = invoice.batches.find((b) => b.id === batchId);
  if (!batch) {
    return {
      state,
      alreadyProcessed: false,
      error: 'الدفعة غير موجودة داخل الفاتورة',
      invoice,
      batch: null,
      newNotifications: [],
    };
  }

  // ضمان المعالجة مرة واحدة فقط ومنع تكرار الخصم أو الإشعارات
  if (isBatchProcessed(batch)) {
    return {
      state,
      alreadyProcessed: true,
      invoice,
      batch,
      newNotifications: [],
    };
  }

  const unavailableSet = new Set(unavailableCartItemIds);
  const now = new Date();
  const processedAtIso = now.toISOString();
  const processedAtDisplay = formatTimeAr(now);

  const updatedItems: OrderItem[] = batch.items.map((it) => {
    const isUnavailable = unavailableSet.has(it.cartItemId);
    return {
      ...it,
      status: isUnavailable ? 'unavailable' : 'preparing',
      processedAt: processedAtIso,
      unavailableReason: isUnavailable ? 'غير متوفر وقت المعالجة' : null,
    };
  });

  const allUnavailable =
    updatedItems.length > 0 && updatedItems.every((it) => it.status === 'unavailable');

  const updatedBatch: OrderBatch = {
    ...batch,
    status: allUnavailable ? 'cancelled' : 'preparing',
    processedAt: processedAtIso,
    processedAtDisplay,
    items: updatedItems,
  };

  // تحديث هذه الدفعة فقط دون التأثير على أي دفعة أخرى
  const nextBatches = invoice.batches.map((b) => (b.id === batchId ? updatedBatch : b));

  const nextInvoiceStatus: OrderStatusKey =
    invoice.status === 'new' ? 'preparing' : invoice.status;

  const updatedInvoice: Order = {
    ...invoice,
    status: nextInvoiceStatus,
    batches: nextBatches,
  };

  // إنشاء إشعار محلي واحد لكل صنف غير متوفر مع التحقق من عدم التكرار
  const existingNotifKeys = new Set(
    state.notifications.map((n) => `${n.batchId}::${n.cartItemId}`),
  );
  const newNotifications: UnavailableNotification[] = [];

  for (const item of updatedItems) {
    if (item.status !== 'unavailable') continue;
    const notifKey = `${batch.id}::${item.cartItemId}`;
    if (existingNotifKeys.has(notifKey)) continue;
    newNotifications.push({
      id: generateUid('ntf'),
      invoiceId: invoice.id,
      tableId: invoice.tableId,
      tableNumber: invoice.tableNumber,
      batchId: batch.id,
      batchNumber: batch.batchNumber,
      itemId: item.itemId,
      cartItemId: item.cartItemId,
      itemName: item.name,
      qty: item.qty,
      unitPrice: item.unitPrice,
      refundAmount: Math.round(item.unitPrice * item.qty),
      createdAt: processedAtDisplay,
      createdAtIso: processedAtIso,
      status: 'pending_menu_sync',
      replacementBatchId: null,
    });
  }

  return {
    state: {
      ...state,
      orders: state.orders.map((o) => (o.id === invoice.id ? updatedInvoice : o)),
      notifications: [...newNotifications, ...state.notifications],
    },
    alreadyProcessed: false,
    invoice: updatedInvoice,
    batch: updatedBatch,
    newNotifications,
  };
}

export interface CloseInvoiceResult {
  state: AppState;
  blocked: boolean;
  reason?: 'not_found' | 'already_closed' | 'unprocessed_batches';
  unprocessedCount?: number;
  snapshot: ClosedInvoiceSnapshot | null;
}

export function closeTableInvoice(state: AppState, invoiceId: string): CloseInvoiceResult {
  const invoice = state.orders.find((o) => o.id === invoiceId);
  if (!invoice) {
    return { state, blocked: true, reason: 'not_found', snapshot: null };
  }
  if (invoice.status === 'closed') {
    return { state, blocked: true, reason: 'already_closed', snapshot: null };
  }

  const unprocessedCount = getUnprocessedBatches(invoice).length;
  if (unprocessedCount > 0) {
    return {
      state,
      blocked: true,
      reason: 'unprocessed_batches',
      unprocessedCount,
      snapshot: null,
    };
  }

  const now = new Date();
  const closedAt = now.toISOString();
  const closedAtDisplay = formatTimeAr(now);
  const allItems = flattenOrderItems(invoice);
  const totals = calculateTotals(state, allItems, invoice.couponCode);
  const relatedNotifications = state.notifications.filter(
    (n) => n.invoiceId === invoice.id,
  );

  // نسخة نهائية ثابتة (deep clone) تُحفظ في الأرشيف
  const snapshot: ClosedInvoiceSnapshot = JSON.parse(
    JSON.stringify({
      id: invoice.id,
      tableId: invoice.tableId,
      tableNumber: invoice.tableNumber,
      tableName: invoice.tableName,
      cycleNumber: invoice.cycleNumber || 1,
      createdAt: invoice.createdAt,
      createdAtIso: invoice.createdAtIso,
      closedAt,
      closedAtDisplay,
      status: 'closed' as const,
      couponCode: invoice.couponCode,
      batchCount: invoice.batches.length,
      itemCount: allItems.length,
      unavailableCount: allItems.filter((it) => it.status === 'unavailable').length,
      totals,
      batches: invoice.batches,
      notifications: relatedNotifications,
    }),
  );

  const closedInvoiceRecord: Order = {
    ...invoice,
    status: 'closed',
    closedAt,
    closedAtDisplay,
  };

  return {
    state: {
      ...state,
      orders: state.orders.map((o) => (o.id === invoice.id ? closedInvoiceRecord : o)),
      closedInvoices: [snapshot, ...state.closedInvoices],
      tables: state.tables.map((t) =>
        t.id === invoice.tableId ? { ...t, status: 'available' as const } : t,
      ),
    },
    blocked: false,
    snapshot,
  };
}
