import { isSupabaseConfigured, requireSupabase } from '../lib/supabaseClient';
import type { TableInfo } from '../types/admin';
import { isValidUuid } from '../utils/qrCardParser';
import { translateSupabaseError } from './supabaseErrors';
import type { DbServiceResult } from './supabaseErrors';
import {
  SET_TABLE_SERVICE_STATUS_RPC_NAME,
  setRestaurantTableServiceStatus,
} from './tablesService';

export { SET_TABLE_SERVICE_STATUS_RPC_NAME, setRestaurantTableServiceStatus };

/**
 * أسماء دوال RPC المنشورة لنظام جلسات الطاولات والفواتير والطلبات (Supabase DEV)
 */
export const RPC_JOIN_OR_CREATE_SESSION = 'join_or_create_table_session_v1';
export const RPC_RESTORE_SESSION_CUSTOMER = 'restore_session_customer_v1';
export const RPC_GET_SHARED_INVOICE = 'get_shared_invoice_v1';
export const RPC_REVIEW_ORDER_BATCH = 'review_order_batch_v1';
export const RPC_ADD_CASHIER_ITEM = 'add_cashier_invoice_item_v1';
export const RPC_CLOSE_TABLE_SESSION = 'close_table_invoice_session_v1';
export const RPC_REQUEST_TABLE_BILL = 'request_table_bill_v1';
export const RPC_HANDLE_BILL_REQUEST = 'handle_bill_request_v1';
export const RPC_CALL_WAITER = 'call_waiter_v1';
export const RPC_RESOLVE_WAITER_CALL = 'resolve_waiter_call_v1';
export const RPC_SET_TABLE_SERVICE_STATUS = SET_TABLE_SERVICE_STATUS_RPC_NAME;

export const ALL_SESSION_RPC_NAMES = [
  RPC_JOIN_OR_CREATE_SESSION,
  RPC_RESTORE_SESSION_CUSTOMER,
  RPC_GET_SHARED_INVOICE,
  RPC_REVIEW_ORDER_BATCH,
  RPC_ADD_CASHIER_ITEM,
  RPC_CLOSE_TABLE_SESSION,
  RPC_REQUEST_TABLE_BILL,
  RPC_HANDLE_BILL_REQUEST,
  RPC_CALL_WAITER,
  RPC_RESOLVE_WAITER_CALL,
  RPC_SET_TABLE_SERVICE_STATUS,
] as const;

export type SessionItemStatus = 'pending' | 'accepted' | 'unavailable';
export type BatchItemReviewDecision = 'accepted' | 'unavailable';
export type BillRequestStatus = 'pending' | 'acknowledged' | 'fulfilled' | 'cancelled';
export type BillRequestActionStatus = 'acknowledged' | 'fulfilled' | 'cancelled';
export type WaiterCallStatus = 'pending' | 'acknowledged' | 'resolved' | 'cancelled';

export interface BatchItemDecisionInput {
  item_id: string;
  decision: BatchItemReviewDecision;
  reason?: string | null;
}

export interface ModifierSnapshotItem {
  name: string;
  price?: number;
}

export interface LiveSessionItem {
  id: string;
  batchId: string;
  sessionId: string;
  itemName: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  sizeSnapshot: string | null;
  modifiersSnapshot: ModifierSnapshotItem[];
  customerNote: string;
  status: SessionItemStatus;
  unavailableReason: string | null;
  isManualItem: boolean;
  reviewedAt: string | null;
}

export interface LiveOrderBatch {
  id: string;
  sessionId: string;
  batchNumber: number;
  status: string;
  sourceLabel: string;
  createdAt: string;
  createdAtDisplay: string;
  reviewedAt: string | null;
  items: LiveSessionItem[];
}

export interface LiveBillRequest {
  id: string;
  sessionId: string;
  tableId: string;
  status: BillRequestStatus;
  note: string;
  createdAt: string;
  createdAtDisplay: string;
  handledAt: string | null;
}

export interface LiveWaiterCall {
  id: string;
  sessionId: string | null;
  tableId: string;
  tableName: string;
  tableNumber: string;
  reason: string;
  note: string;
  status: WaiterCallStatus;
  createdAt: string;
  createdAtDisplay: string;
  resolvedAt: string | null;
}

export interface SharedInvoiceTotals {
  approvedTotal: number;
  pendingTotal: number;
  /** الإجمالي الشامل = المعتمد + المعلق */
  grandTotal: number;
  unavailableTotal: number;
  currency: string;
}

export interface LiveTableSession {
  id: string;
  restaurantId: string;
  tableId: string;
  tableNumber: string;
  tableName: string;
  status: string;
  openedAt: string;
  openedAtDisplay: string;
  closedAt: string | null;
  closedAtDisplay: string | null;
  batches: LiveOrderBatch[];
  billRequests: LiveBillRequest[];
  waiterCalls: LiveWaiterCall[];
  sharedInvoice: SharedInvoiceTotals;
  pendingItemsCount: number;
  acceptedItemsCount: number;
  unavailableItemsCount: number;
  newBatchesCount: number;
}

export interface RestaurantSessionsSnapshot {
  openSessions: LiveTableSession[];
  closedSessions: LiveTableSession[];
  waiterCalls: LiveWaiterCall[];
}

export interface SessionRpcAdapter {
  callRpc: (
    fnName: string,
    args: Record<string, unknown>,
  ) => Promise<{ data: unknown; error: unknown }>;
}

const defaultRpcAdapter: SessionRpcAdapter = {
  async callRpc(fnName, args) {
    const client = requireSupabase();
    const res = await client.rpc(fnName, args);
    return { data: res.data, error: res.error };
  },
};

