import {
  getSupabaseConfigError,
  isSupabaseConfigured,
  requireSupabase,
} from '../lib/supabaseClient';
import type {
  AuthErrorCode,
  AuthResult,
  AuthServiceAdapter,
  CompleteRestaurantProfileInput,
  ForgotPasswordInput,
  LoginInput,
  RestaurantAccountStatus,
  RestaurantAccountSummary,
  RestaurantRegistrationInput,
} from '../types/auth';
import {
  isValidPhone,
  validateForgotPasswordForm,
  validateLoginForm,
  validateRegistrationForm,
} from '../utils/authValidation';
import {
  createRestaurantRecord,
  fetchRestaurantForUser,
  fetchStaffMembershipForUser,
} from './restaurantService';

/**
 * طبقة المصادقة الحقيقية عبر Supabase Auth:
 * - لا توجد أي بيانات دخول ثابتة داخل الكود.
 * - لا يتم حفظ كلمات المرور في LocalStorage أو أي مخزن نصي.
 * - لا يتم اعتبار أي معاينة لواجهة حالة الحساب مصادقة حقيقية.
 * - لا يفترض وجود عمود owner_name في جدول restaurants؛ يُحفظ في user_metadata بـ Supabase Auth.
 * - يتعامل صراحةً مع غياب الجلسة بعد signUp عند تفعيل تأكيد البريد الإلكتروني دون تجاوز RLS.
 */

export function canAccessRestaurantDashboard(
  account: RestaurantAccountSummary | null,
): boolean {
  if (!account) return false;
  if (account.isPreviewOnly === true) return false;
  if (typeof account.id !== 'string' || account.id.trim().length === 0) return false;
  return account.status === 'approved';
}

export const DEFAULT_PREVIEW_REJECTION_REASON =
  'لم تتطابق بيانات المطعم المرفقة مع متطلبات التحقق. يرجى مراجعة اسم المطعم والعنوان ورقم الهاتف ثم التواصل مع إدارة المنصة.';

export const DEFAULT_PREVIEW_SUSPENSION_MESSAGE =
  'تم تعطيل هذا الحساب مؤقتًا من قِبل إدارة المنصة. لا يمكن الوصول إلى لوحة المطعم في الوقت الحالي. يرجى التواصل مع الدعم الفني للاستفسار وإعادة التفعيل.';

/**
 * يُنشئ كائن عرض لحالة حساب بغرض معاينة الواجهة فقط (غير موثق، وليس مصادقة حقيقية).
 * لا يحتوي على أي كلمة مرور وممنوع من الدخول إلى لوحة المطعم.
 */
export function buildStatusPreviewAccount(
  status: RestaurantAccountStatus,
  overrides?: Partial<
    Pick<
      RestaurantAccountSummary,
      | 'restaurantName'
      | 'ownerName'
      | 'email'
      | 'phone'
      | 'address'
      | 'rejectionReason'
      | 'suspensionMessage'
      | 'submittedAtDisplay'
    >
  >,
): RestaurantAccountSummary {
  return {
    id: null,
    restaurantName: overrides?.restaurantName?.trim() || 'اسم المطعم (معاينة واجهة)',
    ownerName: overrides?.ownerName?.trim() || 'المسؤول (معاينة واجهة)',
    email: overrides?.email?.trim() || 'owner@restaurant.example',
    phone: overrides?.phone?.trim() || '',
    address: overrides?.address?.trim() || '',
    status,
    rejectionReason:
      status === 'rejected'
        ? overrides?.rejectionReason || DEFAULT_PREVIEW_REJECTION_REASON
        : null,
    suspensionMessage:
      status === 'suspended'
        ? overrides?.suspensionMessage || DEFAULT_PREVIEW_SUSPENSION_MESSAGE
        : null,
    submittedAtDisplay:
      overrides?.submittedAtDisplay ||
      new Date().toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' }),
    isPreviewOnly: true,
  };
}

function readOwnerNameFromMetadata(metadata: Record<string, unknown> | undefined): string {
  const val = metadata?.owner_name;
  return typeof val === 'string' ? val.trim() : '';
}

