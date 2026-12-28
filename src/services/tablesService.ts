import { isSupabaseConfigured, requireSupabase } from '../lib/supabaseClient';
import type { TableInfo } from '../types/admin';
import type {
  RestaurantTableInsert,
  RestaurantTableRow,
  RestaurantTableUpdate,
} from '../types/database';
import { mapTableRow } from '../types/database';
import {
  extractStrictUuid,
  isValidUuid,
  parseScannedQrPayload,
} from '../utils/qrCardParser';
import { translateSupabaseError } from './supabaseErrors';
import type { DbServiceResult } from './supabaseErrors';

/**
 * اسم دالة الربط والتفعيل الذرية المنشورة في Supabase DEV.
 * تستدعى مرة واحدة عند إضافة طاولة جديدة أو ربط بطاقة QR بطاولة قائمة غير مربوطة.
 */
export const ATOMIC_BIND_ACTIVATE_RPC_NAME = 'bind_and_activate_restaurant_table_qr_v1';

/**
 * @deprecated لم تعد مستخدمة في مسار ربط الطاولات؛ تم استبدالها بـ bind_and_activate_restaurant_table_qr_v1.
 */
export const VALIDATE_QR_SCAN_RPC_NAME = 'validate_restaurant_table_qr_scan';

export const BIND_RPC_ERROR_MESSAGES: Record<string, string> = {
  authentication_required: 'يجب تسجيل الدخول بحساب مالك المطعم لإتمام عملية الربط.',
  restaurant_access_denied: 'ليس لديك صلاحية لإدارة هذا المطعم أو ربط بطاقات QR الخاصة به.',
  restaurant_not_found: 'لم يتم العثور على سجل المطعم في قاعدة البيانات.',
  restaurant_not_eligible_for_table_qr_binding:
    'هذا المطعم غير مؤهل حاليًا لربط بطاقات QR بالطاولات. تأكد من اعتماد الحساب وتفعيله.',
  restaurant_service_not_active_or_invalid:
    'خدمة المطاعم غير مفعّلة أو غير صالحة لهذا المطعم حاليًا.',
  invalid_qr_payload: 'محتوى بطاقة QR الممسوحة غير صالح أو غير مقروء. يرجى إعادة المسح بالكاميرا.',
  qr_card_not_found: 'لم يتم العثور على بطاقة QR مطابقة لهذا الكود.',
  qr_card_service_mismatch: 'هذه البطاقة مخصصة لخدمة أخرى وليست لخدمة المطاعم.',
  qr_card_not_available:
    'بطاقة QR هذه غير متاحة للاستخدام حاليًا (قد تكون مفعّلة مسبقًا أو موقوفة أو ملغاة).',
  qr_card_already_assigned:
    'بطاقة QR هذه مرتبطة مسبقًا بطاولة أخرى ولا يمكن ربط البطاقة نفسها بطاولتين.',
  restaurant_table_already_has_qr_card:
    'هذه الطاولة مرتبطة مسبقًا ببطاقة QR ولا يمكن استبدال البطاقة من هذه العملية.',
  restaurant_table_not_found_or_archived:
    'لم يتم العثور على الطاولة المطلوبة أو أنها مؤرشفة حاليًا.',
  idempotency_key_reused_with_different_request:
    'تم استخدام مفتاح منع التكرار مسبقًا مع بيانات طلب مختلفة. سيتم تجهيز طلب جديد عند إعادة المحاولة.',
};

const KNOWN_BIND_ERROR_CODES = Object.keys(BIND_RPC_ERROR_MESSAGES);

export interface TableQrRpcAdapter {
  callRpc: (
    fnName: string,
    args: Record<string, unknown>,
  ) => Promise<{ data: unknown; error: unknown }>;
}

const defaultRpcAdapter: TableQrRpcAdapter = {
  async callRpc(fnName, args) {
    const client = requireSupabase();
    const res = await client.rpc(fnName, args);
    return { data: res.data, error: res.error };
  },
};