export interface AddCashierItemInput {
  sessionId: string;
  itemName: string;
  quantity: number;
  unitPrice: number;
  idempotencyKey: string;
  sizeSnapshot?: string | null;
  modifiersSnapshot?: ModifierSnapshotItem[] | null;
}

export interface SessionActionResult<T = void> extends DbServiceResult<T> {
  isAmbiguousNetworkError?: boolean;
}

const inFlightBatchReviews = new Set<string>();
const inFlightManualItemKeys = new Set<string>();
const inFlightCloseSessions = new Set<string>();

/** للاستخدام في الاختبارات فقط */
export function _clearInFlightSessionLocksForTests(): void {
  inFlightBatchReviews.clear();
  inFlightManualItemKeys.clear();
  inFlightCloseSessions.clear();
}

export function generateSessionIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = Math.floor(Math.random() * 16);
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function formatTimeArFromIso(iso: string | null | undefined): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' });
}

function roundMoney(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 100) / 100;
}

function toFiniteNumber(raw: unknown, fallback = 0): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  if (typeof raw === 'string' && raw.trim() !== '') {
    const n = Number(raw);
    if (Number.isFinite(n)) return n;
  }
  return fallback;
}

function unwrapRpcObject(data: unknown): Record<string, unknown> | null {
  if (Array.isArray(data)) {
    const first = data[0];
    return first && typeof first === 'object' ? (first as Record<string, unknown>) : null;
  }
  if (data && typeof data === 'object') {
    return data as Record<string, unknown>;
  }
  return null;
}

function readStr(obj: Record<string, unknown>, keys: string[]): string | null {
  for (const key of keys) {
    const v = obj[key];
    if (typeof v === 'string' && v.trim()) return v.trim();
  }
  return null;
}

function normalizeItemStatus(raw: unknown): SessionItemStatus {
  const s = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (s === 'accepted' || s === 'approved' || s === 'preparing' || s === 'ready' || s === 'served') {
    return 'accepted';
  }
  if (s === 'unavailable' || s === 'rejected' || s === 'cancelled') {
    return 'unavailable';
  }
  return 'pending';
}

function normalizeBillRequestStatus(raw: unknown): BillRequestStatus {
  const s = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (s === 'acknowledged') return 'acknowledged';
  if (s === 'fulfilled' || s === 'completed' || s === 'done') return 'fulfilled';
  if (s === 'cancelled' || s === 'canceled') return 'cancelled';
  return 'pending';
}

function normalizeWaiterCallStatus(raw: unknown): WaiterCallStatus {
  const s = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (s === 'resolved' || s === 'completed' || s === 'done') return 'resolved';
  if (s === 'acknowledged') return 'acknowledged';
  if (s === 'cancelled' || s === 'canceled') return 'cancelled';
  return 'pending';
}

function parseSizeSnapshot(raw: unknown): string | null {
  if (typeof raw === 'string') return raw.trim() || null;
  if (raw && typeof raw === 'object') {
    const name = (raw as Record<string, unknown>).name;
    if (typeof name === 'string' && name.trim()) return name.trim();
  }
  return null;
}

function parseModifiersSnapshot(raw: unknown): ModifierSnapshotItem[] {
  if (!Array.isArray(raw)) return [];
  const list: ModifierSnapshotItem[] = [];
  for (const entry of raw) {
    if (typeof entry === 'string' && entry.trim()) {
      list.push({ name: entry.trim(), price: 0 });
    } else if (entry && typeof entry === 'object') {
      const rec = entry as Record<string, unknown>;
      const name = typeof rec.name === 'string' ? rec.name.trim() : '';
      if (name) {
        list.push({
          name,
          price: toFiniteNumber(rec.price ?? rec.unit_price, 0),
        });
      }
    }
  }
  return list;
}

/**
 * يحسب إجماليات الفاتورة المشتركة من بنود قاعدة البيانات مع الالتزام الصارم بقاعدة:
 * الإجمالي الشامل = المعتمد + المعلق (ولا تُعتبر الأصناف المعلقة مستحقة قبل اعتمادها).
 */
export function computeInvoiceTotalsFromItems(
  items: LiveSessionItem[],
  currency = 'ج.م',
): SharedInvoiceTotals {
  let approvedTotal = 0;
  let pendingTotal = 0;
  let unavailableTotal = 0;

  for (const item of items) {
    const line = roundMoney(item.unitPrice * item.quantity);
    if (item.status === 'accepted') {
      approvedTotal += line;
    } else if (item.status === 'pending') {
      pendingTotal += line;
    } else if (item.status === 'unavailable') {
      unavailableTotal += line;
    }
  }

  const approved = roundMoney(approvedTotal);
  const pending = roundMoney(pendingTotal);
  const unavailable = roundMoney(unavailableTotal);
  return {
    approvedTotal: approved,
    pendingTotal: pending,
    grandTotal: roundMoney(approved + pending),
    unavailableTotal: unavailable,
    currency,
  };
}

