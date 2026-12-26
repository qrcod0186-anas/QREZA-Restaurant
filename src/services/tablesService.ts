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
 * اسم دالة التحقق المركزي الموجودة في قاعدة البيانات (تتحقق فقط ولا تنفذ الربط أو التفعيل).
 */
export const VALIDATE_QR_SCAN_RPC_NAME = 'validate_restaurant_table_qr_scan';

/**
 * اسم دالة الربط والتفعيل الذرية من جهة الخادم.
 * القيمة null صراحةً لأن العملية الذرية غير مؤكدة/غير مهيأة في هذا المستودع بعد.
 * يُمنع استبدالها بتحديثين منفصلين من الواجهة (INSERT على restaurant_tables ثم UPDATE على البطاقة).
 *
 * العقد المطلوب من دالة الخادم الذرية المستقبلية (Atomic RPC Contract):
 *   المدخلات:
 *     - p_restaurant_id uuid
 *     - p_table_id uuid NULL          (عند استبدال/تغيير بطاقة طاولة قائمة بمسار مصرح به)
 *     - p_table_number text
 *     - p_table_name text NULL
 *     - p_seats integer
 *     - p_sort_order integer
 *     - p_is_active boolean
 *     - p_qr_payload text             (النص الخام الذي يمرر للتحقق المركزي داخل المعاملة)
 *     - p_qr_card_id uuid             (المعرّف الحقيقي الناتج عن التحقق المركزي)
 *     - p_idempotency_key text        (مفتاح منع التكرار عند إعادة المحاولة أو النقر المزدوج)
 *   السلوك الذري داخل معاملة PostgreSQL واحدة:
 *     1. التحقق من auth.uid() وملكية/صلاحية المطعم.
 *     2. التحقق من idempotency_key وإرجاع النتيجة السابقة إن نُفذت مسبقًا.
 *     3. إعادة التحقق المركزي داخل نفس المعاملة مع قفل صف البطاقة (FOR UPDATE):
 *        - موجودة، تابعة لخدمة 'restaurant'، حالتها تسمح بالربط، وغير مرتبطة بأي طاولة.
 *     4. إنشاء/تحديث سجل restaurant_tables وربط qr_card_id.
 *     5. تحديث حالة البطاقة إلى 'active' وتسجيل activated_at = now() (دون أي حالة جديدة مثل linked/assigned).
 *     6. إرجاع { table: RestaurantTableRow, card_id: uuid, card_status: 'active', activated_at: timestamptz }.
 */
export const ATOMIC_BIND_ACTIVATE_RPC_NAME: string | null = null;

export interface QrScanValidationResult {
  cardId: string;
  serviceCode: 'restaurant';
  status: string;
  isBound: boolean;
  boundTableId: string | null;
}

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

const DISALLOWED_CARD_STATUSES = new Set([
  'active',
  'revoked',
  'suspended',
  'disabled',
  'blocked',
  'lost',
  'stolen',
  'expired',
  'replaced',
  'cancelled',
  'deleted',
]);

const ALLOWED_BINDABLE_STATUSES = new Set([
  'issued',
  'available',
  'unassigned',
  'inactive',
  'pending',
  'pending_activation',
  'ready',
  'new',
  'printed',
]);

const SERVICE_REJECT_MESSAGES: Record<string, string> = {
  car: 'هذه البطاقة مخصصة لخدمة السيارات ولا يمكن ربطها بطاولة مطعم.',
  vehicle: 'هذه البطاقة مخصصة لخدمة السيارات ولا يمكن ربطها بطاولة مطعم.',
  personal: 'هذه البطاقة شخصية ولا يمكن ربطها بطاولة مطعم.',
  identity: 'هذه البطاقة شخصية ولا يمكن ربطها بطاولة مطعم.',
  profile: 'هذه البطاقة شخصية ولا يمكن ربطها بطاولة مطعم.',
  vcard: 'هذه البطاقة شخصية ولا يمكن ربطها بطاولة مطعم.',
};