function mapSupabaseAuthError(err: { message?: string; status?: number }): {
  errorCode: AuthErrorCode;
  message: string;
} {
  const msg = (err.message || '').toLowerCase();
  if (msg.includes('invalid login credentials')) {
    return {
      errorCode: 'INVALID_CREDENTIALS',
      message: 'البريد الإلكتروني أو كلمة المرور غير صحيحة.',
    };
  }
  if (msg.includes('email not confirmed')) {
    return {
      errorCode: 'EMAIL_CONFIRMATION_REQUIRED',
      message:
        'يرجى تأكيد بريدك الإلكتروني عبر الرابط المرسل إليك قبل تسجيل الدخول.',
    };
  }
  if (msg.includes('user already registered') || msg.includes('already exists')) {
    return {
      errorCode: 'CONFLICT',
      message: 'هذا البريد الإلكتروني مسجل بالفعل. يمكنك تسجيل الدخول أو استعادة كلمة المرور.',
    };
  }
  if (msg.includes('rate limit') || err.status === 429) {
    return {
      errorCode: 'UNKNOWN_ERROR',
      message: 'تم إرسال طلبات كثيرة خلال وقت قصير. يرجى الانتظار قليلًا ثم المحاولة مجددًا.',
    };
  }
  if (msg.includes('failed to fetch') || msg.includes('network')) {
    return {
      errorCode: 'NETWORK_ERROR',
      message: 'تعذر الاتصال بخدمة المصادقة. تحقق من اتصال الإنترنت وحاول مجددًا.',
    };
  }
  return {
    errorCode: 'UNKNOWN_ERROR',
    message: err.message?.trim() || 'حدث خطأ غير متوقع في خدمة المصادقة.',
  };
}