export function parseSharedInvoiceResponse(
  rawData: unknown,
  fallbackItems: LiveSessionItem[] = [],
): SharedInvoiceTotals {
  const row = unwrapRpcObject(rawData);
  const fallback = computeInvoiceTotalsFromItems(fallbackItems);
  if (!row) return fallback;

  const totalsObj =
    row.totals && typeof row.totals === 'object'
      ? (row.totals as Record<string, unknown>)
      : row;

  const hasApproved =
    totalsObj.approved_total !== undefined ||
    totalsObj.accepted_total !== undefined ||
    totalsObj.approvedTotal !== undefined;
  const hasPending =
    totalsObj.pending_total !== undefined ||
    totalsObj.pendingTotal !== undefined;

  if (!hasApproved && !hasPending) {
    return fallback;
  }

  const approved = roundMoney(
    toFiniteNumber(
      totalsObj.approved_total ?? totalsObj.accepted_total ?? totalsObj.approvedTotal,
      fallback.approvedTotal,
    ),
  );
  const pending = roundMoney(
    toFiniteNumber(totalsObj.pending_total ?? totalsObj.pendingTotal, fallback.pendingTotal),
  );
  const unavailable = roundMoney(
    toFiniteNumber(
      totalsObj.unavailable_total ?? totalsObj.unavailableTotal,
      fallback.unavailableTotal,
    ),
  );
  const currency = readStr(totalsObj, ['currency']) || fallback.currency;

  return {
    approvedTotal: approved,
    pendingTotal: pending,
    // نُثبّت القاعدة: الإجمالي الشامل = المعتمد + المعلق
    grandTotal: roundMoney(approved + pending),
    unavailableTotal: unavailable,
    currency,
  };
}

const SESSION_ERROR_MESSAGES: Array<[RegExp, string]> = [
  [/pending.*item|unreviewed|items.*pending/i, 'لا يمكن إغلاق الجلسة مع وجود أصناف معلقة بانتظار المراجعة.'],
  [/already.*reviewed|item.*already/i, 'تمت مراجعة هذا الصنف مسبقًا ولا يمكن تكرار اعتماده أو رفضه.'],
  [/session.*closed|already.*closed|not.*open/i, 'هذه الجلسة مغلقة بالفعل. مسح QR الثابت لاحقًا يبدأ جلسة جديدة.'],
  [/idempotency/i, 'تم تسجيل هذا الطلب سابقًا بنفس مفتاح منع التكرار (idempotency_key).'],
  [/permission|denied|unauthorized|forbidden|role/i, 'ليس لديك الصلاحية الكافية لتنفيذ هذا الإجراء.'],
  [/authentication_required|not authenticated/i, 'يجب تسجيل الدخول أولًا لإتمام العملية.'],
];

function isNetworkFailure(raw: string): boolean {
  return /failed to fetch|networkerror|timeout|timed out|abort|offline|load failed/i.test(raw);
}

export function translateSessionRpcError(
  error: unknown,
  fallbackMessage: string,
): { code: string; message: string; isAmbiguousNetworkError: boolean } {
  const err = (error || {}) as { code?: string; message?: string; details?: string | null };
  const combined = `${err.code || ''} ${err.message || ''} ${err.details || ''}`;

  if (isNetworkFailure(combined)) {
    return {
      code: 'NETWORK_ERROR',
      message:
        'تعذر تأكيد نتيجة العملية بسبب انقطاع أو بطء الشبكة. أعد المحاولة بأمان دون إنشاء تكرار.',
      isAmbiguousNetworkError: true,
    };
  }

  for (const [pattern, msg] of SESSION_ERROR_MESSAGES) {
    if (pattern.test(combined)) {
      return {
        code: err.code || 'SESSION_RULE_ERROR',
        message: msg,
        isAmbiguousNetworkError: false,
      };
    }
  }

  const base = translateSupabaseError(error, fallbackMessage);
  return {
    code: base.code,
    message: base.message,
    isAmbiguousNetworkError: base.code === 'NETWORK_ERROR',
  };
}

/**
 * يستدعي get_shared_invoice_v1 لتحميل إجماليات الفاتورة المشتركة من الخادم.
 */
export async function getSharedInvoice(
  sessionId: string,
  options?: {
    adapter?: SessionRpcAdapter;
    skipConfigCheck?: boolean;
    fallbackItems?: LiveSessionItem[];
  },
): Promise<DbServiceResult<SharedInvoiceTotals>> {
  if (!isValidUuid(sessionId)) {
    return {
      ok: false,
      errorCode: 'INVALID_UUID',
      message: 'معرّف الجلسة غير صالح.',
    };
  }

  if (!options?.skipConfigCheck && !isSupabaseConfigured) {
    return {
      ok: false,
      errorCode: 'AUTH_NOT_CONFIGURED',
      message: 'متغيرات اتصال Supabase غير مضبوطة.',
    };
  }

  try {
    const adapter = options?.adapter || defaultRpcAdapter;
    const { data, error } = await adapter.callRpc(RPC_GET_SHARED_INVOICE, {
      p_session_id: sessionId,
    });
    if (error) {
      const t = translateSessionRpcError(error, 'تعذر تحميل الفاتورة المشتركة للجلسة.');
      return { ok: false, errorCode: t.code, message: t.message };
    }
    return {
      ok: true,
      data: parseSharedInvoiceResponse(data, options?.fallbackItems || []),
    };
  } catch (err) {
    const t = translateSessionRpcError(err, 'تعذر تحميل الفاتورة المشتركة.');
    return { ok: false, errorCode: t.code, message: t.message };
  }
}

/**
 * يراجع دفعة طلبات عبر review_order_batch_v1:
 * - يسمح للكاشير بقبول أصناف ورفض غير المتوفر منها بشكل مستقل في نفس الدفعة.
 * - لا يمرر أي أسعار من العميل.
 * - يمنع النقر المزدوج وإعادة اعتماد صنف تمت مراجعته مسبقًا.
 */
