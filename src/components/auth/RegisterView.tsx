import { useState } from 'react';
import type { FormEvent } from 'react';
import { authService, buildStatusPreviewAccount } from '../../services/authService';
import type {
  FieldErrors,
  RestaurantAccountSummary,
  RestaurantRegistrationInput,
} from '../../types/auth';
import { validateRegistrationForm } from '../../utils/authValidation';

interface RegisterViewProps {
  onNavigateLogin: () => void;
  onRegistrationPreviewReady: (account: RestaurantAccountSummary) => void;
  onNotify: (message: string, icon?: string) => void;
}

const INITIAL_FORM: RestaurantRegistrationInput = {
  restaurantName: '',
  ownerName: '',
  phone: '',
  email: '',
  password: '',
  confirmPassword: '',
  address: '',
  acceptedTerms: false,
};

export function RegisterView({
  onNavigateLogin,
  onRegistrationPreviewReady,
  onNotify,
}: RegisterViewProps) {
  const [form, setForm] = useState<RestaurantRegistrationInput>(INITIAL_FORM);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [showTermsModal, setShowTermsModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [serviceNotice, setServiceNotice] = useState<string | null>(null);

  const updateField = <K extends keyof RestaurantRegistrationInput>(
    field: K,
    value: RestaurantRegistrationInput[K],
  ) => {
    setForm((prev) => ({ ...prev, [field]: value }));
    if (errors[field]) {
      setErrors((prev) => ({ ...prev, [field]: undefined }));
    }
    if (serviceNotice) setServiceNotice(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setServiceNotice(null);

    const validation = validateRegistrationForm(form);
    setErrors(validation.errors);
    if (!validation.valid) {
      onNotify('يرجى مراجعة الحقول المطلوبة وإكمالها بشكل صحيح', 'fa-triangle-exclamation');
      return;
    }

    setSubmitting(true);
    try {
      const result = await authService.signUpRestaurant(form);
      if (result.ok && result.data) {
        onRegistrationPreviewReady(result.data);
      } else if (result.errorCode === 'AUTH_NOT_CONFIGURED') {
        // عرض شاشة Pending كمعاينة واجهة فقط دون حفظ كلمة المرور أو الادعاء بأن الحساب سُجّل فعليًا
        const previewPending = buildStatusPreviewAccount('pending', {
          restaurantName: form.restaurantName,
          ownerName: form.ownerName,
          email: form.email,
          phone: form.phone,
          address: form.address,
        });
        onNotify(
          'تم التحقق من النموذج — لم يُنشأ حساب على الخادم لعدم ربط Supabase بعد',
          'fa-circle-info',
        );
        onRegistrationPreviewReady(previewPending);
      } else {
        setServiceNotice(
          result.message || 'تعذر إرسال طلب التسجيل في الوقت الحالي.',
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  const inputClass = (hasError: boolean) =>
    `w-full bg-charcoal border rounded-xl px-3.5 py-2.5 text-xs text-white outline-none transition-colors ${
      hasError
        ? 'border-red-500/70 focus:border-red-400'
        : 'border-gold/30 focus:border-gold'
    }`;

  return (
    <>
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <div className="p-3 rounded-2xl bg-gold/5 border border-gold/25 text-[11px] text-neutral-300 leading-relaxed flex items-start gap-2">
          <i className="fa-solid fa-circle-info text-gold mt-0.5 shrink-0" />
          <span>
            تخضع طلبات تسجيل المطاعم لمراجعة واعتماد الإدارة قبل السماح بالدخول إلى لوحة
            المطعم. لا يتم حفظ كلمة المرور محليًا أو إرسالها لخادم في هذه المرحلة.
          </span>
        </div>

        {serviceNotice && (
          <div
            role="alert"
            className="p-3 rounded-2xl bg-red-500/10 border border-red-500/40 text-xs text-red-200 leading-relaxed"
          >
            {serviceNotice}
          </div>
        )}

        <div className="grid sm:grid-cols-2 gap-3.5">
          {/* اسم المطعم */}
          <div className="space-y-1.5">
            <label
              htmlFor="regRestaurantName"
              className="block text-xs font-bold text-neutral-200"
            >
              اسم المطعم <span className="text-red-400">*</span>
            </label>
            <input
              id="regRestaurantName"
              type="text"
              placeholder="مثال: كافيه سهرانين"
              value={form.restaurantName}
              onChange={(e) => updateField('restaurantName', e.target.value)}
              className={inputClass(Boolean(errors.restaurantName))}
            />
            {errors.restaurantName && (
              <p className="text-[11px] text-red-300 font-semibold">
                {errors.restaurantName}
              </p>
            )}
          </div>

          {/* اسم المالك أو المسؤول */}
          <div className="space-y-1.5">
            <label
              htmlFor="regOwnerName"
              className="block text-xs font-bold text-neutral-200"
            >
              اسم المالك أو المسؤول <span className="text-red-400">*</span>
            </label>
            <input
              id="regOwnerName"
              type="text"
              placeholder="الاسم الكامل للمسؤول"
              value={form.ownerName}
              onChange={(e) => updateField('ownerName', e.target.value)}
              className={inputClass(Boolean(errors.ownerName))}
            />
            {errors.ownerName && (
              <p className="text-[11px] text-red-300 font-semibold">{errors.ownerName}</p>
            )}
          </div>

          {/* رقم الهاتف */}
          <div className="space-y-1.5">
            <label htmlFor="regPhone" className="block text-xs font-bold text-neutral-200">
              رقم الهاتف <span className="text-red-400">*</span>
            </label>
            <input
              id="regPhone"
              type="tel"
              dir="ltr"
              placeholder="+20 100 000 0000"
              value={form.phone}
              onChange={(e) => updateField('phone', e.target.value)}
              className={`${inputClass(Boolean(errors.phone))} text-right`}
            />
            {errors.phone && (
              <p className="text-[11px] text-red-300 font-semibold">{errors.phone}</p>
            )}
          </div>

          {/* البريد الإلكتروني */}
          <div className="space-y-1.5">
            <label htmlFor="regEmail" className="block text-xs font-bold text-neutral-200">
              البريد الإلكتروني <span className="text-red-400">*</span>
            </label>
            <input
              id="regEmail"
              type="email"
              dir="ltr"
              autoComplete="email"
              placeholder="owner@restaurant.com"
              value={form.email}
              onChange={(e) => updateField('email', e.target.value)}
              className={`${inputClass(Boolean(errors.email))} text-right`}
            />
            {errors.email && (
              <p className="text-[11px] text-red-300 font-semibold">{errors.email}</p>
            )}
          </div>

          {/* كلمة المرور */}
          <div className="space-y-1.5">
            <label
              htmlFor="regPassword"
              className="block text-xs font-bold text-neutral-200"
            >
              كلمة المرور <span className="text-red-400">*</span>
            </label>
            <div className="relative">
              <input
                id="regPassword"
                type={showPassword ? 'text' : 'password'}
                dir="ltr"
                autoComplete="new-password"
                placeholder="8 أحرف وأرقام على الأقل"
                value={form.password}
                onChange={(e) => updateField('password', e.target.value)}
                className={`${inputClass(Boolean(errors.password))} pl-10 text-right`}
              />
              <button
                type="button"
                aria-label={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-gold-light text-xs transition-colors"
              >
                <i className={`fa-solid ${showPassword ? 'fa-eye-slash' : 'fa-eye'}`} />
              </button>
            </div>
            {errors.password && (
              <p className="text-[11px] text-red-300 font-semibold">{errors.password}</p>
            )}
          </div>

          {/* تأكيد كلمة المرور */}
          <div className="space-y-1.5">
            <label
              htmlFor="regConfirmPassword"
              className="block text-xs font-bold text-neutral-200"
            >
              تأكيد كلمة المرور <span className="text-red-400">*</span>
            </label>
            <div className="relative">
              <input
                id="regConfirmPassword"
                type={showConfirmPassword ? 'text' : 'password'}
                dir="ltr"
                autoComplete="new-password"
                placeholder="أعد إدخال كلمة المرور"
                value={form.confirmPassword}
                onChange={(e) => updateField('confirmPassword', e.target.value)}
                className={`${inputClass(Boolean(errors.confirmPassword))} pl-10 text-right`}
              />
              <button
                type="button"
                aria-label={
                  showConfirmPassword ? 'إخفاء تأكيد كلمة المرور' : 'إظهار تأكيد كلمة المرور'
                }
                onClick={() => setShowConfirmPassword((prev) => !prev)}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-gold-light text-xs transition-colors"
              >
                <i
                  className={`fa-solid ${showConfirmPassword ? 'fa-eye-slash' : 'fa-eye'}`}
                />
              </button>
            </div>
            {errors.confirmPassword && (
              <p className="text-[11px] text-red-300 font-semibold">
                {errors.confirmPassword}
              </p>
            )}
          </div>
        </div>

        {/* عنوان المطعم */}
        <div className="space-y-1.5">
          <label htmlFor="regAddress" className="block text-xs font-bold text-neutral-200">
            عنوان المطعم <span className="text-red-400">*</span>
          </label>
          <textarea
            id="regAddress"
            rows={2}
            placeholder="المدينة، المنطقة، اسم الشارع، رقم المبنى"
            value={form.address}
            onChange={(e) => updateField('address', e.target.value)}
            className={`${inputClass(Boolean(errors.address))} resize-none`}
          />
          {errors.address && (
            <p className="text-[11px] text-red-300 font-semibold">{errors.address}</p>
          )}
        </div>

        {/* الموافقة على الشروط والأحكام */}
        <div className="space-y-1">
          <label className="flex items-start gap-2.5 p-3 rounded-xl bg-charcoal border border-gold/20 cursor-pointer text-xs">
            <input
              id="regAcceptedTerms"
              type="checkbox"
              checked={form.acceptedTerms}
              onChange={(e) => updateField('acceptedTerms', e.target.checked)}
              className="accent-amber-400 w-4 h-4 mt-0.5 shrink-0"
            />
            <span className="text-neutral-200 leading-relaxed">
              أوافق على{' '}
              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  setShowTermsModal(true);
                }}
                className="text-gold-light font-bold underline hover:text-gold"
              >
                الشروط والأحكام
              </button>{' '}
              الخاصة باستخدام منصة QREZA Restaurant، وأقرّ بصحة البيانات المقدمة.
            </span>
          </label>
          {errors.acceptedTerms && (
            <p className="text-[11px] text-red-300 font-semibold">
              {errors.acceptedTerms}
            </p>
          )}
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="w-full py-2.5 rounded-xl bg-gold text-obsidian text-xs font-extrabold hover:bg-gold-light transition-colors shadow disabled:opacity-50"
        >
          <i className="fa-solid fa-paper-plane ml-1.5" />
          {submitting ? 'جاري التحقق من الطلب...' : 'إرسال طلب إنشاء حساب مطعم'}
        </button>

        <div className="pt-3 border-t border-gold/15 text-center text-xs text-neutral-400">
          لديك حساب بالفعل؟{' '}
          <button
            type="button"
            onClick={onNavigateLogin}
            className="text-gold-light font-bold hover:text-gold transition-colors mr-1"
          >
            تسجيل الدخول
          </button>
        </div>
      </form>

      {/* نافذة الشروط والأحكام */}
      {showTermsModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-slatePanel border border-gold/40 rounded-3xl p-5 shadow-2xl space-y-4">
            <h3 className="text-base font-bold text-gold-light flex items-center gap-2">
              <i className="fa-solid fa-file-contract text-gold" />
              الشروط والأحكام — QREZA Restaurant
            </h3>
            <div className="text-xs text-neutral-300 leading-relaxed space-y-2 max-h-64 overflow-y-auto pl-1">
              <p>
                1. تخضع جميع طلبات تسجيل المطاعم للمراجعة والاعتماد من قِبل إدارة المنصة قبل
                تفعيل الحساب والوصول إلى لوحة المطعم.
              </p>
              <p>
                2. يلتزم المالك أو المسؤول بتقديم بيانات مطعم صحيحة ومحدّثة، ويحق للإدارة
                رفض الطلب أو تعطيل الحساب عند مخالفة شروط الاستخدام.
              </p>
              <p>
                3. بيانات الدخول وحسابات الموظفين تخضع لسياسات الأمان المعتمدة في المنصة،
                ويُمنع مشاركة كلمات المرور مع أطراف غير مصرح لها.
              </p>
              <p>
                4. تُستخدم المنصة لإدارة المنيو والطاولات والطلبات وتجربة العميل عبر QR
                Smart Menu وفق الحدود التشغيلية المعتمدة.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowTermsModal(false)}
              className="w-full py-2.5 rounded-xl bg-gold text-obsidian text-xs font-bold hover:bg-gold-light transition-colors"
            >
              إغلاق
            </button>
          </div>
        </div>
      )}
    </>
  );
}
