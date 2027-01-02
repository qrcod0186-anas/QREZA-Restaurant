import { useState } from 'react';
import type { FormEvent } from 'react';
import { authService } from '../../services/authService';
import type { FieldErrors, RestaurantAccountSummary } from '../../types/auth';
import { validateLoginForm } from '../../utils/authValidation';

interface LoginViewProps {
  onNavigateRegister: () => void;
  onNavigateForgotPassword: () => void;
  onNavigatePricing?: () => void;
  onNavigateLanding?: () => void;
  onAuthenticated: (account: RestaurantAccountSummary) => void;
  onNeedsProfileCompletion: () => void;
  onNotify: (message: string, icon?: string) => void;
}

export function LoginView({
  onNavigateRegister,
  onNavigateForgotPassword,
  onNavigatePricing,
  onNavigateLanding,
  onAuthenticated,
  onNeedsProfileCompletion,
  onNotify,
}: LoginViewProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [submitting, setSubmitting] = useState(false);
  const [serviceNotice, setServiceNotice] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setServiceNotice(null);

    const validation = validateLoginForm({ email, password });
    setErrors(validation.errors);
    if (!validation.valid) {
      return;
    }

    setSubmitting(true);
    try {
      const result = await authService.signIn({ email, password });
      if (result.ok && result.data) {
        onAuthenticated(result.data);
      } else if (result.errorCode === 'RESTAURANT_PROFILE_MISSING') {
        onNotify(
          'تم التحقق من الحساب — يرجى استكمال بيانات المطعم لتقديم طلب الاعتماد',
          'fa-store',
        );
        onNeedsProfileCompletion();
      } else {
        setServiceNotice(
          result.message || 'تعذر تسجيل الدخول في الوقت الحالي.',
        );
        if (result.errorCode === 'AUTH_NOT_CONFIGURED') {
          onNotify('متغيرات اتصال Supabase غير مضبوطة في هذه البيئة', 'fa-circle-info');
        }
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      <div className="p-3 rounded-2xl bg-gold/5 border border-gold/25 text-[11px] text-neutral-300 leading-relaxed flex items-start gap-2">
        <i className="fa-solid fa-shield-halved text-gold mt-0.5 shrink-0" />
        <span>
          الدخول إلى لوحة إدارة المطعم متاح للحسابات المعتمدة فقط عبر{' '}
          <code className="text-gold-light">Supabase Auth</code> ولا توجد أي بيانات دخول
          ثابتة أو مصادقة وهمية.
          {!authService.isConfigured &&
            ' (لم يتم ضبط VITE_SUPABASE_URL و VITE_SUPABASE_ANON_KEY بعد.)'}
        </span>
      </div>

      {serviceNotice && (
        <div
          role="alert"
          className="p-3 rounded-2xl bg-amber-500/10 border border-amber-500/40 text-xs text-amber-200 leading-relaxed flex items-start gap-2"
        >
          <i className="fa-solid fa-triangle-exclamation mt-0.5 shrink-0" />
          <span>{serviceNotice}</span>
        </div>
      )}

      {/* البريد الإلكتروني */}
      <div className="space-y-1.5">
        <label htmlFor="loginEmail" className="block text-xs font-bold text-neutral-200">
          البريد الإلكتروني
        </label>
        <div className="relative">
          <i className="fa-regular fa-envelope absolute right-3.5 top-1/2 -translate-y-1/2 text-gold/70 text-xs" />
          <input
            id="loginEmail"
            type="email"
            dir="ltr"
            autoComplete="email"
            placeholder="owner@restaurant.com"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              if (errors.email) setErrors((prev) => ({ ...prev, email: undefined }));
            }}
            className={`w-full bg-charcoal border rounded-xl pr-9 pl-3.5 py-2.5 text-xs text-white text-right outline-none transition-colors ${
              errors.email
                ? 'border-red-500/70 focus:border-red-400'
                : 'border-gold/30 focus:border-gold'
            }`}
          />
        </div>
        {errors.email && (
          <p className="text-[11px] text-red-300 font-semibold">{errors.email}</p>
        )}
      </div>

      {/* كلمة المرور */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <label
            htmlFor="loginPassword"
            className="block text-xs font-bold text-neutral-200"
          >
            كلمة المرور
          </label>
          <button
            type="button"
            onClick={onNavigateForgotPassword}
            className="text-[11px] font-bold text-gold-light hover:text-gold transition-colors"
          >
            استعادة كلمة المرور؟
          </button>
        </div>
        <div className="relative">
          <i className="fa-solid fa-lock absolute right-3.5 top-1/2 -translate-y-1/2 text-gold/70 text-xs" />
          <input
            id="loginPassword"
            type={showPassword ? 'text' : 'password'}
            dir="ltr"
            autoComplete="current-password"
            placeholder="••••••••"
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
              if (errors.password) setErrors((prev) => ({ ...prev, password: undefined }));
            }}
            className={`w-full bg-charcoal border rounded-xl pr-9 pl-10 py-2.5 text-xs text-white text-right outline-none transition-colors ${
              errors.password
                ? 'border-red-500/70 focus:border-red-400'
                : 'border-gold/30 focus:border-gold'
            }`}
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

      {/* زر تسجيل الدخول */}
      <button
        type="submit"
        disabled={submitting}
        className="w-full py-2.5 rounded-xl bg-gold text-obsidian text-xs font-extrabold hover:bg-gold-light transition-colors shadow disabled:opacity-50"
      >
        <i className="fa-solid fa-right-to-bracket ml-1.5" />
        {submitting ? 'جاري التحقق...' : 'تسجيل الدخول'}
      </button>

      {/* الانتقال إلى إنشاء حساب مطعم جديد */}
      <div className="pt-3 border-t border-gold/15 text-center space-y-2.5 text-xs text-neutral-400">
        <div>
          ليس لديك حساب مطعم بعد؟{' '}
          <button
            type="button"
            onClick={onNavigateRegister}
            className="text-gold-light font-bold hover:text-gold transition-colors mr-1"
          >
            إنشاء حساب مطعم جديد
          </button>
        </div>
        {(onNavigatePricing || onNavigateLanding) && (
          <div className="flex items-center justify-center gap-4 pt-1">
            {onNavigatePricing && (
              <button
                type="button"
                onClick={onNavigatePricing}
                className="text-neutral-300 hover:text-gold-light font-semibold transition-colors"
              >
                الخطط والأسعار
              </button>
            )}
            {onNavigateLanding && (
              <button
                type="button"
                onClick={onNavigateLanding}
                className="text-neutral-400 hover:text-gold-light transition-colors"
              >
                الصفحة التعريفية
              </button>
            )}
          </div>
        )}
      </div>
    </form>
  );
}