export async function reviewOrderBatch(
  batchId: string,
  decisions: BatchItemDecisionInput[],
  options?: {
    adapter?: SessionRpcAdapter;
    skipConfigCheck?: boolean;
    alreadyReviewedItemIds?: Set<string>;
  },
): Promise<SessionActionResult<unknown>> {
  const cleanBatchId = batchId.trim();
  if (!isValidUuid(cleanBatchId)) {
    return { ok: false, errorCode: 'INVALID_UUID', message: 'معرّف الدفعة غير صالح.' };
  }

  if (!Array.isArray(decisions) || decisions.length === 0) {
    return {
      ok: false,
      errorCode: 'VALIDATION_ERROR',
      message: 'يجب تحديد قرار واحد على الأقل لصنف داخل الدفعة.',
    };
  }

  const seenItemIds = new Set<string>();
  const normalizedDecisions: Array<{
    item_id: string;
    decision: BatchItemReviewDecision;
    reason: string | null;
  }> = [];

  for (const d of decisions) {
    const itemId = d.item_id?.trim() || '';
    if (!isValidUuid(itemId)) {
      return {
        ok: false,
        errorCode: 'INVALID_UUID',
        message: 'معرّف أحد الأصناف داخل الدفعة غير صالح.',
      };
    }
    if (seenItemIds.has(itemId)) {
      return {
        ok: false,
        errorCode: 'DUPLICATE_ITEM_DECISION',
        message: 'لا يمكن إرسال قرارين مختلفين لنفس الصنف في نفس الطلب.',
      };
    }
    if (options?.alreadyReviewedItemIds?.has(itemId)) {
      return {
        ok: false,
        errorCode: 'ITEM_ALREADY_REVIEWED',
        message: 'تمت مراجعة أحد الأصناف المحددة مسبقًا ولا يمكن تكرار اعتماده.',
      };
    }
    if (d.decision !== 'accepted' && d.decision !== 'unavailable') {
      return {
        ok: false,
        errorCode: 'VALIDATION_ERROR',
        message: 'قرار مراجعة الصنف يجب أن يكون accepted أو unavailable فقط.',
      };
    }
    seenItemIds.add(itemId);
    normalizedDecisions.push({
      item_id: itemId,
      decision: d.decision,
      reason: d.decision === 'unavailable' ? d.reason?.trim() || 'غير متوفر حاليًا' : null,
    });
  }

  if (inFlightBatchReviews.has(cleanBatchId)) {
    return {
      ok: false,
      errorCode: 'DUPLICATE_IN_FLIGHT',
      message: 'تتم مراجعة هذه الدفعة حاليًا. يرجى الانتظار وعدم النقر المتكرر.',
    };
  }

  if (!options?.skipConfigCheck && !isSupabaseConfigured) {
    return {
      ok: false,
      errorCode: 'AUTH_NOT_CONFIGURED',
      message: 'متغيرات اتصال Supabase غير مضبوطة.',
    };
  }

  inFlightBatchReviews.add(cleanBatchId);
  try {
    const adapter = options?.adapter || defaultRpcAdapter;
    const { data, error } = await adapter.callRpc(RPC_REVIEW_ORDER_BATCH, {
      p_batch_id: cleanBatchId,
      p_decisions: normalizedDecisions,
    });

    if (error) {
      const t = translateSessionRpcError(error, 'تعذر حفظ مراجعة الدفعة.');
      return {
        ok: false,
        errorCode: t.code,
        message: t.message,
        isAmbiguousNetworkError: t.isAmbiguousNetworkError,
      };
    }

    const row = unwrapRpcObject(data);
    if (row && row.success === false) {
      const serverErr = readStr(row, ['error', 'error_code', 'message']) || '';
      const t = translateSessionRpcError({ message: serverErr }, 'رفض الخادم مراجعة الدفعة.');
      return { ok: false, errorCode: t.code, message: t.message };
    }

    return { ok: true, data };
  } catch (err) {
    const t = translateSessionRpcError(err, 'تعذر مراجعة الدفعة.');
    return {
      ok: false,
      errorCode: t.code,
      message: t.message,
      isAmbiguousNetworkError: t.isAmbiguousNetworkError,
    };
  } finally {
    inFlightBatchReviews.delete(cleanBatchId);
  }
}

/**
 * يضيف صنفًا يدويًا من الكاشير عبر add_cashier_invoice_item_v1
 * مع مفتاح idempotency_key ثابت لنفس المحاولة لمنع التكرار عند إعادة المحاولة.
 */
