import type {
  AuthResult,
  AuthServiceAdapter,
  ForgotPasswordInput,
  LoginInput,
  RestaurantAccountStatus,
  RestaurantAccountSummary,
  RestaurantRegistrationInput,
} from '../types/auth';
import {
  validateForgotPasswordForm,
  validateLoginForm,
  validateRegistrationForm,
} from '../utils/authValidation';

/**
 * طبقة المصادقة المعزولة عن واجهات العرض:
 * - لا توجد أي بيانات دخول ثابتة داخل الكود.
 * - لا يتم حفظ كلمات المرور في LocalStorage أو أي مخزن نصي.
 * - لا يتم اعتبار أي معاينة لواجهة حالة الحساب مصادقة حقيقية.
 * - عند الربط المستقبلي مع Supabase Auth وقاعدة البيانات، يُستبدل التنفيذ
 *   الداخلي فقط بمحول جديد يطبق واجهة AuthServiceAdapter دون تغيير الواجهات.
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
 * لا يحتوي على أي كلمة مرور.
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

export const authService: AuthServiceAdapter = {
  isConfigured: false,
  providerName: 'unlinked_placeholder',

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

    // لا يوجد اتصال بـ Supabase Auth في هذه المرحلة ولا يتم حفظ كلمة المرور.
    // نُرجع AUTH_NOT_CONFIGURED مع توضيح صريح أن التسجيل الفعلي لم يُحفظ على خادم.
    return {
      ok: false,
      errorCode: 'AUTH_NOT_CONFIGURED',
      message:
        'تم التحقق من صحة البيانات بنجاح. خدمة Supabase Auth غير متصلة في هذه المرحلة، لذا لم يُنشأ حساب حقيقي على الخادم.',
    };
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

    // ممنوع وضع بيانات دخول ثابتة أو اعتبار الدخول التجريبي مصادقة حقيقية.
    return {
      ok: false,
      errorCode: 'AUTH_NOT_CONFIGURED',
      message:
        'خدمة المصادقة (Supabase Auth) غير متصلة حاليًا. هذه الواجهة جاهزة للربط في المرحلة القادمة ولا تقبل دخولًا حقيقيًا بعد.',
    };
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

    return {
      ok: false,
      errorCode: 'AUTH_NOT_CONFIGURED',
      message:
        'إرسال رابط استعادة كلمة المرور سيعمل تلقائيًا بعد ربط المشروع بـ Supabase Auth في المرحلة القادمة.',
    };
  },

  async signOut(): Promise<AuthResult<void>> {
    return { ok: true };
  },

  async getCurrentAccount(): Promise<AuthResult<RestaurantAccountSummary | null>> {
    return { ok: true, data: null };
  },

  canAccessDashboard: canAccessRestaurantDashboard,
};
