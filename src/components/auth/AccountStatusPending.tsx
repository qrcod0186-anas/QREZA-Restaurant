import type { RestaurantAccountSummary } from '../../types/auth';

interface AccountStatusPendingProps {
  account: RestaurantAccountSummary;
  onBackToLogin: () => void;
}

export function AccountStatusPending({
  account,
  onBackToLogin,
}: AccountStatusPendingProps) {
  return (
    <div className="space-y-4 text-center">
      <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-amber-500/15 border border-amber-500/40 text-amber-300 text-2xl mx-auto">
        <i className="fa-solid fa-hourglass-half" />
      </div>

      <div className="space-y-1.5">
        <span className="inline-block px-3 py-1 rounded-full bg-amber-500/20 border border-amber-500/40 text-amber-200 text-[11px] font-bold">
          Pending — قيد المراجعة
        </span>
        <h3 className="text-base font-extrabold text-white pt-1">
          طلب تسجيل المطعم قيد المراجعة
        </h3>
        <p className="text-xs text-neutral-300 leading-relaxed max-w-md mx-auto">
          تم استلام طلب انضمام المطعم وهو حاليًا قيد المراجعة من قِبل إدارة المنصة. لن
          يتمكن الحساب من الدخول إلى لوحة المطعم إلا بعد اعتماد الطلب رسميًا.
        </p>
      </div>

      <div className="p-4 rounded-2xl bg-obsidian/80 border border-gold/20 text-xs text-right space-y-2">
        <div className="flex justify-between gap-2">
          <span className="text-neutral-400">اسم المطعم:</span>
          <strong className="text-white">{account.restaurantName}</strong>
        </div>
        <div className="flex justify-between gap-2">
          <span className="text-neutral-400">البريد الإلكتروني:</span>
          <strong className="text-gold-light" dir="ltr">
            {account.email}
          </strong>
        </div>
        {account.ownerName && (
          <div className="flex justify-between gap-2">
            <span className="text-neutral-400">المسؤول:</span>
            <strong className="text-white">{account.ownerName}</strong>
          </div>
        )}
        {account.submittedAtDisplay && (
          <div className="flex justify-between gap-2">
            <span className="text-neutral-400">وقت العرض:</span>
            <span className="text-neutral-300">{account.submittedAtDisplay}</span>
          </div>
        )}
      </div>

      {account.isPreviewOnly && (
        <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-200">
          وضع معاينة الواجهة فقط — لم يتم إنشاء سجل فعلي على خادم Supabase في هذه المرحلة.
        </div>
      )}

      <div className="pt-2">
        <button
          type="button"
          onClick={onBackToLogin}
          className="w-full py-2.5 rounded-xl bg-charcoal border border-gold/30 text-gold-light text-xs font-bold hover:bg-gold/15 transition-colors"
        >
          <i className="fa-solid fa-arrow-right ml-1.5" />
          العودة إلى تسجيل الدخول
        </button>
      </div>
    </div>
  );
}
