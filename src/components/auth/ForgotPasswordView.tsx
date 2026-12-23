import { useState } from 'react';
import type { FormEvent } from 'react';
import { authService } from '../../services/authService';
import type { FieldErrors } from '../../types/auth';
import { validateForgotPasswordForm } from '../../utils/authValidation';

interface ForgotPasswordViewProps {
  onNavigateLogin: () => void;
  onNotify: (message: string, icon?: string) => void;
}

export function ForgotPasswordView({
  onNavigateLogin,
  onNotify,
}: ForgotPasswordViewProps) {
  const [email, setEmail] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [submitting, setSubmitting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [isSuccess, setIsSuccess] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setStatusMessage(null);
    setIsSuccess(false);

    const validation = validateForgotPasswordForm({ email });
    setErrors(validation.errors);
    if (!validation.valid) return;

    setSubmitting(true);
    try {
      const result = await authService.requestPasswordReset({ email });
      if (result.ok) {
        setIsSuccess(true);
        setStatusMessage(
          result.message || 'تم إرسال رابط استعادة كلمة المرور إلى بريدك الإلكتروني.',
        );
        onNotify('تم إرسال طلب استعادة كلمة المرور');
      } else {
        setIsSuccess(false);
        setStatusMessage(
          result.message || 'تعذر تنفيذ طلب استعادة كلمة المرور حاليًا.',
        );
        if (result.errorCode === 'AUTH_NOT_CONFIGURED') {
          onNotify('استعادة كلمة المرور جاهزة للربط مع Supabase Auth', 'fa-circle-info');
        }
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      <p className="text-xs text-neutral-300 leading-relaxed">
        أدخل البريد الإلكتروني المرتبط بحساب المطعم لإرسال رابط إعادة تعيين كلمة المرور
        عبر Supabase Auth.
        {!authService.isConfigured &&
          ' (متغيرات اتصال Supabase غير مضبوطة في هذه البيئة حاليًا.)'}
      </p>

      {statusMessage && (
        <div
          role="alert"
          className={`p-3 rounded-2xl border text-xs leading-relaxed flex items-start gap-2 ${
            isSuccess
              ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-200'
              : 'bg-amber-500/10 border-amber-500/40 text-amber-200'
          }`}
        >
          <i
            className={`fa-solid ${
              isSuccess ? 'fa-circle-check' : 'fa-triangle-exclamation'
            } mt-0.5 shrink-0`}
          />
          <span>{statusMessage}</span>
        </div>
      )}

      <div className="space-y-1.5">
        <label htmlFor="forgotEmail" className="block text-xs font-bold text-neutral-200">
          البريد الإلكتروني المسجل
        </label>
        <div className="relative">
          <i className="fa-regular fa-envelope absolute right-3.5 top-1/2 -translate-y-1/2 text-gold/70 text-xs" />
          <input
            id="forgotEmail"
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

      <button
        type="submit"
        disabled={submitting}
        className="w-full py-2.5 rounded-xl bg-gold text-obsidian text-xs font-extrabold hover:bg-gold-light transition-colors shadow disabled:opacity-50"
      >
        <i className="fa-solid fa-envelope-circle-check ml-1.5" />
        {submitting ? 'جاري التحقق...' : 'إرسال رابط استعادة كلمة المرور'}
      </button>

      <div className="pt-3 border-t border-gold/15 text-center text-xs text-neutral-400">
        <button
          type="button"
          onClick={onNavigateLogin}
          className="text-gold-light font-bold hover:text-gold transition-colors"
        >
          <i className="fa-solid fa-arrow-right ml-1" />
          العودة إلى تسجيل الدخول
        </button>
      </div>
    </form>
  );
}
