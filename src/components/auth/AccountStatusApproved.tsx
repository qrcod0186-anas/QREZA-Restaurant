import type { RestaurantAccountSummary } from '../../types/auth';

interface AccountStatusApprovedProps {
  account: RestaurantAccountSummary;
  onEnterDashboard: () => void;
  onBackToLogin: () => void;
}

export function AccountStatusApproved({
  account,
  onEnterDashboard,
  onBackToLogin,
}: AccountStatusApprovedProps) {
  return (
    <div className="space-y-4 text-center">
      <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-2xl mx-auto">
        <i className="fa-solid fa-circle-check" />
      </div>

      <div className="space-y-1.5">
        <span className="inline-block px-3 py-1 rounded-full bg-emerald-500/20 border border-emerald-500/40 text-emerald-200 text-[11px] font-bold">
          Approved — حساب معتمد
        </span>
        <h3 className="text-base font-extrabold text-white pt-1">
          تم اعتماد حساب المطعم بنجاح
        </h3>
        <p className="text-xs text-neutral-300 leading-relaxed max-w-md mx-auto">
          حسابك معتمد ونشط، ويمكنك الآن الدخول إلى لوحة إدارة المطعم لمتابعة الطلبات
          والمنيو والطاولات والإعدادات.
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
        <div className="flex justify-between gap-2">
          <span className="text-neutral-400">حالة الاعتماد:</span>
          <strong className="text-emerald-300">معتمد ومسموح بالدخول</strong>
        </div>
      </div>

      {account.isPreviewOnly && (
        <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-200">
          وضع معاينة الواجهة فقط — هذه الحالة ليست مصادقة حقيقية ولا تتصل بـ Supabase.
        </div>
      )}

      <div className="space-y-2 pt-2">
        <button
          type="button"
          onClick={onEnterDashboard}
          className="w-full py-2.5 rounded-xl bg-gold text-obsidian text-xs font-extrabold hover:bg-gold-light transition-colors shadow"
        >
          <i className="fa-solid fa-store ml-1.5" />
          الدخول إلى لوحة المطعم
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