export async function addCashierInvoiceItem(
  input: AddCashierItemInput,
  options?: {
    adapter?: SessionRpcAdapter;
    skipConfigCheck?: boolean;
  },
): Promise<SessionActionResult<unknown>> {
  const sessionId = input.sessionId.trim();
  const itemName = input.itemName.trim();
  const quantity = Math.floor(Number(input.quantity));
  const unitPrice = roundMoney(Number(input.unitPrice));
  const idempotencyKey = input.idempotencyKey.trim();

  if (!isValidUuid(sessionId)) {
    return { ok: false, errorCode: 'INVALID_UUID', message: 'معرّف الجلسة غير صالح.' };
  }
  if (!itemName) {
    return { ok: false, errorCode: 'VALIDATION_ERROR', message: 'يرجى إدخال اسم الصنف.' };
  }
  if (!Number.isFinite(quantity) || quantity < 1) {
    return { ok: false, errorCode: 'VALIDATION_ERROR', message: 'الكمية يجب أن تكون 1 على الأقل.' };
  }
  if (!Number.isFinite(unitPrice) || unitPrice < 0) {
    return { ok: false, errorCode: 'VALIDATION_ERROR', message: 'سعر الوحدة غير صالح.' };
  }
  if (!idempotencyKey) {
    return {
      ok: false,
      errorCode: 'MISSING_IDEMPOTENCY_KEY',
      message: 'مفتاح منع التكرار مطلوب لإضافة الصنف بأمان.',
    };
  }

  const lockKey = `${sessionId}::${idempotencyKey}`;
  if (inFlightManualItemKeys.has(lockKey)) {
    return {
      ok: false,
      errorCode: 'DUPLICATE_IN_FLIGHT',
      message: 'جارٍ إضافة نفس الصنف حاليًا. يرجى الانتظار.',
    };
  }

  if (!options?.skipConfigCheck && !isSupabaseConfigured) {
    return {
      ok: false,
      errorCode: 'AUTH_NOT_CONFIGURED',
      message: 'متغيرات اتصال Supabase غير مضبوطة.',
    };
  }

  inFlightManualItemKeys.add(lockKey);
  try {
    const adapter = options?.adapter || defaultRpcAdapter;
    const { data, error } = await adapter.callRpc(RPC_ADD_CASHIER_ITEM, {
      p_session_id: sessionId,
      p_item_name: itemName,
      p_quantity: quantity,
      p_unit_price: unitPrice,
      p_idempotency_key: idempotencyKey,
      p_size_snapshot: input.sizeSnapshot?.trim() || null,
      p_modifiers_snapshot:
        input.modifiersSnapshot && input.modifiersSnapshot.length > 0
          ? input.modifiersSnapshot
          : null,
    });

    if (error) {
      const t = translateSessionRpcError(error, 'تعذر إضافة الصنف اليدوي للفاتورة.');
      return {
        ok: false,
        errorCode: t.code,
        message: t.message,
        isAmbiguousNetworkError: t.isAmbiguousNetworkError,
      };
    }

    const row = unwrapRpcObject(data);
    if (row && row.success === false) {
      const serverErr = readStr(row, ['error', 'error_code', 'message']) || '';
      const t = translateSessionRpcError({ message: serverErr }, 'رفض الخادم إضافة الصنف اليدوي.');
      return { ok: false, errorCode: t.code, message: t.message };
    }

    return { ok: true, data };
  } catch (err) {
    const t = translateSessionRpcError(err, 'تعذر إضافة الصنف اليدوي.');
    return {
      ok: false,
      errorCode: t.code,
      message: t.message,
      isAmbiguousNetworkError: t.isAmbiguousNetworkError,
    };
  } finally {
    inFlightManualItemKeys.delete(lockKey);
  }
}

/**
 * يغلق فاتورة وجلسة الطاولة عبر close_table_invoice_session_v1.
 * يمنع الإغلاق إذا بقيت أصناف معلقة للمراجعة.
 */
export async function closeTableInvoiceSession(
  sessionId: string,
  options?: {
    pendingItemsCount?: number;
    adapter?: SessionRpcAdapter;
    skipConfigCheck?: boolean;
  },
): Promise<SessionActionResult<unknown>> {
  const cleanSessionId = sessionId.trim();
  if (!isValidUuid(cleanSessionId)) {
    return { ok: false, errorCode: 'INVALID_UUID', message: 'معرّف الجلسة غير صالح.' };
  }

  if ((options?.pendingItemsCount ?? 0) > 0) {
    return {
      ok: false,
      errorCode: 'PENDING_ITEMS_REMAIN',
      message:
        'لا يمكن إغلاق الجلسة مع وجود أصناف معلقة بانتظار المراجعة. يرجى مراجعة جميع الدفعات أولًا.',
    };
  }

  if (inFlightCloseSessions.has(cleanSessionId)) {
    return {
      ok: false,
      errorCode: 'DUPLICATE_IN_FLIGHT',
      message: 'جارٍ إغلاق هذه الجلسة حاليًا. يرجى الانتظار.',
    };
  }

  if (!options?.skipConfigCheck && !isSupabaseConfigured) {
    return {
      ok: false,
      errorCode: 'AUTH_NOT_CONFIGURED',
      message: 'متغيرات اتصال Supabase غير مضبوطة.',
    };
  }

  inFlightCloseSessions.add(cleanSessionId);
  try {
    const adapter = options?.adapter || defaultRpcAdapter;
    const { data, error } = await adapter.callRpc(RPC_CLOSE_TABLE_SESSION, {
      p_session_id: cleanSessionId,
    });

    if (error) {
      const t = translateSessionRpcError(error, 'تعذر إغلاق جلسة الطاولة والفاتورة.');
      return {
        ok: false,
        errorCode: t.code,
        message: t.message,
        isAmbiguousNetworkError: t.isAmbiguousNetworkError,
      };
    }

    const row = unwrapRpcObject(data);
    if (row && row.success === false) {
      const serverErr = readStr(row, ['error', 'error_code', 'message']) || '';
      const t = translateSessionRpcError({ message: serverErr }, 'رفض الخادم إغلاق الجلسة.');
      return { ok: false, errorCode: t.code, message: t.message };
    }

    return { ok: true, data };
  } catch (err) {
    const t = translateSessionRpcError(err, 'تعذر إغلاق الجلسة.');
    return {
      ok: false,
      errorCode: t.code,
      message: t.message,
      isAmbiguousNetworkError: t.isAmbiguousNetworkError,
    };
  } finally {
    inFlightCloseSessions.delete(cleanSessionId);
  }
}

/**
 * يعالج طلب الفاتورة الوارد من العميل عبر handle_bill_request_v1.
 */
