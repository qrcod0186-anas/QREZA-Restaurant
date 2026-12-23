import { createClient } from '@supabase/supabase-js';
import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * عميل Supabase الآمن للواجهة الأمامية:
 * - يقرأ القيم فقط من VITE_SUPABASE_URL و VITE_SUPABASE_ANON_KEY.
 * - يمنع تمامًا استخدام أي مفتاح سري (service_role / sb_secret_).
 * - لا يحتوي على أي قيم اتصال ثابتة أو بديلة.
 */

const rawUrl =
  typeof import.meta !== 'undefined' && typeof import.meta.env?.VITE_SUPABASE_URL === 'string'
    ? import.meta.env.VITE_SUPABASE_URL.trim()
    : '';

const rawAnonKey =
  typeof import.meta !== 'undefined' &&
  typeof import.meta.env?.VITE_SUPABASE_ANON_KEY === 'string'
    ? import.meta.env.VITE_SUPABASE_ANON_KEY.trim()
    : '';

function isValidSupabaseUrl(url: string): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
  } catch {
    return false;
  }
}

function isDisallowedSecretKey(key: string): boolean {
  if (!key) return false;
  if (key.startsWith('sb_secret_')) return true;
  // فحص آمن لدور JWT إن كان المفتاح بصيغة JWT دون طباعة أو تخزين القيمة
  const parts = key.split('.');
  if (parts.length === 3 && typeof atob === 'function') {
    try {
      const payloadJson = atob(parts[1].replace(/-/g, '+').replace(/_/g, '/'));
      const payload = JSON.parse(payloadJson) as { role?: string };
      if (payload.role === 'service_role') return true;
    } catch {
      // ليست صيغة JWT تقليدية (مثل مفتاح publishable الجديد)
    }
  }
  return false;
}

let configError: string | null = null;

if (!rawUrl || !rawAnonKey) {
  configError =
    'لم يتم ضبط متغيرات الاتصال بقاعدة البيانات (VITE_SUPABASE_URL و VITE_SUPABASE_ANON_KEY) بعد.';
} else if (!isValidSupabaseUrl(rawUrl)) {
  configError = 'قيمة VITE_SUPABASE_URL غير صالحة.';
} else if (isDisallowedSecretKey(rawAnonKey)) {
  configError =
    'تم رفض مفتاح الاتصال: يُمنع استخدام مفتاح service_role أو أي مفتاح سري في الواجهة الأمامية.';
}

export const isSupabaseConfigured: boolean = configError === null;

export function getSupabaseConfigError(): string | null {
  return configError;
}

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(rawUrl, rawAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null;

export function requireSupabase(): SupabaseClient {
  if (!supabase) {
    throw new Error(
      configError ||
        'عميل Supabase غير مهيأ. تأكد من ضبط VITE_SUPABASE_URL و VITE_SUPABASE_ANON_KEY.',
    );
  }
  return supabase;
}
