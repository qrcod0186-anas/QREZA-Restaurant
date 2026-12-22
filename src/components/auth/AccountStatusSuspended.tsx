import type { RestaurantAccountSummary } from '../../types/auth';

interface AccountStatusSuspendedProps {
  account: RestaurantAccountSummary;
  onBackToLogin: () => void;
}

export function AccountStatusSuspended({
  account,
  onBackToLogin,
}: AccountStatusSuspendedProps) {
  return (
    <div className="space-y-4 text-center">
      <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-neutral-500/20 border border-neutral-400/45 text-neutral-200 text-2xl mx-auto">
        <i className="fa-solid fa-ban" />
      </div>

      <div className="space-y-1.5">
        <span className="inline-block px-3 py-1 rounded-full bg-neutral-500/25 border border-neutral-400/45 text-neutral-100 text-[11px] font-bold">
          Suspended — حساب معطل
        </span>
        <h3 className="text-base font-extrabold text-white pt-1">
          تم تعطيل هذا الحساب من الإدارة
        </h3>
        <p className="text-xs text-neutral-300 leading-relaxed max-w-md mx-auto">
          الوصول إلى لوحة إدارة المطعم موقوف حاليًا لهذا الحساب.
        </p>
      </div>

      <div className="p-4 rounded-2xl bg-neutral-800/70 border border-neutral-500/40 text-xs text-right space-y-1.5">
        <div className="font-bold text-neutral-100 flex items-center gap-1.5">
          <i className="fa-solid fa-triangle-exclamation text-amber-300" />
          رسالة توضيحية
        </div>
        <p className="text-neutral-200 leading-relaxed">
          {account.suspensionMessage ||
            'تم تعطيل الحساب من قِبل الإدارة. يرجى التواصل مع الدعم الفني لمراجعة حالة الحساب وإعادة تفعيله.'}
        </p>
      </div>

      <div className="p-3.5 rounded-2xl bg-obsidian/80 border border-gold/20 text-xs text-right space-y-1.5">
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
      </div>

      {account.isPreviewOnly && (
        <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-200">
          وضع معاينة الواجهة فقط — هذه الحالة للعرض وليست متصلة بقاعدة بيانات.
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