export async function handleBillRequest(
  billRequestId: string,
  status: BillRequestActionStatus,
  options?: {
    adapter?: SessionRpcAdapter;
    skipConfigCheck?: boolean;
  },
): Promise<SessionActionResult<unknown>> {
  const cleanId = billRequestId.trim();
  if (!isValidUuid(cleanId)) {
    return { ok: false, errorCode: 'INVALID_UUID', message: 'معرّف طلب الفاتورة غير صالح.' };
  }
  if (status !== 'acknowledged' && status !== 'fulfilled' && status !== 'cancelled') {
    return {
      ok: false,
      errorCode: 'VALIDATION_ERROR',
      message: 'حالة طلب الفاتورة يجب أن تكون acknowledged أو fulfilled أو cancelled.',
    };
  }
  if (!options?.skipConfigCheck && !isSupabaseConfigured) {
    return { ok: false, errorCode: 'AUTH_NOT_CONFIGURED', message: 'Supabase غير مهيأ.' };
  }

  try {
    const adapter = options?.adapter || defaultRpcAdapter;
    const { data, error } = await adapter.callRpc(RPC_HANDLE_BILL_REQUEST, {
      p_bill_request_id: cleanId,
      p_status: status,
    });
    if (error) {
      const t = translateSessionRpcError(error, 'تعذر تحديث حالة طلب الفاتورة.');
      return { ok: false, errorCode: t.code, message: t.message };
    }
    const row = unwrapRpcObject(data);
    if (row && row.success === false) {
      const serverErr = readStr(row, ['error', 'error_code', 'message']) || '';
      const t = translateSessionRpcError({ message: serverErr }, 'رفض الخادم تحديث طلب الفاتورة.');
      return { ok: false, errorCode: t.code, message: t.message };
    }
    return { ok: true, data };
  } catch (err) {
    const t = translateSessionRpcError(err, 'تعذر تحديث طلب الفاتورة.');
    return { ok: false, errorCode: t.code, message: t.message };
  }
}

/**
 * يحل استدعاء الويتر عبر resolve_waiter_call_v1 (متاح للويتر والكاشير والمالك).
 */
export async function resolveWaiterCall(
  waiterCallId: string,
  resolutionNote?: string | null,
  options?: {
    adapter?: SessionRpcAdapter;
    skipConfigCheck?: boolean;
  },
): Promise<SessionActionResult<unknown>> {
  const cleanId = waiterCallId.trim();
  if (!isValidUuid(cleanId)) {
    return { ok: false, errorCode: 'INVALID_UUID', message: 'معرّف استدعاء الويتر غير صالح.' };
  }
  if (!options?.skipConfigCheck && !isSupabaseConfigured) {
    return { ok: false, errorCode: 'AUTH_NOT_CONFIGURED', message: 'Supabase غير مهيأ.' };
  }

  try {
    const adapter = options?.adapter || defaultRpcAdapter;
    const { data, error } = await adapter.callRpc(RPC_RESOLVE_WAITER_CALL, {
      p_waiter_call_id: cleanId,
      p_resolution_note: resolutionNote?.trim() || null,
    });
    if (error) {
      const t = translateSessionRpcError(error, 'تعذر إنهاء استدعاء الويتر.');
      return { ok: false, errorCode: t.code, message: t.message };
    }
    const row = unwrapRpcObject(data);
    if (row && row.success === false) {
      const serverErr = readStr(row, ['error', 'error_code', 'message']) || '';
      const t = translateSessionRpcError({ message: serverErr }, 'رفض الخادم إنهاء الاستدعاء.');
      return { ok: false, errorCode: t.code, message: t.message };
    }
    return { ok: true, data };
  } catch (err) {
    const t = translateSessionRpcError(err, 'تعذر حل استدعاء الويتر.');
    return { ok: false, errorCode: t.code, message: t.message };
  }
}

/* ============================================================================
 * غلافات RPC الخاصة بالعميل (للتكامل وتوثيق الأسماء الرسمية الـ 11)
 * ============================================================================ */

export async function joinOrCreateTableSession(
  args: Record<string, unknown>,
  adapter: SessionRpcAdapter = defaultRpcAdapter,
): Promise<DbServiceResult<unknown>> {
  try {
    const { data, error } = await adapter.callRpc(RPC_JOIN_OR_CREATE_SESSION, args);
    if (error) {
      const t = translateSessionRpcError(error, 'تعذر فتح أو الانضمام لجلسة الطاولة.');
      return { ok: false, errorCode: t.code, message: t.message };
    }
    return { ok: true, data };
  } catch (err) {
    const t = translateSessionRpcError(err, 'تعذر فتح أو الانضمام لجلسة الطاولة.');
    return { ok: false, errorCode: t.code, message: t.message };
  }
}

export async function restoreSessionCustomer(
  args: Record<string, unknown>,
  adapter: SessionRpcAdapter = defaultRpcAdapter,
): Promise<DbServiceResult<unknown>> {
  try {
    const { data, error } = await adapter.callRpc(RPC_RESTORE_SESSION_CUSTOMER, args);
    if (error) {
      const t = translateSessionRpcError(error, 'تعذر استعادة جلسة العميل.');
      return { ok: false, errorCode: t.code, message: t.message };
    }
    return { ok: true, data };
  } catch (err) {
    const t = translateSessionRpcError(err, 'تعذر استعادة جلسة العميل.');
    return { ok: false, errorCode: t.code, message: t.message };
  }
}

export async function requestTableBill(
  args: Record<string, unknown>,
  adapter: SessionRpcAdapter = defaultRpcAdapter,
): Promise<DbServiceResult<unknown>> {
  try {
    const { data, error } = await adapter.callRpc(RPC_REQUEST_TABLE_BILL, args);
    if (error) {
      const t = translateSessionRpcError(error, 'تعذر إرسال طلب الفاتورة.');
      return { ok: false, errorCode: t.code, message: t.message };
    }
    return { ok: true, data };
  } catch (err) {
    const t = translateSessionRpcError(err, 'تعذر إرسال طلب الفاتورة.');
    return { ok: false, errorCode: t.code, message: t.message };
  }
}

