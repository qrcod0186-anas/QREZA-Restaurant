import { isSupabaseConfigured, requireSupabase } from '../lib/supabaseClient';
import type { TableInfo } from '../types/admin';
import type {
  RestaurantTableInsert,
  RestaurantTableRow,
  RestaurantTableUpdate,
} from '../types/database';
import { mapTableRow } from '../types/database';
import { translateSupabaseError } from './supabaseErrors';
import type { DbServiceResult } from './supabaseErrors';

/**
 * خدمة تعريف الطاولات وربط كروت QR عبر جدول restaurant_tables فقط.
 * - لا تُخزن أي حالة تشغيلية (فاتورة/إشغال/دفعات) في قاعدة البيانات هنا.
 * - يُترك التحقق النهائي من صلاحية كارت QR وربطه بخدمة 'restaurant' لقيود وTriggers قاعدة البيانات.
 */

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

export interface TableFormInput {
  tableNumber: string;
  tableName: string;
  seats: number;
  qrCardId?: string | null;
  sortOrder?: number;
  isActive?: boolean;
}

export async function createRestaurantTable(
  restaurantId: string,
  input: TableFormInput,
): Promise<DbServiceResult<TableInfo>> {
  try {
    const client = requireSupabase();
    const payload: RestaurantTableInsert = {
      restaurant_id: restaurantId,
      table_number: input.tableNumber.trim(),
      table_name: input.tableName.trim() || null,
      seats: Math.max(1, Number(input.seats ?? 4)),
      qr_card_id: input.qrCardId?.trim() || null,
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

export async function updateRestaurantTable(
  restaurantId: string,
  tableId: string,
  input: Partial<TableFormInput>,
  existingStatus: TableInfo['status'] = 'available',
): Promise<DbServiceResult<TableInfo>> {
  try {
    const client = requireSupabase();
    const patch: RestaurantTableUpdate = {};
    if (input.tableNumber !== undefined) patch.table_number = input.tableNumber.trim();
    if (input.tableName !== undefined) patch.table_name = input.tableName.trim() || null;
    if (input.seats !== undefined) patch.seats = Math.max(1, Number(input.seats));
    if (input.qrCardId !== undefined) patch.qr_card_id = input.qrCardId?.trim() || null;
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
      const t = translateSupabaseError(error, 'تعذر تحديث بيانات الطاولة أو ربط كارت QR.');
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
