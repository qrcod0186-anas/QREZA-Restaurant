export interface DbServiceResult<T = void> {
  ok: boolean;
  data?: T;
  errorCode?: string;
  message?: string;
}

interface SupabaseLikeError {
  code?: string;
  message?: string;
  details?: string | null;
  hint?: string | null;
  status?: number;
}

export function translateSupabaseError(
  error: unknown,
  fallbackMessage = 'تعذر إتمام العملية مع قاعدة البيانات.',
): { code: string; message: string } {
  const err = (error || {}) as SupabaseLikeError;
  const code = err.code || '';
  const raw = `${err.message || ''} ${err.details || ''}`.toLowerCase();

  if (code === '42501' || raw.includes('row-level security') || raw.includes('permission denied')) {
    return {
      code: 'RLS_DENIED',
      message:
        'تم رفض العملية بواسطة سياسات الأمان (RLS). تأكد من تسجيل الدخول بحساب مالك المطعم المعتمد.',
    };
  }

  if (code === '23505' || raw.includes('duplicate key') || raw.includes('unique constraint')) {
    if (raw.includes('qr_card_id')) {
      return {
        code: 'CONFLICT',
        message: 'كارت QR هذا مرتبط بطاولة أو خدمة أخرى بالفعل. يرجى اختيار كارت QR غير مستخدم.',
      };
    }
    if (raw.includes('table_number')) {
      return {
        code: 'CONFLICT',
        message: 'رقم الطاولة مستخدم بالفعل داخل هذا المطعم.',
      };
    }
    if (raw.includes('owner_user_id') || raw.includes('restaurants')) {
      return {
        code: 'CONFLICT',
        message: 'يوجد سجل مطعم مرتبط بهذا الحساب بالفعل.',
      };
    }
    return {
      code: 'CONFLICT',
      message: 'البيانات المدخلة مكررة وتخالف قيد التفرد في قاعدة البيانات.',
    };
  }

  if (code === '23503' || raw.includes('foreign key')) {
    if (raw.includes('qr_card_id')) {
      return {
        code: 'FK_VIOLATION',
        message: 'معرّف كارت QR غير موجود في قاعدة البيانات أو غير صالح.',
      };
    }
    if (raw.includes('category_id')) {
      return {
        code: 'FK_VIOLATION',
        message: 'القسم المحدد غير موجود أو تم أرشفته.',
      };
    }
    return {
      code: 'FK_VIOLATION',
      message: 'لا يمكن إتمام العملية لوجود ارتباط بسجل غير موجود أو مرتبط ببيانات أخرى.',
    };
  }

  if (code === 'P0001' || code === '23514') {
    const cleanMsg = err.message?.trim();
    return {
      code: 'DB_CONSTRAINT',
      message: cleanMsg
        ? `تم رفض العملية من قاعدة البيانات: ${cleanMsg}`
        : 'البيانات المدخلة لا تطابق قيود التحقق المعتمدة في قاعدة البيانات.',
    };
  }

  if (raw.includes('failed to fetch') || raw.includes('networkerror') || raw.includes('network')) {
    return {
      code: 'NETWORK_ERROR',
      message: 'تعذر الاتصال بخادم قاعدة البيانات. تحقق من اتصال الإنترنت وحاول مرة أخرى.',
    };
  }

  if (code === 'PGRST116') {
    return {
      code: 'NOT_FOUND',
      message: 'لم يتم العثور على السجل المطلوب أو لا تملك صلاحية عرضه.',
    };
  }

  if (err.message?.trim()) {
    return {
      code: code || 'UNKNOWN_ERROR',
      message: `${fallbackMessage} (${err.message.trim()})`,
    };
  }

  return { code: code || 'UNKNOWN_ERROR', message: fallbackMessage };
}