export async function callWaiter(
  args: Record<string, unknown>,
  adapter: SessionRpcAdapter = defaultRpcAdapter,
): Promise<DbServiceResult<unknown>> {
  try {
    const { data, error } = await adapter.callRpc(RPC_CALL_WAITER, args);
    if (error) {
      const t = translateSessionRpcError(error, 'تعذر إرسال استدعاء الويتر.');
      return { ok: false, errorCode: t.code, message: t.message };
    }
    return { ok: true, data };
  } catch (err) {
    const t = translateSessionRpcError(err, 'تعذر إرسال استدعاء الويتر.');
    return { ok: false, errorCode: t.code, message: t.message };
  }
}

/* ============================================================================
 * تحميل الجلسات المفتوحة والمغلقة والدفعات وطلبات الفاتورة واستدعاءات الويتر
 * ============================================================================ */

type RawRow = Record<string, unknown>;

function mapRawItem(row: RawRow): LiveSessionItem {
  const qty = Math.max(1, Math.floor(toFiniteNumber(row.quantity ?? row.qty, 1)));
  const unitPrice = roundMoney(toFiniteNumber(row.unit_price ?? row.price, 0));
  const status = normalizeItemStatus(row.review_status ?? row.status);
  return {
    id: String(row.id || ''),
    batchId: String(row.batch_id || ''),
    sessionId: String(row.session_id || ''),
    itemName: readStr(row, ['item_name', 'name']) || 'صنف',
    quantity: qty,
    unitPrice,
    lineTotal: roundMoney(qty * unitPrice),
    sizeSnapshot: parseSizeSnapshot(row.size_snapshot),
    modifiersSnapshot: parseModifiersSnapshot(row.modifiers_snapshot),
    customerNote: readStr(row, ['customer_note', 'note', 'notes']) || '',
    status,
    unavailableReason: readStr(row, ['unavailable_reason', 'reason']),
    isManualItem: Boolean(row.is_manual_item ?? row.is_manual ?? false),
    reviewedAt: readStr(row, ['reviewed_at']),
  };
}

/**
 * يحمّل الجلسات المفتوحة والمغلقة للمطعم مع الدفعات والبنود وطلبات الفاتورة
 * واستدعاءات الويتر وإجماليات الفاتورة المشتركة من get_shared_invoice_v1.
 * لا يُرجع أي معرّفات Auth أو بيانات مشاركين داخلية للواجهة.
 */
