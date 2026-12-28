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

/**
 * أسماء الجداول الفعلية المنشورة في Supabase DEV
 */
export const TABLE_RESTAURANT_SESSIONS = 'restaurant_table_sessions';
export const TABLE_WAITER_CALLS = 'restaurant_waiter_calls';
export const TABLE_ORDER_BATCHES = 'restaurant_order_batches';
export const TABLE_ORDER_ITEMS = 'restaurant_order_items';
export const TABLE_BILL_REQUESTS = 'restaurant_bill_requests';

/**
 * قوائم الأعمدة الفعلية المطابقة للمخطط المنشور (دون تمرير معرّفات عملاء/مستخدمين داخلية للواجهة)
 */
export const SELECT_SESSION_COLUMNS =
  'id, restaurant_id, table_id, status, opened_at, closed_at';
export const SELECT_WAITER_CALL_COLUMNS =
  'id, session_id, restaurant_id, reason, note, status, created_at, resolved_at';
export const SELECT_ORDER_BATCH_COLUMNS =
  'id, session_id, invoice_id, restaurant_id, status, submitted_at, reviewed_at';
export const SELECT_ORDER_ITEM_COLUMNS =
  'id, batch_id, session_id, restaurant_id, menu_item_id, item_name_snapshot, size_snapshot, modifiers_snapshot, quantity, unit_price_snapshot, line_total_snapshot, status, unavailable_reason, reviewed_at, created_at, customer_note';
export const SELECT_BILL_REQUEST_COLUMNS =
  'id, session_id, restaurant_id, status, requested_at, handled_at, note';

export interface LiveSessionItem {
  id: string;
  batchId: string;
  sessionId: string;
  menuItemId: string | null;
  itemName: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  sizeSnapshot: string | null;
  modifiersSnapshot: ModifierSnapshotItem[];
  customerNote: string;
  status: SessionItemStatus;
  unavailableReason: string | null;
  reviewedAt: string | null;
  createdAt: string;
}

export interface LiveOrderBatch {
  id: string;
  sessionId: string;
  invoiceId: string | null;
  /** ترتيب زمني محلي للعرض فقط بناءً على submitted_at (ليس رقمًا محفوظًا في قاعدة البيانات) */
  displayOrder: number;
  status: string;
  submittedAt: string;
  submittedAtDisplay: string;
  reviewedAt: string | null;
  items: LiveSessionItem[];
}

export interface LiveBillRequest {
  id: string;
  sessionId: string;
  tableId: string | null;
  status: BillRequestStatus;
  note: string;
  requestedAt: string;
  requestedAtDisplay: string;
  handledAt: string | null;
}

export interface LiveWaiterCall {
  id: string;
  sessionId: string | null;
  tableId: string | null;
  tableName: string;
  tableNumber: string;
  reason: string;
  note: string;
  status: WaiterCallStatus;
  createdAt: string;
  createdAtDisplay: string;
  resolvedAt: string | null;
}

export interface SharedInvoiceItem {
  id: string;
  name: string;
  size: string | null;
  modifiers: ModifierSnapshotItem[];
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  note: string | null;
  createdAt: string | null;
}

export interface SharedInvoiceTotals {
  invoiceId: string | null;
  approvedTotal: number;
  pendingTotal: number;
  /** الإجمالي الشامل كما يعيده الخادم (totals.all) دون إعادة جمع البنود */
  grandTotal: number;
  unavailableTotal: number;
  currency: string;
  approvedItems: SharedInvoiceItem[];
  pendingItems: SharedInvoiceItem[];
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
  /** بيانات الفاتورة المشتركة من get_shared_invoice_v1 (null عند فشل التحميل لجلسة مفتوحة) */
  sharedInvoice: SharedInvoiceTotals | null;
  /** رسالة خطأ صريحة عند فشل تحميل الفاتورة المشتركة (لا يتم عرض صفر مضلل) */
  sharedInvoiceError: string | null;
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
const inFlightResolveWaiterCalls = new Set<string>();

/** للاستخدام في الاختبارات فقط */
export function _clearInFlightSessionLocksForTests(): void {
  inFlightBatchReviews.clear();
  inFlightManualItemKeys.clear();
  inFlightCloseSessions.clear();
  inFlightResolveWaiterCalls.clear();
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
          price: toFiniteNumber(rec.price ?? rec.unit_price_snapshot, 0),
        });
      }
    }
  }
  return list;
}

