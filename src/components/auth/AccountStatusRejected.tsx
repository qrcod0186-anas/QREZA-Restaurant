import type { RestaurantAccountSummary } from '../../types/auth';

interface AccountStatusRejectedProps {
  account: RestaurantAccountSummary;
  onNavigateRegister: () => void;
  onBackToLogin: () => void;
}

export function AccountStatusRejected({
  account,
  onNavigateRegister,
  onBackToLogin,
}: AccountStatusRejectedProps) {
  return (
    <div className="space-y-4 text-center">
      <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-red-500/15 border border-red-500/40 text-red-300 text-2xl mx-auto">
        <i className="fa-solid fa-circle-xmark" />
      </div>

      <div className="space-y-1.5">
        <span className="inline-block px-3 py-1 rounded-full bg-red-500/20 border border-red-500/40 text-red-200 text-[11px] font-bold">
          Rejected — طلب مرفوض
        </span>
        <h3 className="text-base font-extrabold text-white pt-1">
          نأسف، تم رفض طلب تسجيل المطعم
        </h3>
        <p className="text-xs text-neutral-300 leading-relaxed max-w-md mx-auto">
          لا يمكن الدخول إلى لوحة المطعم بهذا الحساب في الوقت الحالي. يرجى مراجعة سبب
          الرفض أدناه.
        </p>
      </div>

      <div className="p-4 rounded-2xl bg-red-500/10 border border-red-500/35 text-xs text-right space-y-1.5">
        <div className="font-bold text-red-200 flex items-center gap-1.5">
          <i className="fa-solid fa-circle-exclamation" />
          سبب الرفض
        </div>
        <p className="text-red-100/90 leading-relaxed">
          {account.rejectionReason ||
            'لم يتم اعتماد الطلب لعدم استيفاء متطلبات التحقق المطلوبة.'}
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

      <div className="space-y-2 pt-2">
        <button
          type="button"
          onClick={onNavigateRegister}
          className="w-full py-2.5 rounded-xl bg-gold text-obsidian text-xs font-extrabold hover:bg-gold-light transition-colors"
        >
          <i className="fa-solid fa-pen-to-square ml-1.5" />
          تقديم طلب تسجيل جديد
        </button>
        <button
          type="button"
          onClick={onBackToLogin}
          className="w-full py-2.5 rounded-xl bg-charcoal border border-gold/30 text-neutral-300 text-xs font-bold hover:bg-white/5 transition-colors"
        >
          العودة إلى تسجيل الدخول
        </button>
      </div>
    </div>
  );
}
