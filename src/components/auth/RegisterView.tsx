import { useState } from 'react';
import type { FormEvent } from 'react';
import { authService } from '../../services/authService';
import { plansService } from '../../services/plansService';
import { subscriptionRequestsService } from '../../services/subscriptionRequestsService';
import type {
  FieldErrors,
  RestaurantAccountSummary,
  RestaurantRegistrationInput,
} from '../../types/auth';
import type { SelectedPlanIntent } from '../../types/subscription';
import { validateRegistrationForm } from '../../utils/authValidation';

interface RegisterViewProps {
  selectedPlan?: SelectedPlanIntent | null;
  onNavigateLogin: () => void;
  onNavigatePricing?: () => void;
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
  selectedPlan,
  onNavigateLogin,
  onNavigatePricing,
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
  const [noticeTone, setNoticeTone] = useState<'error' | 'info' | 'warning'>('error');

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
      if (selectedPlan) {
        // ربط الخطة المختارة بطلب التسجيل داخل المستودع التجريبي فقط دون تغيير مسار Supabase Auth أو تفعيل أي خطة مدفوعة قبل موافقة الإدارة
        subscriptionRequestsService.createRegistrationPlanRequest({
          restaurantId: result.data?.id ?? undefined,
          restaurantName: form.restaurantName,
          ownerEmail: form.email,
          intent: selectedPlan,
        });
      }
      if (result.ok && result.data) {
        onNotify('تم تسجيل حساب المطعم بنجاح وهو قيد المراجعة', 'fa-circle-check');
        onRegistrationPreviewReady(result.data);
      } else if (result.errorCode === 'EMAIL_CONFIRMATION_REQUIRED') {
        setNoticeTone('info');
        setServiceNotice(
          result.message ||
            'تم إرسال رابط تأكيد البريد الإلكتروني. يرجى تأكيد بريدك ثم تسجيل الدخول لاستكمال إنشاء سجل المطعم.',
        );
        onNotify('يرجى تأكيد بريدك الإلكتروني أولًا', 'fa-envelope-circle-check');
      } else if (result.errorCode === 'AUTH_NOT_CONFIGURED') {
        setNoticeTone('warning');
        setServiceNotice(
          (result.message ||
            'لم يُنشأ حساب حقيقي على الخادم لعدم ضبط متغيرات اتصال Supabase (VITE_SUPABASE_URL و VITE_SUPABASE_ANON_KEY).') +
            (selectedPlan
              ? ` تم الاحتفاظ باختيارك (${selectedPlan.planNameAr} — ${plansService.getDurationLabelAr(selectedPlan.durationMonths)}) في طلب المعاينة التجريبية.`
              : ''),
        );
        onNotify('اتصال Supabase غير مضبوط بعد', 'fa-circle-info');
      } else {
        setNoticeTone('error');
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
        {selectedPlan ? (
          <div className="p-3.5 rounded-2xl bg-gold/10 border border-gold/40 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="space-y-0.5">
              <div className="text-gold-light font-extrabold">
                الخطة المختارة مع طلب التسجيل: {selectedPlan.planNameAr}
              </div>
              <div className="text-neutral-200 tabular-nums">
                {selectedPlan.maxCards} بطاقات ·{' '}
                {plansService.getDurationLabelAr(selectedPlan.durationMonths)} ·{' '}
                {selectedPlan.priceEgp === 0
                  ? 'مجاني (0 ج.م)'
                  : `${selectedPlan.priceEgp} ج.م`}
              </div>
              <div className="text-[11px] text-neutral-400">
                تبقى مرتبطة بطلبك ولن تُفعّل أي خطة مدفوعة قبل موافقة الإدارة.
              </div>
            </div>
            {onNavigatePricing && (
              <button
                type="button"
                onClick={onNavigatePricing}
                className="px-3.5 py-2 rounded-xl bg-charcoal border border-gold/35 text-gold-light font-bold hover:bg-gold/10 whitespace-nowrap"
              >
                تغيير الخطة
              </button>
            )}
          </div>
        ) : (
          onNavigatePricing && (
            <div className="p-3 rounded-2xl bg-charcoal border border-gold/20 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-neutral-300">
                لم تختَر خطة بعد — يمكنك تصفّح الخطط والأسعار قبل إرسال الطلب.
              </span>
              <button
                type="button"
                onClick={onNavigatePricing}
                className="text-gold-light font-bold hover:text-gold whitespace-nowrap"
              >
                عرض الخطط والأسعار
              </button>
            </div>
          )
        )}

        <div className="p-3 rounded-2xl bg-gold/5 border border-gold/25 text-[11px] text-neutral-300 leading-relaxed flex items-start gap-2">
          <i className="fa-solid fa-circle-info text-gold mt-0.5 shrink-0" />
          <span>
            تخضع طلبات تسجيل المطاعم لمراجعة واعتماد الإدارة قبل السماح بالدخول إلى لوحة
            المطعم. يُحفظ اسم المسؤول في بيانات حساب المصادقة ولا يتم حفظ كلمة المرور محليًا.
            {!authService.isConfigured &&
              ' (متغيرات اتصال Supabase غير مضبوطة في هذه البيئة حاليًا.)'}
          </span>
        </div>

        {serviceNotice && (
          <div
            role="alert"
            className={`p-3 rounded-2xl border text-xs leading-relaxed ${
              noticeTone === 'info'
                ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-200'
                : noticeTone === 'warning'
                  ? 'bg-amber-500/10 border-amber-500/40 text-amber-200'
                  : 'bg-red-500/10 border-red-500/40 text-red-200'
            }`}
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