const CURRENCY_LABELS_AR: Record<string, string> = {
  EGP: 'ج.م',
  SAR: 'ر.س',
  AED: 'د.إ',
  KWD: 'د.ك',
  QAR: 'ر.ق',
  JOD: 'د.أ',
  USD: '$',
  EUR: '€',
};

function formatCurrencyLabel(code: string | null): string {
  if (!code) return 'ج.م';
  const upper = code.trim().toUpperCase();
  return CURRENCY_LABELS_AR[upper] || upper;
}

function isStrictNumeric(raw: unknown): boolean {
  if (typeof raw === 'number') return Number.isFinite(raw);
  if (typeof raw === 'string' && raw.trim() !== '') {
    return Number.isFinite(Number(raw));
  }
  return false;
}

function parseSharedInvoiceItem(raw: unknown): SharedInvoiceItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Record<string, unknown>;
  const qty = Math.max(1, Math.floor(toFiniteNumber(rec.quantity, 1)));
  const unitPrice = roundMoney(toFiniteNumber(rec.unit_price, 0));
  const lineTotal = isStrictNumeric(rec.line_total)
    ? roundMoney(toFiniteNumber(rec.line_total, qty * unitPrice))
    : roundMoney(qty * unitPrice);

  return {
    id: String(rec.id || ''),
    name: readStr(rec, ['name']) || 'صنف',
    size: parseSizeSnapshot(rec.size),
    modifiers: parseModifiersSnapshot(rec.modifiers),
    quantity: qty,
    unitPrice,
    lineTotal,
    note: readStr(rec, ['note']),
    createdAt: readStr(rec, ['created_at']),
  };
}

/**
 * يحسب إجماليات الفاتورة للجلسات المغلقة فقط عند عدم استدعاء get_shared_invoice_v1.
 * لا يُستخدم كبديل صامت عند فشل RPC في الجلسات المفتوحة.
 */
export function computeInvoiceTotalsFromItems(
  items: LiveSessionItem[],
  currency = 'ج.م',
): SharedInvoiceTotals {
  let approvedTotal = 0;
  let pendingTotal = 0;
  let unavailableTotal = 0;
  const approvedItems: SharedInvoiceItem[] = [];
  const pendingItems: SharedInvoiceItem[] = [];

  for (const item of items) {
    const line = roundMoney(item.lineTotal);
    const snapshot: SharedInvoiceItem = {
      id: item.id,
      name: item.itemName,
      size: item.sizeSnapshot,
      modifiers: item.modifiersSnapshot,
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      lineTotal: line,
      note: item.customerNote || null,
      createdAt: item.createdAt || null,
    };
    if (item.status === 'accepted') {
      approvedTotal += line;
      approvedItems.push(snapshot);
    } else if (item.status === 'pending') {
      pendingTotal += line;
      pendingItems.push(snapshot);
    } else if (item.status === 'unavailable') {
      unavailableTotal += line;
    }
  }

  const approved = roundMoney(approvedTotal);
  const pending = roundMoney(pendingTotal);
  const unavailable = roundMoney(unavailableTotal);
  return {
    invoiceId: null,
    approvedTotal: approved,
    pendingTotal: pending,
    grandTotal: roundMoney(approved + pending),
    unavailableTotal: unavailable,
    currency,
    approvedItems,
    pendingItems,
  };
}

/**
 * يحلّل استجابة get_shared_invoice_v1 الفعلية:
 * {
 *   invoice_id, session_id, status, currency_code,
 *   totals: { approved, pending, all },
 *   approved_items: [...],
 *   pending_items: [...]
 * }
 * يعيد null عند عدم مطابقة البنية الفعلية بدل التراجع الصامت إلى صفر.
 */