function unwrapRpcRow(data: unknown): Record<string, unknown> | null {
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

function readBoolean(obj: Record<string, unknown>, keys: string[]): boolean | null {
  for (const key of keys) {
    const val = obj[key];
    if (typeof val === 'boolean') return val;
  }
  return null;
}

/**
 * يستدعي دالة التحقق المركزية validate_restaurant_table_qr_scan(p_qr_payload)
 * ويستخرج UUID الحقيقي للبطاقة من نتيجة الخادم الموثوقة فقط.
 *
 * تنبيه: هذه الدالة للتحقق فقط ولا تنفذ ربط الطاولة أو تفعيل البطاقة.
 */
export async function validateRestaurantTableQrScan(
  rawQrPayload: string,
  options?: {
    adapter?: TableQrRpcAdapter;
    skipConfigCheck?: boolean;
  },
): Promise<DbServiceResult<QrScanValidationResult>> {
  const parsed = parseScannedQrPayload(rawQrPayload);
  if (!parsed.ok || !parsed.rawPayload) {
    return {
      ok: false,
      errorCode: 'INVALID_QR_PAYLOAD',
      message: parsed.error || 'محتوى كود QR غير صالح.',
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
    const { data, error } = await adapter.callRpc(VALIDATE_QR_SCAN_RPC_NAME, {
      p_qr_payload: parsed.rawPayload,
    });

    if (error) {
      const t = translateSupabaseError(
        error,
        'تعذر التحقق المركزي من بطاقة QR في قاعدة البيانات.',
      );
      return { ok: false, errorCode: t.code, message: t.message };
    }

    const row = unwrapRpcRow(data);
    if (!row) {
      return {
        ok: false,
        errorCode: 'QR_NOT_FOUND',
        message: 'لم يتم العثور على بطاقة QR مطابقة لهذا الكود.',
      };
    }

    // رفض صريح من الخادم إن عاد valid/is_valid/ok/can_bind = false
    const isValidFlag = readBoolean(row, ['is_valid', 'valid', 'ok']);
    const canBindFlag = readBoolean(row, ['can_bind', 'is_bindable', 'bindable']);
    const serverMessage = readString(row, ['message', 'error_message', 'reason', 'error']);

    if (isValidFlag === false) {
      return {
        ok: false,
        errorCode: 'QR_VALIDATION_REJECTED',
        message: serverMessage || 'رفض الخادم بطاقة QR هذه باعتبارها غير صالحة للربط.',
      };
    }

    // التحقق من تبعية البطاقة لخدمة 'restaurant' فقط (إغلاق آمن عند الغياب أو الاختلاف)
    const serviceCodeRaw = readString(row, ['service_code', 'service', 'card_service']);
    const serviceCode = serviceCodeRaw ? serviceCodeRaw.toLowerCase() : '';
    if (!serviceCode) {
      return {
        ok: false,
        errorCode: 'QR_SERVICE_UNKNOWN',
        message: 'لم تُحدّد نتيجة التحقق المركزي نوع خدمة البطاقة؛ تم رفض الربط حفاظًا على الأمان.',
      };
    }
    if (serviceCode !== 'restaurant') {
      return {
        ok: false,
        errorCode: 'QR_WRONG_SERVICE',
        message:
          SERVICE_REJECT_MESSAGES[serviceCode] ||
          `هذه البطاقة تابعة لخدمة أخرى (${serviceCode}) وليست لخدمة المطاعم (restaurant).`,
      };
    }

    // استخراج UUID الحقيقي للبطاقة من الخادم فقط (يرفض أي token خام بما فيه 64 خانة Hex)
    const cardId = extractStrictUuid(row.card_id ?? row.qr_card_id ?? row.id);
    if (!cardId) {
      return {
        ok: false,
        errorCode: 'INVALID_SERVER_CARD_UUID',
        message:
          'لم يُرجع التحقق المركزي معرّف بطاقة (UUID) صالحًا. تم إيقاف الربط لمنع خطأ قاعدة البيانات.',
      };
    }

    // التحقق من عدم ارتباط البطاقة مسبقًا بأي طاولة
    const boundTableId = readString(row, ['bound_table_id', 'linked_table_id', 'table_id']);
    const isAlreadyBoundFlag = readBoolean(row, [
      'is_already_bound',
      'already_bound',
      'is_linked',
      'already_linked',
      'is_assigned',
    ]);
    const isBound = Boolean(boundTableId) || isAlreadyBoundFlag === true;

    if (isBound) {
      return {
        ok: false,
        errorCode: 'QR_ALREADY_BOUND',
        message:
          serverMessage ||
          'هذه البطاقة مرتبطة مسبقًا بطاولة أخرى ولا يمكن ربط البطاقة نفسها بطاولتين.',
      };
    }

    // التحقق من أن حالة البطاقة تسمح بالربط
    const statusRaw = readString(row, ['card_status', 'status']);
    const status = statusRaw ? statusRaw.toLowerCase() : '';

    if (canBindFlag === false) {
      return {
        ok: false,
        errorCode: 'QR_STATUS_NOT_BINDABLE',
        message:
          serverMessage || 'حالة بطاقة QR لا تسمح بربطها بطاولة في الوقت الحالي.',
      };
    }

    if (status && DISALLOWED_CARD_STATUSES.has(status) && canBindFlag !== true) {
      const msg =
        status === 'active'
          ? 'هذه البطاقة مفعّلة مسبقًا ولا يمكن إعادة ربطها عبر إضافة طاولة جديدة.'
          : serverMessage || `حالة بطاقة QR الحالية (${status}) لا تسمح بالربط.`;
      return {
        ok: false,
        errorCode: 'QR_STATUS_NOT_BINDABLE',
        message: msg,
      };
    }

    if (!status && canBindFlag !== true) {
      return {
        ok: false,
        errorCode: 'QR_STATUS_UNKNOWN',
        message:
          'لم تُرجع نتيجة التحقق المركزي حالة البطاقة؛ تم إيقاف الربط حفاظًا على الأمان.',
      };
    }

    if (status && !ALLOWED_BINDABLE_STATUSES.has(status) && canBindFlag !== true) {
      return {
        ok: false,
        errorCode: 'QR_STATUS_NOT_BINDABLE',
        message:
          serverMessage || `حالة بطاقة QR غير معتمدة للربط (${status}).`,
      };
    }

    return {
      ok: true,
      data: {
        cardId,
        serviceCode: 'restaurant',
        status: status || 'available',
        isBound: false,
        boundTableId: null,
      },
    };
  } catch (err) {
    const t = translateSupabaseError(
      err,
      'تعذر إتمام التحقق المركزي من بطاقة QR.',
    );
    return { ok: false, errorCode: t.code, message: t.message };
  }
}

export interface TableFormInput {
  tableNumber: string;
  tableName: string;
  seats: number;
  sortOrder?: number;
  isActive?: boolean;
  /** تُمرَّر فقط عند الربط الأول أو التغيير عبر المسار الذري */
  qrPayload?: string | null;
  /** UUID موثّق ناتج عن validateRestaurantTableQrScan فقط */
  validatedCardId?: string | null;
  /** مفتاح منع التكرار للعملية الذرية */
  idempotencyKey?: string | null;
}

export interface BindAndActivateTableInput {
  editingTableId?: string | null;
  tableNumber: string;
  tableName: string;
  seats: number;
  sortOrder?: number;
  isActive?: boolean;
  qrPayload: string;
  validatedCardId: string;
  idempotencyKey: string;
  existingTables?: TableInfo[];
}

export interface BindAndActivateTableResult {
  table: TableInfo;
  cardId: string;
  cardStatus: 'active';
  activatedAt: string;
  duplicate?: boolean;
}

const inFlightBindKeys = new Set<string>();
const inFlightCardKeys = new Set<string>();

/** للاستخدام في الاختبارات فقط لتفريغ أقفال التشغيل المتزامن إن لزم */
export function _clearInFlightBindLocksForTests(): void {
  inFlightBindKeys.clear();
  inFlightCardKeys.clear();
}

/**
 * ينفّذ ربط البطاقة بالطاولة وتفعيل البطاقة (active + activated_at)
 * عبر عملية خادم ذرية واحدة فقط (RPC).
 *
 * لا يُسمح إطلاقًا بتحويلها إلى عمليتي INSERT/UPDATE منفصلتين من الواجهة.
 * إذا لم تكن دالة الخادم الذرية متاحة، يُوقف الحفظ ويعيد خطأً صريحًا.
 */
export async function bindAndActivateRestaurantTableCard(
  restaurantId: string,
  input: BindAndActivateTableInput,
  options?: {
    adapter?: TableQrRpcAdapter;
    atomicBindRpcName?: string | null;
    skipConfigCheck?: boolean;
  },
): Promise<DbServiceResult<BindAndActivateTableResult>> {
  const tableNumber = input.tableNumber.trim();
  if (!tableNumber) {
    return { ok: false, errorCode: 'VALIDATION_ERROR', message: 'يرجى إدخال رقم الطاولة.' };
  }

  const cardId = extractStrictUuid(input.validatedCardId);
  if (!cardId) {
    return {
      ok: false,
      errorCode: 'INVALID_UUID',
      message:
        'معرّف بطاقة QR غير صالح (ليس UUID حقيقيًا ناتجًا عن التحقق المركزي). لا يمكن تمرير الرمز الخام إلى قاعدة البيانات.',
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

  // فحص إضافي في الواجهة لمنع ربط نفس البطاقة بطاولتين ضمن بيانات المطعم الحالية
  if (Array.isArray(input.existingTables)) {
    const conflict = input.existingTables.find(
      (t) =>
        t.id !== input.editingTableId &&
        typeof t.qrCardId === 'string' &&
        t.qrCardId.trim().toLowerCase() === cardId,
    );
    if (conflict) {
      return {
        ok: false,
        errorCode: 'QR_ALREADY_BOUND',
        message: `هذه البطاقة مرتبطة بالفعل بالطاولة رقم ${conflict.number} ولا يمكن ربطها بطاولتين.`,
      };
    }
  }

  const rpcName =
    options?.atomicBindRpcName !== undefined
      ? options.atomicBindRpcName
      : ATOMIC_BIND_ACTIVATE_RPC_NAME;

  if (!rpcName) {
    return {
      ok: false,
      errorCode: 'ATOMIC_BIND_RPC_UNAVAILABLE',
      message:
        'عملية الربط والتفعيل الذرية غير متاحة حاليًا من جهة الخادم. تم إيقاف الحفظ لمنع ربط غير آمن أو تفعيل غير مكتمل للبطاقة.',
    };
  }

  if (!options?.skipConfigCheck && !isSupabaseConfigured) {
    return {
      ok: false,
      errorCode: 'AUTH_NOT_CONFIGURED',
      message: 'متغيرات اتصال Supabase غير مضبوطة.',
    };
  }

  const keyLock = `${restaurantId}::${idempotencyKey}`;
  const cardLock = `${restaurantId}::${cardId}`;
  if (inFlightBindKeys.has(keyLock) || inFlightCardKeys.has(cardLock)) {
    return {
      ok: false,
      errorCode: 'DUPLICATE_IN_FLIGHT',
      message: 'يوجد طلب ربط جارٍ حاليًا لنفس الطاولة أو البطاقة. يرجى الانتظار وعدم النقر المتكرر.',
    };
  }

  inFlightBindKeys.add(keyLock);
  inFlightCardKeys.add(cardLock);

  try {
    const adapter = options?.adapter || defaultRpcAdapter;
    const { data, error } = await adapter.callRpc(rpcName, {
      p_restaurant_id: restaurantId,
      p_table_id: input.editingTableId || null,
      p_table_number: tableNumber,
      p_table_name: input.tableName.trim() || `طاولة ${tableNumber}`,
      p_seats: Math.max(1, Number(input.seats ?? 4)),
      p_sort_order: Number(input.sortOrder ?? 0),
      p_is_active: input.isActive ?? true,
      p_qr_payload: input.qrPayload.trim(),
      p_qr_card_id: cardId,
      p_idempotency_key: idempotencyKey,
    });

    if (error) {
      const t = translateSupabaseError(
        error,
        'فشلت عملية ربط الطاولة وتفعيل بطاقة QR من جهة الخادم.',
      );
      return { ok: false, errorCode: t.code, message: t.message };
    }

    const row = unwrapRpcRow(data);
    if (!row) {
      return {
        ok: false,
        errorCode: 'BIND_ACTIVATION_INCOMPLETE',
        message: 'لم يؤكد الخادم اكتمال عملية الربط والتفعيل.',
      };
    }

    const tablePayload =
      row.table && typeof row.table === 'object'
        ? (row.table as RestaurantTableRow)
        : (row as unknown as RestaurantTableRow);

    const returnedCardId = extractStrictUuid(
      row.card_id ?? row.qr_card_id ?? tablePayload.qr_card_id,
    );
    const returnedStatus = readString(row, ['card_status', 'status'])?.toLowerCase();
    const activatedAt = readString(row, ['activated_at']);

    // لا يُعد النجاح مكتملًا إلا بتأكيد الربط + status = 'active' + activated_at معًا
    if (
      !tablePayload.id ||
      returnedCardId !== cardId ||
      returnedStatus !== 'active' ||
      !activatedAt
    ) {
      return {
        ok: false,
        errorCode: 'BIND_ACTIVATION_INCOMPLETE',
        message:
          'لم يؤكد الخادم اكتمال الربط وتفعيل البطاقة (active / activated_at) معًا. لن يُعتبر الحفظ ناجحًا.',
      };
    }

    return {
      ok: true,
      data: {
        table: mapTableRow(tablePayload),
        cardId: returnedCardId,
        cardStatus: 'active',
        activatedAt,
        duplicate: Boolean(row.duplicate),
      },
    };
  } catch (err) {
    const t = translateSupabaseError(
      err,
      'فشلت عملية ربط الطاولة وتفعيل بطاقة QR.',
    );
    return { ok: false, errorCode: t.code, message: t.message };
  } finally {
    inFlightBindKeys.delete(keyLock);
    inFlightCardKeys.delete(cardLock);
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
        'id, restaurant_id, table_number, table_name, seats, qr_card_id, sort_order, is_active, archived_at',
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
 * إنشاء طاولة بدون بطاقة QR فقط.
 * يُمنع تمرير qr_card_id عبر الإدراج المباشر لتفادي تجاوز التحقق المركزي والتفعيل الذري.
 */
export async function createRestaurantTable(
  restaurantId: string,
  input: TableFormInput,
): Promise<DbServiceResult<TableInfo>> {
  if (input.validatedCardId || input.qrPayload) {
    return {
      ok: false,
      errorCode: 'UNSAFE_QR_BIND_BLOCKED',
      message:
        'لا يُسمح بربط بطاقة QR عبر الإدراج المباشر للطاولة. يجب استخدام مسار التحقق المركزي والربط الذري فقط.',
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
        'id, restaurant_id, table_number, table_name, seats, qr_card_id, sort_order, is_active, archived_at',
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
 * لا يُعدّل qr_card_id إطلاقًا عبر هذا المسار لمنع فك الارتباط أو الاستبدال غير المصرح به.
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
        'id, restaurant_id, table_number, table_name, seats, qr_card_id, sort_order, is_active, archived_at',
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
        'id, restaurant_id, table_number, table_name, seats, qr_card_id, sort_order, is_active, archived_at',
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