export interface TableFormInput {
  tableNumber: string;
  tableName: string;
  seats: number;
  sortOrder?: number;
  isActive?: boolean;
  /** النص الخام الأصلي الذي أعاده الماسح بالكاميرا — يُمرَّر كما هو إلى p_qr_payload */
  qrPayload?: string | null;
  /** مفتاح منع التكرار (crypto.randomUUID()) لعملية الربط الذرية */
  idempotencyKey?: string | null;
}

export interface SaveTableResult {
  ok: boolean;
  errorCode?: string;
  message?: string;
  isAmbiguousNetworkError?: boolean;
}

export interface BindAndActivateRpcPayload {
  p_qr_payload: string;
  p_restaurant_id: string;
  p_idempotency_key: string;
  p_table_id: string | null;
  p_table_number: string | null;
  p_table_name: string | null;
  p_seats: number;
  p_sort_order: number;
  p_is_active: boolean;
}

export interface BindAndActivateTableInput {
  editingTableId?: string | null;
  tableNumber?: string | null;
  tableName?: string | null;
  seats: number;
  sortOrder?: number;
  isActive?: boolean;
  qrPayload: string;
  idempotencyKey: string;
  existingTables?: TableInfo[];
}

export interface BindAndActivateTableResult {
  success: true;
  tableId: string;
  restaurantId: string;
  qrCardId: string;
  cardStatus: 'active';
  activatedAt: string;
  idempotencyKey: string;
}

export interface BindServiceResult<T = void> extends DbServiceResult<T> {
  isAmbiguousNetworkError?: boolean;
}

interface SupabaseLikeError {
  code?: string;
  message?: string;
  details?: string | null;
  hint?: string | null;
  status?: number;
}

export function generateBindIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = Math.floor(Math.random() * 16);
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

/**
 * ينشئ بصمة ثابتة لبيانات الطلب حتى يُعاد استخدام نفس idempotency_key عند إعادة المحاولة
 * لنفس الطلب، ويُنشأ مفتاح جديد تلقائيًا إذا تغيّرت أي قيمة أو البطاقة الممسوحة.
 */
