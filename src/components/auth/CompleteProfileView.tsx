import { useState } from 'react';
import type { FormEvent } from 'react';
import { authService } from '../../services/authService';
import type { RestaurantAccountSummary } from '../../types/auth';
import { isValidPhone } from '../../utils/authValidation';

interface CompleteProfileViewProps {
  onCompleted: (account: RestaurantAccountSummary) => void;
  onSignOut: () => void;
  onNotify: (message: string, icon?: string) => void;
}

export function CompleteProfileView({
  onCompleted,
  onSignOut,
  onNotify,
}: CompleteProfileViewProps) {
  const [restaurantName, setRestaurantName] = useState('');
  const [legalName, setLegalName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (restaurantName.trim().length < 2) {
      setErrorMessage('يرجى إدخال اسم المطعم (حرفين على الأقل).');
      return;
    }
    if (!isValidPhone(phone.trim())) {
      setErrorMessage('يرجى إدخال رقم هاتف صحيح (8 إلى 15 رقمًا).');
      return;
    }
    if (address.trim().length < 5) {
      setErrorMessage('يرجى إدخال عنوان واضح ومفصل للمطعم.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await authService.completeRestaurantProfile({
        restaurantName,
        legalName: legalName.trim() || undefined,
        phone,
        address,
        description: description.trim() || undefined,
      });

      if (res.ok && res.data) {
        onNotify('تم حفظ بيانات المطعم بنجاح وهو قيد المراجعة', 'fa-circle-check');
        onCompleted(res.data);
      } else {
        setErrorMessage(res.message || 'تعذر حفظ بيانات المطعم في قاعدة البيانات.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const inputClass =
    'w-full bg-charcoal border border-gold/30 focus:border-gold rounded-xl px-3.5 py-2.5 text-xs text-white outline-none transition-colors';

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      <div className="p-3 rounded-2xl bg-gold/5 border border-gold/25 text-[11px] text-neutral-300 leading-relaxed flex items-start gap-2">
        <i className="fa-solid fa-store text-gold mt-0.5 shrink-0" />
        <span>
          تم التحقق من جلسة دخولك بنجاح، لكن لا يوجد سجل مطعم مرتبط بحسابك بعد (مثلاً بعد
          تأكيد البريد الإلكتروني). أكمل البيانات التالية لإنشاء سجل المطعم بحالة{' '}
          <strong className="text-gold-light">قيد المراجعة</strong>.
        </span>
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="p-3 rounded-2xl bg-red-500/10 border border-red-500/40 text-xs text-red-200 leading-relaxed"
        >
          {errorMessage}
        </div>
      )}

      <div className="grid sm:grid-cols-2 gap-3.5">
        <div className="space-y-1.5">
          <label htmlFor="cpRestaurantName" className="block text-xs font-bold text-neutral-200">
            اسم المطعم <span className="text-red-400">*</span>
          </label>
          <input
            id="cpRestaurantName"
            type="text"
            value={restaurantName}
            onChange={(e) => setRestaurantName(e.target.value)}
            placeholder="مثال: كافيه سهرانين"
            className={inputClass}
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="cpLegalName" className="block text-xs font-bold text-neutral-200">
            الاسم القانوني (اختياري)
          </label>
          <input
            id="cpLegalName"
            type="text"
            value={legalName}
            onChange={(e) => setLegalName(e.target.value)}
            placeholder="الاسم المسجل بالسجل التجاري"
            className={inputClass}
          />
        </div>

        <div className="space-y-1.5 sm:col-span-2">
          <label htmlFor="cpPhone" className="block text-xs font-bold text-neutral-200">
            رقم الهاتف <span className="text-red-400">*</span>
          </label>
          <input
            id="cpPhone"
            type="tel"
            dir="ltr"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="+20 100 000 0000"
            className={`${inputClass} text-right`}
          />
        </div>
      </div>

      <div className="space-y-1.5">
        <label htmlFor="cpAddress" className="block text-xs font-bold text-neutral-200">
          عنوان المطعم <span className="text-red-400">*</span>
        </label>
        <textarea
          id="cpAddress"
          rows={2}
          value={address}
          onChange={(e) => setAddress(e.target.value)}
          placeholder="المدينة، المنطقة، الشارع، رقم المبنى"
          className={`${inputClass} resize-none`}
        />
      </div>

      <div className="space-y-1.5">
        <label htmlFor="cpDescription" className="block text-xs font-bold text-neutral-200">
          وصف مختصر (اختياري)
        </label>
        <textarea
          id="cpDescription"
          rows={2}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="نبذة عن نوع المطبخ والأطباق"
          className={`${inputClass} resize-none`}
        />
      </div>

      <button
        type="submit"
        disabled={submitting}
        className="w-full py-2.5 rounded-xl bg-gold text-obsidian text-xs font-extrabold hover:bg-gold-light transition-colors shadow disabled:opacity-50"
      >
        <i className="fa-solid fa-paper-plane ml-1.5" />
        {submitting ? 'جاري حفظ البيانات...' : 'حفظ بيانات المطعم وإرسالها للمراجعة'}
      </button>

      <div className="pt-3 border-t border-gold/15 text-center">
        <button
          type="button"
          onClick={onSignOut}
          className="text-xs text-neutral-400 hover:text-gold-light transition-colors"
        >
          <i className="fa-solid fa-right-from-bracket ml-1" />
          تسجيل الخروج
        </button>
      </div>
    </form>
  );
}