export function parseSharedInvoiceResponse(
  rawData: unknown,
): SharedInvoiceTotals | null {
  const row = unwrapRpcObject(rawData);
  if (!row) return null;

  const totalsRaw = row.totals;
  if (!totalsRaw || typeof totalsRaw !== 'object' || Array.isArray(totalsRaw)) {
    return null;
  }
  const totalsObj = totalsRaw as Record<string, unknown>;

  if (
    !isStrictNumeric(totalsObj.approved) ||
    !isStrictNumeric(totalsObj.pending) ||
    !isStrictNumeric(totalsObj.all)
  ) {
    return null;
  }

  const approved = roundMoney(toFiniteNumber(totalsObj.approved, 0));
  const pending = roundMoney(toFiniteNumber(totalsObj.pending, 0));
  const grandTotal = roundMoney(toFiniteNumber(totalsObj.all, 0));
  const unavailable = isStrictNumeric(totalsObj.unavailable)
    ? roundMoney(toFiniteNumber(totalsObj.unavailable, 0))
    : 0;

  const approvedItemsRaw = Array.isArray(row.approved_items) ? row.approved_items : [];
  const pendingItemsRaw = Array.isArray(row.pending_items) ? row.pending_items : [];

  const approvedItems = approvedItemsRaw
    .map(parseSharedInvoiceItem)
    .filter((it): it is SharedInvoiceItem => it !== null);
  const pendingItems = pendingItemsRaw
    .map(parseSharedInvoiceItem)
    .filter((it): it is SharedInvoiceItem => it !== null);

  return {
    invoiceId: readStr(row, ['invoice_id']),
    approvedTotal: approved,
    pendingTotal: pending,
    grandTotal,
    unavailableTotal: unavailable,
    currency: formatCurrencyLabel(readStr(row, ['currency_code'])),
    approvedItems,
    pendingItems,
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
 * يستدعي get_shared_invoice_v1 لتحميل بنود وإجماليات الفاتورة المشتركة من الخادم.
 * لا يُخفي الخطأ ولا يعود بصمت إلى إجمالي صفر.
 */
export async function getSharedInvoice(
  sessionId: string,
  options?: {
    adapter?: SessionRpcAdapter;
    skipConfigCheck?: boolean;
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
    const parsed = parseSharedInvoiceResponse(data);
    if (!parsed) {
      return {
        ok: false,
        errorCode: 'INVALID_INVOICE_RESPONSE',
        message: 'تعذر قراءة بيانات الفاتورة المشتركة من الخادم (تنسيق الاستجابة غير مطابق).',
      };
    }
    return { ok: true, data: parsed };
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
 * يحل استدعاء الويتر عبر resolve_waiter_call_v1(p_waiter_call_id uuid).
 * التوقيع الفعلي المنشور في Supabase DEV لا يستقبل p_resolution_note،
 * ولا يقبل إلا الاستدعاءات في حالة pending فقط (يرفض acknowledged).
 */
export async function resolveWaiterCall(
  waiterCallId: string,
  options?: {
    currentStatus?: WaiterCallStatus;
    adapter?: SessionRpcAdapter;
    skipConfigCheck?: boolean;
  },
): Promise<SessionActionResult<unknown>> {
  const cleanId = waiterCallId.trim();
  if (!isValidUuid(cleanId)) {
    return { ok: false, errorCode: 'INVALID_UUID', message: 'معرّف استدعاء الويتر غير صالح.' };
  }
  if (options?.currentStatus && options.currentStatus !== 'pending') {
    return {
      ok: false,
      errorCode: 'WAITER_CALL_STATUS_UNSUPPORTED',
      message:
        options.currentStatus === 'acknowledged'
          ? 'لا يمكن إنهاء استدعاء بحالة جارٍ المتابعة (acknowledged) لأن الدالة الحالية تدعم إنهاء حالة الانتظار (pending) فقط.'
          : 'هذا الاستدعاء مُغلق أو مُعالج بالفعل.',
    };
  }
  if (inFlightResolveWaiterCalls.has(cleanId)) {
    return {
      ok: false,
      errorCode: 'DUPLICATE_IN_FLIGHT',
      message: 'جارٍ إنهاء هذا الاستدعاء حاليًا. يرجى الانتظار وعدم تكرار الضغط.',
    };
  }
  if (!options?.skipConfigCheck && !isSupabaseConfigured) {
    return { ok: false, errorCode: 'AUTH_NOT_CONFIGURED', message: 'Supabase غير مهيأ.' };
  }

  inFlightResolveWaiterCalls.add(cleanId);
  try {
    const adapter = options?.adapter || defaultRpcAdapter;
    const { data, error } = await adapter.callRpc(RPC_RESOLVE_WAITER_CALL, {
      p_waiter_call_id: cleanId,
    });
    if (error) {
      const t = translateSessionRpcError(error, 'تعذر إنهاء استدعاء الويتر.');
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
      const t = translateSessionRpcError({ message: serverErr }, 'رفض الخادم إنهاء الاستدعاء.');
      return { ok: false, errorCode: t.code, message: t.message };
    }
    return { ok: true, data };
  } catch (err) {
    const t = translateSessionRpcError(err, 'تعذر حل استدعاء الويتر.');
    return {
      ok: false,
      errorCode: t.code,
      message: t.message,
      isAmbiguousNetworkError: t.isAmbiguousNetworkError,
    };
  } finally {
    inFlightResolveWaiterCalls.delete(cleanId);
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

export interface SessionDbQueryResult {
  data: RawRow[] | null;
  error: unknown;
}

export interface SessionDbAdapter {
  selectSessions: (restaurantId: string) => Promise<SessionDbQueryResult>;
  selectWaiterCalls: (restaurantId: string) => Promise<SessionDbQueryResult>;
  selectOrderBatches: (
    restaurantId: string,
    sessionIds: string[],
  ) => Promise<SessionDbQueryResult>;
  selectOrderItems: (
    restaurantId: string,
    sessionIds: string[],
  ) => Promise<SessionDbQueryResult>;
  selectBillRequests: (
    restaurantId: string,
    sessionIds: string[],
  ) => Promise<SessionDbQueryResult>;
}

const defaultDbAdapter: SessionDbAdapter = {
  async selectSessions(restaurantId) {
    const client = requireSupabase();
    const res = await client
      .from(TABLE_RESTAURANT_SESSIONS)
      .select(SELECT_SESSION_COLUMNS)
      .eq('restaurant_id', restaurantId)
      .order('opened_at', { ascending: false })
      .limit(50);
    return { data: (res.data as RawRow[] | null) ?? null, error: res.error };
  },
  async selectWaiterCalls(restaurantId) {
    const client = requireSupabase();
    const res = await client
      .from(TABLE_WAITER_CALLS)
      .select(SELECT_WAITER_CALL_COLUMNS)
      .eq('restaurant_id', restaurantId)
      .order('created_at', { ascending: false })
      .limit(100);
    return { data: (res.data as RawRow[] | null) ?? null, error: res.error };
  },
  async selectOrderBatches(restaurantId, sessionIds) {
    const client = requireSupabase();
    const res = await client
      .from(TABLE_ORDER_BATCHES)
      .select(SELECT_ORDER_BATCH_COLUMNS)
      .eq('restaurant_id', restaurantId)
      .in('session_id', sessionIds)
      .order('submitted_at', { ascending: true });
    return { data: (res.data as RawRow[] | null) ?? null, error: res.error };
  },
  async selectOrderItems(restaurantId, sessionIds) {
    const client = requireSupabase();
    const res = await client
      .from(TABLE_ORDER_ITEMS)
      .select(SELECT_ORDER_ITEM_COLUMNS)
      .eq('restaurant_id', restaurantId)
      .in('session_id', sessionIds)
      .order('created_at', { ascending: true });
    return { data: (res.data as RawRow[] | null) ?? null, error: res.error };
  },
  async selectBillRequests(restaurantId, sessionIds) {
    const client = requireSupabase();
    const res = await client
      .from(TABLE_BILL_REQUESTS)
      .select(SELECT_BILL_REQUEST_COLUMNS)
      .eq('restaurant_id', restaurantId)
      .in('session_id', sessionIds)
      .order('requested_at', { ascending: false });
    return { data: (res.data as RawRow[] | null) ?? null, error: res.error };
  },
};

function mapRawItem(row: RawRow): LiveSessionItem {
  const qty = Math.max(1, Math.floor(toFiniteNumber(row.quantity, 1)));
  const unitPrice = roundMoney(toFiniteNumber(row.unit_price_snapshot, 0));
  const rawLineTotal = row.line_total_snapshot;
  const lineTotal =
    rawLineTotal !== null && rawLineTotal !== undefined && rawLineTotal !== ''
      ? roundMoney(toFiniteNumber(rawLineTotal, qty * unitPrice))
      : roundMoney(qty * unitPrice);

  return {
    id: String(row.id || ''),
    batchId: String(row.batch_id || ''),
    sessionId: String(row.session_id || ''),
    menuItemId: readStr(row, ['menu_item_id']),
    itemName: readStr(row, ['item_name_snapshot']) || 'صنف',
    quantity: qty,
    unitPrice,
    lineTotal,
    sizeSnapshot: parseSizeSnapshot(row.size_snapshot),
    modifiersSnapshot: parseModifiersSnapshot(row.modifiers_snapshot),
    customerNote: readStr(row, ['customer_note']) || '',
    status: normalizeItemStatus(row.status),
    unavailableReason: readStr(row, ['unavailable_reason']),
    reviewedAt: readStr(row, ['reviewed_at']),
    createdAt: readStr(row, ['created_at']) || '',
  };
}

function compareByIsoAsc(aIso: string, bIso: string, aId: string, bId: string): number {
  const ta = Date.parse(aIso);
  const tb = Date.parse(bIso);
  if (Number.isFinite(ta) && Number.isFinite(tb) && ta !== tb) {
    return ta - tb;
  }
  if (aIso !== bIso) {
    return aIso.localeCompare(bIso);
  }
  return aId.localeCompare(bId);
}

/**
 * يحمّل الجلسات المفتوحة والمغلقة للمطعم مع الدفعات والبنود وطلبات الفاتورة
 * واستدعاءات الويتر وإجماليات الفاتورة المشتركة من get_shared_invoice_v1.
 *
 * قواعد الأمان والاتساق:
 * - لا يُرجع بيانات عند فشل أي استعلام أساسي (Fail closed).
 * - يفلتر كل جدول بـ restaurant_id ويتحقق من الانتماء لنفس المطعم والجلسة.
 * - يستخرج بيانات الطاولة لاستدعاءات الويتر وطلبات الفاتورة من الجلسة عبر session_id فقط.
 * - لا يقرأ جدول بنود الفواتير مباشرة ولا يُرجع معرّفات عملاء أو مستخدمين داخلية للواجهة.
 */
export async function loadOpenRestaurantSessions(
  restaurantId: string,
  tables: TableInfo[],
  options?: {
    db?: SessionDbAdapter;
    rpc?: SessionRpcAdapter;
    skipConfigCheck?: boolean;
  },
): Promise<DbServiceResult<RestaurantSessionsSnapshot>> {
  const cleanRestaurantId = restaurantId?.trim() || '';
  if (!cleanRestaurantId) {
    return { ok: true, data: { openSessions: [], closedSessions: [], waiterCalls: [] } };
  }

  if (!options?.skipConfigCheck && !isSupabaseConfigured) {
    return { ok: false, errorCode: 'AUTH_NOT_CONFIGURED', message: 'Supabase غير مهيأ.' };
  }

  const db = options?.db || defaultDbAdapter;
  const rpcAdapter = options?.rpc || defaultRpcAdapter;

  const tableById = new Map<string, TableInfo>();
  for (const t of tables) {
    tableById.set(t.id, t);
  }

  try {
    // 1. تحميل الجلسات واستدعاءات الويتر بشكل متوازٍ
    const [sessionsRes, waiterCallsRes] = await Promise.all([
      db.selectSessions(cleanRestaurantId),
      db.selectWaiterCalls(cleanRestaurantId),
    ]);

    if (sessionsRes.error) {
      const t = translateSupabaseError(
        sessionsRes.error,
        'تعذر تحميل جلسات الطاولات من قاعدة البيانات.',
      );
      return { ok: false, errorCode: t.code, message: t.message };
    }

    if (waiterCallsRes.error) {
      const t = translateSupabaseError(
        waiterCallsRes.error,
        'تعذر تحميل استدعاءات الويتر من قاعدة البيانات.',
      );
      return { ok: false, errorCode: t.code, message: t.message };
    }

    // عزل صارم على مستوى المطعم
    const sessionRows = (sessionsRes.data || []).filter((row) => {
      const rowRestId = readStr(row, ['restaurant_id']);
      return !rowRestId || rowRestId === cleanRestaurantId;
    });

    const sessionById = new Map<string, RawRow>();
    const sessionIds: string[] = [];
    for (const row of sessionRows) {
      const sid = String(row.id || '').trim();
      if (!sid) continue;
      sessionById.set(sid, row);
      sessionIds.push(sid);
    }

    // 2. ربط استدعاءات الويتر بالطاولة عن طريق session_id فقط (الجدول لا يحتوي table_id)
    const waiterCalls: LiveWaiterCall[] = [];
    for (const wc of waiterCallsRes.data || []) {
      const rowRestId = readStr(wc, ['restaurant_id']);
      if (rowRestId && rowRestId !== cleanRestaurantId) continue;

      const sessionId = readStr(wc, ['session_id']);
      const linkedSession = sessionId ? sessionById.get(sessionId) : undefined;
      const resolvedTableId = linkedSession ? readStr(linkedSession, ['table_id']) : null;
      const tbl = resolvedTableId ? tableById.get(resolvedTableId) : undefined;
      const createdAt = readStr(wc, ['created_at']) || '';

      waiterCalls.push({
        id: String(wc.id || ''),
        sessionId,
        tableId: resolvedTableId,
        tableNumber: tbl?.number || '—',
        tableName: tbl?.name || (resolvedTableId ? 'طاولة' : 'غير مرتبطة بجلسة'),
        reason: readStr(wc, ['reason']) || 'استدعاء عام',
        note: readStr(wc, ['note']) || '',
        status: normalizeWaiterCallStatus(wc.status),
        createdAt,
        createdAtDisplay: formatTimeArFromIso(createdAt),
        resolvedAt: readStr(wc, ['resolved_at']),
      });
    }

    if (sessionIds.length === 0) {
      return { ok: true, data: { openSessions: [], closedSessions: [], waiterCalls } };
    }

    // 3. تحميل دفعات الطلبات وبنودها وطلبات الفاتورة
    const [batchesRes, itemsRes, billReqRes] = await Promise.all([
      db.selectOrderBatches(cleanRestaurantId, sessionIds),
      db.selectOrderItems(cleanRestaurantId, sessionIds),
      db.selectBillRequests(cleanRestaurantId, sessionIds),
    ]);

    if (batchesRes.error) {
      const t = translateSupabaseError(batchesRes.error, 'تعذر تحميل دفعات الطلبات.');
      return { ok: false, errorCode: t.code, message: t.message };
    }
    if (itemsRes.error) {
      const t = translateSupabaseError(itemsRes.error, 'تعذر تحميل بنود دفعات الطلبات.');
      return { ok: false, errorCode: t.code, message: t.message };
    }
    if (billReqRes.error) {
      const t = translateSupabaseError(billReqRes.error, 'تعذر تحميل طلبات الفاتورة.');
      return { ok: false, errorCode: t.code, message: t.message };
    }

    // 4. فهرسة الدفعات والتحقق من مطابقة المطعم والجلسة
    const batchSessionById = new Map<string, string>();
    const rawBatchesBySession = new Map<string, RawRow[]>();
    for (const rawBatch of batchesRes.data || []) {
      const rowRestId = readStr(rawBatch, ['restaurant_id']);
      if (rowRestId && rowRestId !== cleanRestaurantId) continue;

      const bid = String(rawBatch.id || '').trim();
      const sid = String(rawBatch.session_id || '').trim();
      if (!bid || !sid || !sessionById.has(sid)) continue;

      batchSessionById.set(bid, sid);
      const list = rawBatchesBySession.get(sid) || [];
      list.push(rawBatch);
      rawBatchesBySession.set(sid, list);
    }

    // 5. فهرسة البنود والتحقق من مطابقة المطعم والجلسة والدفعة
    const itemsByBatch = new Map<string, LiveSessionItem[]>();
    const itemsBySession = new Map<string, LiveSessionItem[]>();
    for (const rawItem of itemsRes.data || []) {
      const rowRestId = readStr(rawItem, ['restaurant_id']);
      if (rowRestId && rowRestId !== cleanRestaurantId) continue;

      const item = mapRawItem(rawItem);
      if (!item.id || !item.sessionId || !sessionById.has(item.sessionId)) continue;
      const expectedSession = batchSessionById.get(item.batchId);
      if (!expectedSession || expectedSession !== item.sessionId) continue;

      const bList = itemsByBatch.get(item.batchId) || [];
      bList.push(item);
      itemsByBatch.set(item.batchId, bList);

      const sList = itemsBySession.get(item.sessionId) || [];
      sList.push(item);
      itemsBySession.set(item.sessionId, sList);
    }

    // 6. ترتيب الدفعات زمنيًا عبر submitted_at وإسناد ترتيب محلي للعرض فقط
    const batchesBySession = new Map<string, LiveOrderBatch[]>();
    for (const [sid, list] of rawBatchesBySession.entries()) {
      const sorted = [...list].sort((a, b) =>
        compareByIsoAsc(
          readStr(a, ['submitted_at']) || '',
          readStr(b, ['submitted_at']) || '',
          String(a.id || ''),
          String(b.id || ''),
        ),
      );
      batchesBySession.set(
        sid,
        sorted.map((rawBatch, idx) => {
          const bid = String(rawBatch.id || '');
          const submittedAt = readStr(rawBatch, ['submitted_at']) || '';
          return {
            id: bid,
            sessionId: sid,
            invoiceId: readStr(rawBatch, ['invoice_id']),
            displayOrder: idx + 1,
            status: readStr(rawBatch, ['status']) || 'pending',
            submittedAt,
            submittedAtDisplay: formatTimeArFromIso(submittedAt),
            reviewedAt: readStr(rawBatch, ['reviewed_at']),
            items: itemsByBatch.get(bid) || [],
          };
        }),
      );
    }

    // 7. ربط طلبات الفاتورة بالجلسة والطاولة الصحيحة عبر session_id (استخدام requested_at)
    const billsBySession = new Map<string, LiveBillRequest[]>();
    for (const rawBill of billReqRes.data || []) {
      const rowRestId = readStr(rawBill, ['restaurant_id']);
      if (rowRestId && rowRestId !== cleanRestaurantId) continue;

      const sid = String(rawBill.session_id || '').trim();
      const linkedSession = sessionById.get(sid);
      if (!sid || !linkedSession) continue;

      const requestedAt = readStr(rawBill, ['requested_at']) || '';
      const bill: LiveBillRequest = {
        id: String(rawBill.id || ''),
        sessionId: sid,
        tableId: readStr(linkedSession, ['table_id']),
        status: normalizeBillRequestStatus(rawBill.status),
        note: readStr(rawBill, ['note']) || '',
        requestedAt,
        requestedAtDisplay: formatTimeArFromIso(requestedAt),
        handledAt: readStr(rawBill, ['handled_at']),
      };
      const list = billsBySession.get(sid) || [];
      list.push(bill);
      billsBySession.set(sid, list);
    }

    // ضمان ترتيب طلبات الفاتورة من الأحدث للأقدم حسب requested_at
    for (const list of billsBySession.values()) {
      list.sort((a, b) => compareByIsoAsc(b.requestedAt, a.requestedAt, b.id, a.id));
    }

    const callsBySession = new Map<string, LiveWaiterCall[]>();
    for (const wc of waiterCalls) {
      if (!wc.sessionId || !sessionById.has(wc.sessionId)) continue;
      const list = callsBySession.get(wc.sessionId) || [];
      list.push(wc);
      callsBySession.set(wc.sessionId, list);
    }

    // 8. بناء الجلسات المفتوحة والمغلقة واستدعاء get_shared_invoice_v1 للجلسات المفتوحة
    const openSessions: LiveTableSession[] = [];
    const closedSessions: LiveTableSession[] = [];

    for (const rawSession of sessionRows) {
      const sid = String(rawSession.id || '').trim();
      if (!sid) continue;
      const tid = readStr(rawSession, ['table_id']) || '';
      const tbl = tid ? tableById.get(tid) : undefined;
      const status = (readStr(rawSession, ['status']) || 'open').toLowerCase();
      const openedAt = readStr(rawSession, ['opened_at']) || '';
      const closedAt = readStr(rawSession, ['closed_at']);
      const batches = batchesBySession.get(sid) || [];
      const sessionItems = itemsBySession.get(sid) || [];
      const pendingItemsCount = sessionItems.filter((i) => i.status === 'pending').length;
      const acceptedItemsCount = sessionItems.filter((i) => i.status === 'accepted').length;
      const unavailableItemsCount = sessionItems.filter((i) => i.status === 'unavailable').length;
      const newBatchesCount = batches.filter((b) =>
        b.items.some((i) => i.status === 'pending'),
      ).length;

      let sharedInvoice: SharedInvoiceTotals | null = null;
      let sharedInvoiceError: string | null = null;
      if (status === 'open') {
        const invRes = await getSharedInvoice(sid, {
          adapter: rpcAdapter,
          skipConfigCheck: options?.skipConfigCheck,
        });
        if (invRes.ok && invRes.data) {
          sharedInvoice = invRes.data;
        } else {
          sharedInvoiceError =
            invRes.message || 'تعذر تحميل الفاتورة المشتركة لهذه الجلسة.';
        }
      } else {
        sharedInvoice = computeInvoiceTotalsFromItems(sessionItems);
      }

      const sessionObj: LiveTableSession = {
        id: sid,
        restaurantId: cleanRestaurantId,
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
        sharedInvoiceError,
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