export function buildBindRequestFingerprint(params: {
  restaurantId: string;
  tableId: string | null;
  tableNumber: string | null;
  tableName: string | null;
  seats: number;
  sortOrder: number;
  isActive: boolean;
  qrPayload: string;
}): string {
  return JSON.stringify([
    params.restaurantId,
    params.tableId,
    params.tableNumber,
    params.tableName,
    params.seats,
    params.sortOrder,
    params.isActive,
    params.qrPayload,
  ]);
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

function readString(obj: Record<string, unknown>, keys: string[]): string | null {
  for (const key of keys) {
    const val = obj[key];
    if (typeof val === 'string' && val.trim()) {
      return val.trim();
    }
  }
  return null;
}

function detectKnownBindErrorCode(rawText: string): string | null {
  const lower = rawText.toLowerCase();
  for (const code of KNOWN_BIND_ERROR_CODES) {
    if (lower.includes(code)) {
      return code;
    }
  }
  return null;
}

function isNetworkOrTimeoutError(rawText: string): boolean {
  return /failed to fetch|networkerror|network request failed|load failed|timeout|timed out|abort|econnreset|socket|offline/i.test(
    rawText,
  );
}

export function translateBindRpcError(
  error: unknown,
  fallbackMessage = 'فشلت عملية ربط الطاولة وتفعيل بطاقة QR من جهة الخادم.',
): { code: string; message: string; isAmbiguousNetworkError: boolean } {
  const err = (error || {}) as SupabaseLikeError;
  const combined = `${err.code || ''} ${err.message || ''} ${err.details || ''} ${err.hint || ''}`;

  const known = detectKnownBindErrorCode(combined);
  if (known) {
    return {
      code: known,
      message: BIND_RPC_ERROR_MESSAGES[known],
      isAmbiguousNetworkError: false,
    };
  }

  if (isNetworkOrTimeoutError(combined)) {
    return {
      code: 'NETWORK_ERROR',
      message:
        'تعذر التأكد من وصول رد الخادم بسبب انقطاع أو بطء الاتصال. تم الاحتفاظ بنفس الطلب ومفتاح منع التكرار — يمكنك إعادة المحاولة بأمان دون تكرار العملية.',
      isAmbiguousNetworkError: true,
    };
  }

  if (err.code === '42501') {
    return {
      code: 'restaurant_access_denied',
      message: BIND_RPC_ERROR_MESSAGES.restaurant_access_denied,
      isAmbiguousNetworkError: false,
    };
  }

  const translated = translateSupabaseError(error, fallbackMessage);
  return {
    code: translated.code,
    message: translated.message,
    isAmbiguousNetworkError: translated.code === 'NETWORK_ERROR',
  };
}

const inFlightBindKeys = new Set<string>();
const inFlightTableKeys = new Set<string>();

/** للاستخدام في الاختبارات فقط لتفريغ أقفال التشغيل المتزامن */
export function _clearInFlightBindLocksForTests(): void {
  inFlightBindKeys.clear();
  inFlightTableKeys.clear();
}

/**
 * يستدعي RPC الذرية public.bind_and_activate_restaurant_table_qr_v1 مرة واحدة فقط:
 * - عند إضافة طاولة جديدة: p_table_id = null مع تمرير p_table_number وبيانات الطاولة.
 * - عند ربط بطاقة بطاولة موجودة غير مربوطة: p_table_id = editingTableId و p_table_number = null
 *   مع الحفاظ على بيانات الطاولة الموجودة كما هي دون تعديل.
 * - يمنع منعًا باتًا أي INSERT/UPDATE مباشر لربط البطاقة أو تحديث qr_cards.status من الواجهة.
 */
export async function bindAndActivateRestaurantTableCard(
  restaurantId: string,
  input: BindAndActivateTableInput,
  options?: {
    adapter?: TableQrRpcAdapter;
    skipConfigCheck?: boolean;
  },
): Promise<BindServiceResult<BindAndActivateTableResult>> {
  const cleanRestaurantId = restaurantId.trim();
  if (!isValidUuid(cleanRestaurantId)) {
    return {
      ok: false,
      errorCode: 'restaurant_not_found',
      message: BIND_RPC_ERROR_MESSAGES.restaurant_not_found,
    };
  }

  const parsedQr = parseScannedQrPayload(input.qrPayload);
  if (!parsedQr.ok || !parsedQr.rawPayload) {
    return {
      ok: false,
      errorCode: 'invalid_qr_payload',
      message: parsedQr.error || BIND_RPC_ERROR_MESSAGES.invalid_qr_payload,
    };
  }

  const idempotencyKey = input.idempotencyKey?.trim() || '';
  if (!idempotencyKey) {
    return {
      ok: false,
      errorCode: 'MISSING_IDEMPOTENCY_KEY',
      message: 'مفتاح منع تكرار الطلب مطلوب لإتمام عملية الربط بأمان.',
    };
  }

  const tableId = input.editingTableId?.trim() || null;
  const isExistingTableBind = tableId !== null;

  if (isExistingTableBind && !isValidUuid(tableId)) {
    return {
      ok: false,
      errorCode: 'restaurant_table_not_found_or_archived',
      message: BIND_RPC_ERROR_MESSAGES.restaurant_table_not_found_or_archived,
    };
  }

  let existingTable: TableInfo | undefined;
  if (isExistingTableBind && Array.isArray(input.existingTables)) {
    existingTable = input.existingTables.find((t) => t.id === tableId);
    if (existingTable?.qrCardId) {
      return {
        ok: false,
        errorCode: 'restaurant_table_already_has_qr_card',
        message: BIND_RPC_ERROR_MESSAGES.restaurant_table_already_has_qr_card,
      };
    }
    if (existingTable?.archivedAt) {
      return {
        ok: false,
        errorCode: 'restaurant_table_not_found_or_archived',
        message: BIND_RPC_ERROR_MESSAGES.restaurant_table_not_found_or_archived,
      };
    }
  }

  const trimmedNumber = input.tableNumber?.trim() || '';
  if (!isExistingTableBind && !trimmedNumber) {
    return {
      ok: false,
      errorCode: 'VALIDATION_ERROR',
      message: 'يرجى إدخال رقم الطاولة.',
    };
  }

  // عند ربط بطاقة بطاولة موجودة: نُبقي بيانات الطاولة الحالية دون تعديل، ونرسل p_table_number = null
  const rpcArgs: BindAndActivateRpcPayload = isExistingTableBind
    ? {
        p_qr_payload: parsedQr.rawPayload,
        p_restaurant_id: cleanRestaurantId,
        p_idempotency_key: idempotencyKey,
        p_table_id: tableId,
        p_table_number: null,
        p_table_name: existingTable ? existingTable.name.trim() || null : null,
        p_seats: existingTable
          ? Math.max(1, Number(existingTable.seats) || 4)
          : Math.max(1, Number(input.seats) || 4),
        p_sort_order: existingTable
          ? Number(existingTable.sortOrder ?? 0)
          : Number(input.sortOrder ?? 0),
        p_is_active: existingTable
          ? Boolean(existingTable.isActive ?? true)
          : Boolean(input.isActive ?? true),
      }
    : {
        p_qr_payload: parsedQr.rawPayload,
        p_restaurant_id: cleanRestaurantId,
        p_idempotency_key: idempotencyKey,
        p_table_id: null,
        p_table_number: trimmedNumber,
        p_table_name: input.tableName?.trim() || null,
        p_seats: Math.max(1, Number(input.seats) || 4),
        p_sort_order: Number(input.sortOrder ?? 0),
        p_is_active: input.isActive ?? true,
      };

  if (!options?.skipConfigCheck && !isSupabaseConfigured) {
    return {
      ok: false,
      errorCode: 'AUTH_NOT_CONFIGURED',
      message: 'متغيرات اتصال Supabase غير مضبوطة.',
    };
  }

  const keyLock = `${cleanRestaurantId}::${idempotencyKey}`;
  const tableLock = tableId ? `${cleanRestaurantId}::tbl::${tableId}` : null;

  if (inFlightBindKeys.has(keyLock) || (tableLock && inFlightTableKeys.has(tableLock))) {
    return {
      ok: false,
      errorCode: 'DUPLICATE_IN_FLIGHT',
      message: 'يوجد طلب ربط جارٍ حاليًا لنفس العملية. يرجى الانتظار وعدم النقر المتكرر.',
    };
  }

  inFlightBindKeys.add(keyLock);
  if (tableLock) inFlightTableKeys.add(tableLock);

  try {
    const adapter = options?.adapter || defaultRpcAdapter;
    const { data, error } = await adapter.callRpc(
      ATOMIC_BIND_ACTIVATE_RPC_NAME,
      rpcArgs as unknown as Record<string, unknown>,
    );

    if (error) {
      const translated = translateBindRpcError(error);
      return {
        ok: false,
        errorCode: translated.code,
        message: translated.message,
        isAmbiguousNetworkError: translated.isAmbiguousNetworkError,
      };
    }

    const row = unwrapRpcObject(data);
    if (!row) {
      return {
        ok: false,
        errorCode: 'BIND_ACTIVATION_INCOMPLETE',
        message:
          'لم تُرجع الدالة الذرية استجابة مؤكدة لعملية الربط. يمكنك إعادة المحاولة بنفس الطلب للتحقق.',
        isAmbiguousNetworkError: true,
      };
    }

    // في حال أعادت الدالة كائن فشل صريحًا مثل { success: false, error: '...' }
    if (row.success !== true) {
      const serverErrRaw =
        readString(row, ['error_code', 'code', 'error', 'reason', 'message']) || '';
      const known = detectKnownBindErrorCode(serverErrRaw);
      return {
        ok: false,
        errorCode: known || serverErrRaw || 'BIND_ACTIVATION_INCOMPLETE',
        message: known
          ? BIND_RPC_ERROR_MESSAGES[known]
          : serverErrRaw ||
            'لم يؤكد الخادم نجاح عملية الربط والتفعيل (success !== true). لن يُعتبر الحفظ ناجحًا.',
        isAmbiguousNetworkError: !known && !serverErrRaw,
      };
    }

    const returnedTableId = extractStrictUuid(row.table_id);
    const returnedRestaurantId = extractStrictUuid(row.restaurant_id);
    const returnedQrCardId = extractStrictUuid(row.qr_card_id);
    const returnedCardStatus = readString(row, ['card_status'])?.toLowerCase();
    const activatedAt = readString(row, ['activated_at']);
    const returnedIdempotencyKey = readString(row, ['idempotency_key']) || idempotencyKey;

    if (
      !returnedTableId ||
      !returnedRestaurantId ||
      returnedRestaurantId !== cleanRestaurantId.toLowerCase() ||
      !returnedQrCardId ||
      returnedCardStatus !== 'active' ||
      !activatedAt
    ) {
      return {
        ok: false,
        errorCode: 'BIND_ACTIVATION_INCOMPLETE',
        message:
          'لم تتضمن استجابة الخادم كامل بيانات التأكيد المطلوبة (table_id / restaurant_id / qr_card_id / active / activated_at). لن يُعتبر الحفظ ناجحًا.',
        isAmbiguousNetworkError: true,
      };
    }

    return {
      ok: true,
      data: {
        success: true,
        tableId: returnedTableId,
        restaurantId: returnedRestaurantId,
        qrCardId: returnedQrCardId,
        cardStatus: 'active',
        activatedAt,
        idempotencyKey: returnedIdempotencyKey,
      },
    };
  } catch (err) {
    const translated = translateBindRpcError(err);
    return {
      ok: false,
      errorCode: translated.code,
      message: translated.message,
      isAmbiguousNetworkError: translated.isAmbiguousNetworkError,
    };
  } finally {
    inFlightBindKeys.delete(keyLock);
    if (tableLock) inFlightTableKeys.delete(tableLock);
  }
}

export async function fetchRestaurantTables(
  restaurantId: string,
  includeArchived = false,
): Promise<DbServiceResult<TableInfo[]>> {
  if (!isSupabaseConfigured) {
    return { ok: false, errorCode: 'AUTH_NOT_CONFIGURED', message: 'Supabase غير مهيأ.' };
  }

  try {
    const client = requireSupabase();
    let query = client
      .from('restaurant_tables')
      .select(
        'id, restaurant_id, table_number, table_name, seats, qr_card_id, sort_order, is_active, service_status, archived_at',
      )
      .eq('restaurant_id', restaurantId)
      .order('sort_order', { ascending: true });

    if (!includeArchived) {
      query = query.is('archived_at', null);
    }

    const { data, error } = await query;
    if (error) {
      const t = translateSupabaseError(error, 'تعذر تحميل تعريف الطاولات من قاعدة البيانات.');
      return { ok: false, errorCode: t.code, message: t.message };
    }

    const tables = ((data || []) as RestaurantTableRow[]).map((row) => mapTableRow(row));
    return { ok: true, data: tables };
  } catch (err) {
    const t = translateSupabaseError(err, 'تعذر تحميل تعريف الطاولات.');
    return { ok: false, errorCode: t.code, message: t.message };
  }
}

/**
 * إنشاء طاولة بدون بطاقة QR فقط (غير مستخدم حاليًا من واجهة إضافة الطاولة التي تشترط QR).
 * يُمنع منعًا باتًا تمرير qrPayload عبر الإدراج المباشر.
 */
export async function createRestaurantTable(
  restaurantId: string,
  input: TableFormInput,
): Promise<DbServiceResult<TableInfo>> {
  if (input.qrPayload) {
    return {
      ok: false,
      errorCode: 'UNSAFE_QR_BIND_BLOCKED',
      message:
        'لا يُسمح بربط بطاقة QR عبر الإدراج المباشر للطاولة. يجب استخدام RPC الذرية فقط.',
    };
  }

  try {
    const client = requireSupabase();
    const payload: RestaurantTableInsert = {
      restaurant_id: restaurantId,
      table_number: input.tableNumber.trim(),
      table_name: input.tableName.trim() || null,
      seats: Math.max(1, Number(input.seats ?? 4)),
      qr_card_id: null,
      sort_order: Number(input.sortOrder ?? 0),
      is_active: input.isActive ?? true,
    };

    const { data, error } = await client
      .from('restaurant_tables')
      .insert(payload)
      .select(
        'id, restaurant_id, table_number, table_name, seats, qr_card_id, sort_order, is_active, service_status, archived_at',
      )
      .single<RestaurantTableRow>();

    if (error) {
      const t = translateSupabaseError(error, 'تعذر إضافة الطاولة في قاعدة البيانات.');
      return { ok: false, errorCode: t.code, message: t.message };
    }

    return { ok: true, data: mapTableRow(data) };
  } catch (err) {
    const t = translateSupabaseError(err, 'تعذر إضافة الطاولة.');
    return { ok: false, errorCode: t.code, message: t.message };
  }
}

/**
 * تحديث البيانات الوصفية للطاولة فقط (رقم/اسم/مقاعد/ترتيب/نشاط).
 * لا يُعدّل qr_card_id إطلاقًا عبر هذا المسار لمنع فك الارتباط أو الاستبدال.
 */
export async function updateRestaurantTable(
  restaurantId: string,
  tableId: string,
  input: Pick<TableFormInput, 'tableNumber' | 'tableName' | 'seats' | 'sortOrder' | 'isActive'>,
  existingStatus: TableInfo['status'] = 'available',
): Promise<DbServiceResult<TableInfo>> {
  if (!isValidUuid(tableId)) {
    return {
      ok: false,
      errorCode: 'INVALID_UUID',
      message: 'معرّف الطاولة غير صالح.',
    };
  }

  try {
    const client = requireSupabase();
    const patch: RestaurantTableUpdate = {};
    if (input.tableNumber !== undefined) patch.table_number = input.tableNumber.trim();
    if (input.tableName !== undefined) patch.table_name = input.tableName.trim() || null;
    if (input.seats !== undefined) patch.seats = Math.max(1, Number(input.seats));
    if (input.sortOrder !== undefined) patch.sort_order = Number(input.sortOrder);
    if (input.isActive !== undefined) patch.is_active = input.isActive;

    const { data, error } = await client
      .from('restaurant_tables')
      .update(patch)
      .eq('id', tableId)
      .eq('restaurant_id', restaurantId)
      .select(
        'id, restaurant_id, table_number, table_name, seats, qr_card_id, sort_order, is_active, service_status, archived_at',
      )
      .single<RestaurantTableRow>();

    if (error) {
      const t = translateSupabaseError(error, 'تعذر تحديث بيانات الطاولة.');
      return { ok: false, errorCode: t.code, message: t.message };
    }

    return { ok: true, data: mapTableRow(data, existingStatus) };
  } catch (err) {
    const t = translateSupabaseError(err, 'تعذر تحديث بيانات الطاولة.');
    return { ok: false, errorCode: t.code, message: t.message };
  }
}

export async function setTableArchivedState(
  restaurantId: string,
  tableId: string,
  archived: boolean,
  existingStatus: TableInfo['status'] = 'available',
): Promise<DbServiceResult<TableInfo>> {
  try {
    const client = requireSupabase();
    const patch: RestaurantTableUpdate = archived
      ? { is_active: false, archived_at: new Date().toISOString() }
      : { is_active: true, archived_at: null };

    const { data, error } = await client
      .from('restaurant_tables')
      .update(patch)
      .eq('id', tableId)
      .eq('restaurant_id', restaurantId)
      .select(
        'id, restaurant_id, table_number, table_name, seats, qr_card_id, sort_order, is_active, service_status, archived_at',
      )
      .single<RestaurantTableRow>();

    if (error) {
      const t = translateSupabaseError(
        error,
        archived ? 'تعذر أرشفة الطاولة.' : 'تعذر إعادة تفعيل الطاولة.',
      );
      return { ok: false, errorCode: t.code, message: t.message };
    }

    return { ok: true, data: mapTableRow(data, existingStatus) };
  } catch (err) {
    const t = translateSupabaseError(err, 'تعذر تحديث حالة أرشفة الطاولة.');
    return { ok: false, errorCode: t.code, message: t.message };
  }
}

export const SET_TABLE_SERVICE_STATUS_RPC_NAME = 'set_restaurant_table_service_status_v1';

/**
 * يفتح أو يغلق الطاولة لاستقبال العملاء (service_status) عبر RPC الخادم.
 * يحافظ على الفصل التام بين:
 * - is_active: تفعيل سجل الطاولة.
 * - service_status: فتح/إغلاق الطاولة لاستقبال العملاء.
 * - session.status: حالة جلسة الفاتورة.
 */
export async function setRestaurantTableServiceStatus(
  tableId: string,
  serviceStatus: 'open' | 'closed',
  options?: {
    adapter?: TableQrRpcAdapter;
    skipConfigCheck?: boolean;
  },
): Promise<DbServiceResult<{ tableId: string; serviceStatus: 'open' | 'closed' }>> {
  const cleanTableId = tableId.trim();
  if (!isValidUuid(cleanTableId)) {
    return {
      ok: false,
      errorCode: 'INVALID_UUID',
      message: 'معرّف الطاولة غير صالح.',
    };
  }

  if (serviceStatus !== 'open' && serviceStatus !== 'closed') {
    return {
      ok: false,
      errorCode: 'VALIDATION_ERROR',
      message: 'حالة خدمة الطاولة غير صالحة (المسموح: open أو closed).',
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
    const { data, error } = await adapter.callRpc(SET_TABLE_SERVICE_STATUS_RPC_NAME, {
      p_table_id: cleanTableId,
      p_status: serviceStatus,
    });

    if (error) {
      const t = translateSupabaseError(
        error,
        serviceStatus === 'open'
          ? 'تعذر فتح الطاولة لاستقبال العملاء.'
          : 'تعذر إغلاق الطاولة.',
      );
      return { ok: false, errorCode: t.code, message: t.message };
    }

    const row = unwrapRpcObject(data);
    if (row && row.success === false) {
      const serverMsg = readString(row, ['message', 'error', 'reason']);
      return {
        ok: false,
        errorCode: serverMsg || 'SERVICE_STATUS_REJECTED',
        message: serverMsg || 'رفض الخادم تغيير حالة فتح/إغلاق الطاولة.',
      };
    }

    const confirmed = row
      ? readString(row, ['service_status', 'status'])?.toLowerCase()
      : typeof data === 'string'
        ? data.trim().toLowerCase()
        : null;
    const finalStatus: 'open' | 'closed' =
      confirmed === 'open' || confirmed === 'closed' ? confirmed : serviceStatus;

    return {
      ok: true,
      data: {
        tableId: cleanTableId,
        serviceStatus: finalStatus,
      },
    };
  } catch (err) {
    const t = translateSupabaseError(err, 'تعذر تحديث حالة فتح الطاولة.');
    return { ok: false, errorCode: t.code, message: t.message };
  }
}