export const authService: AuthServiceAdapter = {
  get isConfigured() {
    return isSupabaseConfigured;
  },
  providerName: isSupabaseConfigured ? 'supabase_auth' : 'unconfigured_supabase',

  async signUpRestaurant(
    input: RestaurantRegistrationInput,
  ): Promise<AuthResult<RestaurantAccountSummary>> {
    const check = validateRegistrationForm(input);
    if (!check.valid) {
      return {
        ok: false,
        errorCode: 'VALIDATION_ERROR',
        message: 'يرجى استكمال جميع الحقول المطلوبة بشكل صحيح قبل إرسال الطلب.',
      };
    }

    if (!isSupabaseConfigured) {
      return {
        ok: false,
        errorCode: 'AUTH_NOT_CONFIGURED',
        message:
          getSupabaseConfigError() ||
          'خدمة Supabase Auth غير مهيأة حاليًا بسبب غياب متغيرات البيئة (VITE_SUPABASE_URL و VITE_SUPABASE_ANON_KEY).',
      };
    }

    try {
      const client = requireSupabase();
      const email = input.email.trim().toLowerCase();
      const ownerName = input.ownerName.trim();
      const restaurantName = input.restaurantName.trim();
      const phone = input.phone.trim();

      const { data: signUpData, error: signUpError } = await client.auth.signUp({
        email,
        password: input.password,
        options: {
          // حفظ اسم المسؤول في بيانات مستخدم المصادقة لعدم وجود عمود owner_name في جدول restaurants
          data: {
            owner_name: ownerName,
            restaurant_name: restaurantName,
            phone,
          },
        },
      });

      if (signUpError) {
        const mapped = mapSupabaseAuthError(signUpError);
        return { ok: false, ...mapped };
      }

      if (!signUpData.user) {
        return {
          ok: false,
          errorCode: 'UNKNOWN_ERROR',
          message: 'تعذر إنشاء حساب المستخدم في خدمة المصادقة.',
        };
      }

      // عند تفعيل تأكيد البريد الإلكتروني لا تُعاد جلسة مصادقة مباشرة؛ لا نتجاوز RLS أبدًا
      if (!signUpData.session) {
        return {
          ok: false,
          errorCode: 'EMAIL_CONFIRMATION_REQUIRED',
          message:
            'تم إنشاء حساب الدخول وإرسال رابط تأكيد البريد الإلكتروني. يرجى تأكيد بريدك ثم تسجيل الدخول لاستكمال إنشاء سجل المطعم بحالة (قيد المراجعة).',
        };
      }

      const createRes = await createRestaurantRecord({
        ownerUserId: signUpData.user.id,
        restaurantName,
        phone,
        email,
        address: input.address,
        ownerNameFromAuthMetadata: ownerName,
      });

      if (!createRes.ok || !createRes.data) {
        return {
          ok: false,
          errorCode: (createRes.errorCode as AuthErrorCode) || 'UNKNOWN_ERROR',
          message:
            createRes.message ||
            'تم إنشاء حساب الدخول لكن تعذر حفظ سجل المطعم في قاعدة البيانات.',
        };
      }

      return { ok: true, data: createRes.data };
    } catch (err) {
      const mapped = mapSupabaseAuthError(err as { message?: string });
      return { ok: false, ...mapped };
    }
  },

  async completeRestaurantProfile(
    input: CompleteRestaurantProfileInput,
  ): Promise<AuthResult<RestaurantAccountSummary>> {
    if (!input.restaurantName.trim() || input.restaurantName.trim().length < 2) {
      return {
        ok: false,
        errorCode: 'VALIDATION_ERROR',
        message: 'يرجى إدخال اسم المطعم (حرفين على الأقل).',
      };
    }
    if (!isValidPhone(input.phone.trim())) {
      return {
        ok: false,
        errorCode: 'VALIDATION_ERROR',
        message: 'يرجى إدخال رقم هاتف صحيح.',
      };
    }
    if (!input.address.trim() || input.address.trim().length < 5) {
      return {
        ok: false,
        errorCode: 'VALIDATION_ERROR',
        message: 'يرجى إدخال عنوان واضح للمطعم.',
      };
    }

    if (!isSupabaseConfigured) {
      return {
        ok: false,
        errorCode: 'AUTH_NOT_CONFIGURED',
        message: getSupabaseConfigError() || 'خدمة Supabase غير مهيأة.',
      };
    }

    try {
      const client = requireSupabase();
      const {
        data: { user },
        error: userError,
      } = await client.auth.getUser();

      if (userError || !user) {
        return {
          ok: false,
          errorCode: 'INVALID_CREDENTIALS',
          message: 'انتهت جلسة الدخول. يرجى تسجيل الدخول مرة أخرى ثم استكمال بيانات المطعم.',
        };
      }

      // التحقق أولًا من عدم وجود سجل مطعم سابق لنفس المستخدم
      const existing = await fetchRestaurantForUser(
        user.id,
        readOwnerNameFromMetadata(user.user_metadata),
        user.email,
      );
      if (existing.ok && existing.data) {
        return { ok: true, data: existing.data };
      }

      const createRes = await createRestaurantRecord({
        ownerUserId: user.id,
        restaurantName: input.restaurantName,
        phone: input.phone,
        email: user.email || '',
        address: input.address,
        legalName: input.legalName,
        description: input.description,
        ownerNameFromAuthMetadata: readOwnerNameFromMetadata(user.user_metadata),
      });

      if (!createRes.ok || !createRes.data) {
        return {
          ok: false,
          errorCode: (createRes.errorCode as AuthErrorCode) || 'UNKNOWN_ERROR',
          message: createRes.message || 'تعذر حفظ سجل المطعم في قاعدة البيانات.',
        };
      }

      return { ok: true, data: createRes.data };
    } catch (err) {
      const mapped = mapSupabaseAuthError(err as { message?: string });
      return { ok: false, ...mapped };
    }
  },

  async signIn(input: LoginInput): Promise<AuthResult<RestaurantAccountSummary>> {
    const check = validateLoginForm(input);
    if (!check.valid) {
      return {
        ok: false,
        errorCode: 'VALIDATION_ERROR',
        message: 'يرجى إدخال بريد إلكتروني صحيح وكلمة المرور.',
      };
    }

    if (!isSupabaseConfigured) {
      return {
        ok: false,
        errorCode: 'AUTH_NOT_CONFIGURED',
        message:
          getSupabaseConfigError() ||
          'خدمة المصادقة (Supabase Auth) غير مهيأة حاليًا بسبب غياب متغيرات البيئة (VITE_SUPABASE_URL و VITE_SUPABASE_ANON_KEY).',
      };
    }

    try {
      const client = requireSupabase();
      const { data, error } = await client.auth.signInWithPassword({
        email: input.email.trim().toLowerCase(),
        password: input.password,
      });

      if (error || !data.user) {
        const mapped = mapSupabaseAuthError(error || {});
        return { ok: false, ...mapped };
      }

      const ownerName = readOwnerNameFromMetadata(data.user.user_metadata);
      const restRes = await fetchRestaurantForUser(
        data.user.id,
        ownerName,
        data.user.email,
      );

      if (!restRes.ok) {
        return {
          ok: false,
          errorCode: (restRes.errorCode as AuthErrorCode) || 'UNKNOWN_ERROR',
          message: restRes.message || 'تعذر قراءة سجل المطعم المرتبط بهذا الحساب.',
        };
      }

      if (!restRes.data) {
        const staffRes = await fetchStaffMembershipForUser(
          data.user.id,
          ownerName,
          data.user.email,
        );
        if (staffRes.ok && staffRes.data) {
          return { ok: true, data: staffRes.data };
        }
        return {
          ok: false,
          errorCode: 'RESTAURANT_PROFILE_MISSING',
          message:
            'تم التحقق من حساب الدخول بنجاح، ولكن لا يوجد سجل مطعم أو عضوية موظف مرتبطة به بعد. يرجى استكمال بيانات المطعم لتقديم طلب الاعتماد.',
        };
      }

      return { ok: true, data: restRes.data };
    } catch (err) {
      const mapped = mapSupabaseAuthError(err as { message?: string });
      return { ok: false, ...mapped };
    }
  },

  async requestPasswordReset(input: ForgotPasswordInput): Promise<AuthResult<void>> {
    const check = validateForgotPasswordForm(input);
    if (!check.valid) {
      return {
        ok: false,
        errorCode: 'VALIDATION_ERROR',
        message: 'يرجى إدخال بريد إلكتروني صحيح لاستعادة كلمة المرور.',
      };
    }

    if (!isSupabaseConfigured) {
      return {
        ok: false,
        errorCode: 'AUTH_NOT_CONFIGURED',
        message:
          getSupabaseConfigError() ||
          'خدمة Supabase Auth غير مهيأة حاليًا بسبب غياب متغيرات البيئة.',
      };
    }

    try {
      const client = requireSupabase();
      const redirectTo =
        typeof window !== 'undefined' ? window.location.origin : undefined;

      const { error } = await client.auth.resetPasswordForEmail(
        input.email.trim().toLowerCase(),
        redirectTo ? { redirectTo } : undefined,
      );

      if (error) {
        const mapped = mapSupabaseAuthError(error);
        return { ok: false, ...mapped };
      }

      return {
        ok: true,
        message: 'تم إرسال رابط استعادة كلمة المرور إلى بريدك الإلكتروني إن كان مسجلًا لدينا.',
      };
    } catch (err) {
      const mapped = mapSupabaseAuthError(err as { message?: string });
      return { ok: false, ...mapped };
    }
  },

  async signOut(): Promise<AuthResult<void>> {
    if (!isSupabaseConfigured) {
      return { ok: true };
    }
    try {
      const client = requireSupabase();
      const { error } = await client.auth.signOut();
      if (error) {
        const mapped = mapSupabaseAuthError(error);
        return { ok: false, ...mapped };
      }
      return { ok: true };
    } catch (err) {
      const mapped = mapSupabaseAuthError(err as { message?: string });
      return { ok: false, ...mapped };
    }
  },

  async getCurrentAccount(): Promise<AuthResult<RestaurantAccountSummary | null>> {
    if (!isSupabaseConfigured) {
      return { ok: true, data: null };
    }

    try {
      const client = requireSupabase();
      const {
        data: { session },
        error: sessionError,
      } = await client.auth.getSession();

      if (sessionError) {
        const mapped = mapSupabaseAuthError(sessionError);
        return { ok: false, ...mapped };
      }

      const user = session?.user;
      if (!user) {
        return { ok: true, data: null };
      }

      const restRes = await fetchRestaurantForUser(
        user.id,
        readOwnerNameFromMetadata(user.user_metadata),
        user.email,
      );

      if (!restRes.ok) {
        return {
          ok: false,
          errorCode: (restRes.errorCode as AuthErrorCode) || 'UNKNOWN_ERROR',
          message: restRes.message,
        };
      }

      if (!restRes.data) {
        const staffRes = await fetchStaffMembershipForUser(
          user.id,
          readOwnerNameFromMetadata(user.user_metadata),
          user.email,
        );
        if (staffRes.ok && staffRes.data) {
          return { ok: true, data: staffRes.data };
        }
        return {
          ok: false,
          errorCode: 'RESTAURANT_PROFILE_MISSING',
          message: 'يوجد حساب دخول نشط دون سجل مطعم أو عضوية موظف مرتبطة به بعد.',
        };
      }

      return { ok: true, data: restRes.data };
    } catch (err) {
      const mapped = mapSupabaseAuthError(err as { message?: string });
      return { ok: false, ...mapped };
    }
  },

  canAccessDashboard: canAccessRestaurantDashboard,
};