export async function loadOpenRestaurantSessions(
  restaurantId: string,
  tables: TableInfo[],
): Promise<DbServiceResult<RestaurantSessionsSnapshot>> {
  if (!isSupabaseConfigured) {
    return { ok: false, errorCode: 'AUTH_NOT_CONFIGURED', message: 'Supabase غير مهيأ.' };
  }
  if (!restaurantId || !restaurantId.trim()) {
    return { ok: true, data: { openSessions: [], closedSessions: [], waiterCalls: [] } };
  }

  const tableById = new Map<string, TableInfo>();
  for (const t of tables) {
    tableById.set(t.id, t);
  }

  try {
    const client = requireSupabase();

    // 1. تحميل الجلسات + استدعاءات الويتر بشكل متوازٍ
    const [sessionsRes, waiterCallsRes] = await Promise.all([
      client
        .from('table_sessions')
        .select('id, restaurant_id, table_id, status, opened_at, closed_at, created_at')
        .eq('restaurant_id', restaurantId)
        .order('opened_at', { ascending: false })
        .limit(50),
      client
        .from('waiter_calls')
        .select('id, session_id, table_id, reason, note, status, created_at, resolved_at')
        .eq('restaurant_id', restaurantId)
        .order('created_at', { ascending: false })
        .limit(100),
    ]);

    if (sessionsRes.error) {
      const t = translateSupabaseError(
        sessionsRes.error,
        'تعذر تحميل جلسات الطاولات من قاعدة البيانات.',
      );
      return { ok: false, errorCode: t.code, message: t.message };
    }

    const sessionRows = (sessionsRes.data || []) as RawRow[];
    const sessionIds = sessionRows.map((s) => String(s.id)).filter(Boolean);

    const waiterCalls: LiveWaiterCall[] = ((waiterCallsRes.data || []) as RawRow[]).map((wc) => {
      const tid = String(wc.table_id || '');
      const tbl = tableById.get(tid);
      const createdAt = readStr(wc, ['created_at']) || '';
      return {
        id: String(wc.id || ''),
        sessionId: wc.session_id ? String(wc.session_id) : null,
        tableId: tid,
        tableNumber: tbl?.number || '—',
        tableName: tbl?.name || 'طاولة',
        reason: readStr(wc, ['reason']) || 'استدعاء عام',
        note: readStr(wc, ['note']) || '',
        status: normalizeWaiterCallStatus(wc.status),
        createdAt,
        createdAtDisplay: formatTimeArFromIso(createdAt),
        resolvedAt: readStr(wc, ['resolved_at']),
      };
    });

    if (sessionIds.length === 0) {
      return { ok: true, data: { openSessions: [], closedSessions: [], waiterCalls } };
    }

    // 2. تحميل الدفعات والبنود وطلبات الفاتورة للجلسات
    const [batchesRes, itemsRes, billReqRes] = await Promise.all([
      client
        .from('order_batches')
        .select('id, session_id, batch_number, status, source_label, created_at, reviewed_at')
        .in('session_id', sessionIds)
        .order('batch_number', { ascending: true }),
      client
        .from('order_batch_items')
        .select(
          'id, batch_id, session_id, item_name, quantity, unit_price, size_snapshot, modifiers_snapshot, customer_note, status, unavailable_reason, is_manual_item, reviewed_at',
        )
        .in('session_id', sessionIds)
        .order('created_at', { ascending: true }),
      client
        .from('bill_requests')
        .select('id, session_id, table_id, status, note, created_at, handled_at')
        .in('session_id', sessionIds)
        .order('created_at', { ascending: false }),
    ]);

    if (batchesRes.error) {
      const t = translateSupabaseError(batchesRes.error, 'تعذر تحميل دفعات الطلبات.');
      return { ok: false, errorCode: t.code, message: t.message };
    }
    if (itemsRes.error) {
      const t = translateSupabaseError(itemsRes.error, 'تعذر تحميل بنود دفعات الطلبات.');
      return { ok: false, errorCode: t.code, message: t.message };
    }

    const itemsByBatch = new Map<string, LiveSessionItem[]>();
    const itemsBySession = new Map<string, LiveSessionItem[]>();
    for (const rawItem of (itemsRes.data || []) as RawRow[]) {
      const item = mapRawItem(rawItem);
      const bList = itemsByBatch.get(item.batchId) || [];
      bList.push(item);
      itemsByBatch.set(item.batchId, bList);

      const sList = itemsBySession.get(item.sessionId) || [];
      sList.push(item);
      itemsBySession.set(item.sessionId, sList);
    }

    const batchesBySession = new Map<string, LiveOrderBatch[]>();
    for (const rawBatch of (batchesRes.data || []) as RawRow[]) {
      const bid = String(rawBatch.id || '');
      const sid = String(rawBatch.session_id || '');
      const createdAt = readStr(rawBatch, ['created_at']) || '';
      const batch: LiveOrderBatch = {
        id: bid,
        sessionId: sid,
        batchNumber: toFiniteNumber(rawBatch.batch_number, 1),
        status: readStr(rawBatch, ['status']) || 'pending',
        sourceLabel: readStr(rawBatch, ['source_label']) || 'عميل الطاولة',
        createdAt,
        createdAtDisplay: formatTimeArFromIso(createdAt),
        reviewedAt: readStr(rawBatch, ['reviewed_at']),
        items: itemsByBatch.get(bid) || [],
      };
      const list = batchesBySession.get(sid) || [];
      list.push(batch);
      batchesBySession.set(sid, list);
    }

    const billsBySession = new Map<string, LiveBillRequest[]>();
    for (const rawBill of (billReqRes.data || []) as RawRow[]) {
      const sid = String(rawBill.session_id || '');
      const createdAt = readStr(rawBill, ['created_at']) || '';
      const bill: LiveBillRequest = {
        id: String(rawBill.id || ''),
        sessionId: sid,
        tableId: String(rawBill.table_id || ''),
        status: normalizeBillRequestStatus(rawBill.status),
        note: readStr(rawBill, ['note']) || '',
        createdAt,
        createdAtDisplay: formatTimeArFromIso(createdAt),
        handledAt: readStr(rawBill, ['handled_at']),
      };
      const list = billsBySession.get(sid) || [];
      list.push(bill);
      billsBySession.set(sid, list);
    }

    const callsBySession = new Map<string, LiveWaiterCall[]>();
    for (const wc of waiterCalls) {
      if (!wc.sessionId) continue;
      const list = callsBySession.get(wc.sessionId) || [];
      list.push(wc);
      callsBySession.set(wc.sessionId, list);
    }

    // 3. بناء الجلسات المفتوحة والمغلقة واستدعاء get_shared_invoice_v1 للجلسات المفتوحة
    const openSessions: LiveTableSession[] = [];
    const closedSessions: LiveTableSession[] = [];

    for (const rawSession of sessionRows) {
      const sid = String(rawSession.id || '');
      const tid = String(rawSession.table_id || '');
      const tbl = tableById.get(tid);
      const status = (readStr(rawSession, ['status']) || 'open').toLowerCase();
      const openedAt = readStr(rawSession, ['opened_at', 'created_at']) || '';
      const closedAt = readStr(rawSession, ['closed_at']);
      const batches = batchesBySession.get(sid) || [];
      const sessionItems = itemsBySession.get(sid) || [];
      const pendingItemsCount = sessionItems.filter((i) => i.status === 'pending').length;
      const acceptedItemsCount = sessionItems.filter((i) => i.status === 'accepted').length;
      const unavailableItemsCount = sessionItems.filter((i) => i.status === 'unavailable').length;
      const newBatchesCount = batches.filter((b) =>
        b.items.some((i) => i.status === 'pending'),
      ).length;

      let sharedInvoice = computeInvoiceTotalsFromItems(sessionItems);
      if (status === 'open') {
        const invRes = await getSharedInvoice(sid, { fallbackItems: sessionItems });
        if (invRes.ok && invRes.data) {
          sharedInvoice = invRes.data;
        }
      }

      const sessionObj: LiveTableSession = {
        id: sid,
        restaurantId,
        tableId: tid,
        tableNumber: tbl?.number || '—',
        tableName: tbl?.name || 'طاولة',
        status,
        openedAt,
        openedAtDisplay: formatTimeArFromIso(openedAt),
        closedAt,
        closedAtDisplay: closedAt ? formatTimeArFromIso(closedAt) : null,
        batches,
        billRequests: billsBySession.get(sid) || [],
        waiterCalls: callsBySession.get(sid) || [],
        sharedInvoice,
        pendingItemsCount,
        acceptedItemsCount,
        unavailableItemsCount,
        newBatchesCount,
      };

      if (status === 'closed' || status === 'cancelled') {
        closedSessions.push(sessionObj);
      } else {
        openSessions.push(sessionObj);
      }
    }

    return { ok: true, data: { openSessions, closedSessions, waiterCalls } };
  } catch (err) {
    const t = translateSupabaseError(err, 'تعذر تحميل بيانات جلسات المطعم من قاعدة البيانات.');
    return { ok: false, errorCode: t.code, message: t.message };
  }
}
