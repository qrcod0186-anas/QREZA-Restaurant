import { isSupabaseConfigured, requireSupabase } from '../lib/supabaseClient';
import type {
  RestaurantInsert,
  RestaurantRow,
  ServiceRow,
} from '../types/database';
import { mapRestaurantRowToAccount } from '../types/database';
import type { RestaurantAccountSummary } from '../types/auth';
import { translateSupabaseError } from './supabaseErrors';
import type { DbServiceResult } from './supabaseErrors';

export const RESTAURANT_SERVICE_CODE = 'restaurant';

/**
 * يجلب service_id الحقيقي للخدمة ذات service_code = 'restaurant'
 * دون استخدام أي UUID ثابت داخل الكود.
 */
export async function getRestaurantServiceId(): Promise<DbServiceResult<string>> {
  if (!isSupabaseConfigured) {
    return {
      ok: false,
      errorCode: 'AUTH_NOT_CONFIGURED',
      message: 'متغيرات اتصال Supabase غير مضبوطة.',
    };
  }

  try {
    const client = requireSupabase();
    const { data, error } = await client
      .from('services')
      .select('id, service_code')
      .eq('service_code', RESTAURANT_SERVICE_CODE)
      .maybeSingle<ServiceRow>();

    if (error) {
      const t = translateSupabaseError(error, 'تعذر التحقق من خدمة المطاعم في قاعدة البيانات.');
      return { ok: false, errorCode: t.code, message: t.message };
    }

    if (!data?.id) {
      return {
        ok: false,
        errorCode: 'SERVICE_NOT_FOUND',
        message: `لم يتم العثور على الخدمة (${RESTAURANT_SERVICE_CODE}) في جدول services.`,
      };
    }

    return { ok: true, data: data.id };
  } catch (err) {
    const t = translateSupabaseError(err, 'تعذر التحقق من خدمة المطاعم في قاعدة البيانات.');
    return { ok: false, errorCode: t.code, message: t.message };
  }
}

/**
 * يجلب سجل المطعم المرتبط بالمستخدم المصادق عليه فقط (owner_user_id = user.id).
 * لا يستخدم أي معرّف مطعم ثابت.
 */
export async function fetchRestaurantForUser(
  userId: string,
  ownerNameFromAuthMetadata?: string | null,
  fallbackEmail?: string | null,
): Promise<DbServiceResult<RestaurantAccountSummary | null>> {
  if (!isSupabaseConfigured) {
    return {
      ok: false,
      errorCode: 'AUTH_NOT_CONFIGURED',
      message: 'متغيرات اتصال Supabase غير مضبوطة.',
    };
  }

  if (!userId || !userId.trim()) {
    return { ok: true, data: null };
  }

  try {
    const client = requireSupabase();
    const { data, error } = await client
      .from('restaurants')
      .select(
        'id, owner_user_id, service_id, restaurant_name, legal_name, description, phone, email, address, logo_url, banner_url, registration_status, admin_notes, approved_by, approved_at',
      )
      .eq('owner_user_id', userId)
      .maybeSingle<RestaurantRow>();

    if (error) {
      const t = translateSupabaseError(error, 'تعذر تحميل بيانات المطعم من قاعدة البيانات.');
      return { ok: false, errorCode: t.code, message: t.message };
    }

    if (!data) {
      return { ok: true, data: null };
    }

    return {
      ok: true,
      data: mapRestaurantRowToAccount(data, ownerNameFromAuthMetadata, fallbackEmail),
    };
  } catch (err) {
    const t = translateSupabaseError(err, 'تعذر تحميل بيانات المطعم من قاعدة البيانات.');
    return { ok: false, errorCode: t.code, message: t.message };
  }
}

export interface CreateRestaurantRecordInput {
  ownerUserId: string;
  restaurantName: string;
  phone: string;
  email: string;
  address: string;
  legalName?: string;
  description?: string;
  ownerNameFromAuthMetadata?: string | null;
}

/**
 * يُنشئ سجل مطعم جديد بحالة registration_status = 'pending' فقط.
 * لا يرسل عمود owner_name لعدم وجوده في جدول restaurants (يُحفظ في user_metadata بـ Supabase Auth).
 */
export function buildRestaurantInsertPayload(
  input: CreateRestaurantRecordInput,
  serviceId: string,
): RestaurantInsert {
  return {
    owner_user_id: input.ownerUserId,
    service_id: serviceId,
    restaurant_name: input.restaurantName.trim(),
    legal_name: input.legalName?.trim() || null,
    description: input.description?.trim() || null,
    phone: input.phone.trim(),
    email: input.email.trim().toLowerCase(),
    address: input.address.trim(),
    registration_status: 'pending',
  };
}

export async function createRestaurantRecord(
  input: CreateRestaurantRecordInput,
): Promise<DbServiceResult<RestaurantAccountSummary>> {
  const serviceRes = await getRestaurantServiceId();
  if (!serviceRes.ok || !serviceRes.data) {
    return {
      ok: false,
      errorCode: serviceRes.errorCode || 'SERVICE_NOT_FOUND',
      message: serviceRes.message || 'تعذر تحديد معرّف خدمة المطعم.',
    };
  }

  try {
    const client = requireSupabase();
    const payload = buildRestaurantInsertPayload(input, serviceRes.data);

    const { data, error } = await client
      .from('restaurants')
      .insert(payload)
      .select(
        'id, owner_user_id, service_id, restaurant_name, legal_name, description, phone, email, address, logo_url, banner_url, registration_status, admin_notes, approved_by, approved_at',
      )
      .single<RestaurantRow>();

    if (error) {
      const t = translateSupabaseError(error, 'تعذر حفظ سجل المطعم في قاعدة البيانات.');
      return { ok: false, errorCode: t.code, message: t.message };
    }

    return {
      ok: true,
      data: mapRestaurantRowToAccount(
        data,
        input.ownerNameFromAuthMetadata,
        input.email,
      ),
    };
  } catch (err) {
    const t = translateSupabaseError(err, 'تعذر حفظ سجل المطعم في قاعدة البيانات.');
    return { ok: false, errorCode: t.code, message: t.message };
  }
}
