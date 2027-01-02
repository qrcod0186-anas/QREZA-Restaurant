import { useState } from 'react';
import { PAID_DURATIONS } from '../../constants/plansCatalog';
import { plansService } from '../../services/plansService';
import type {
  BillingDurationMonths,
  SelectedPlanIntent,
  SubscriptionPlan,
} from '../../types/subscription';

interface PricingViewProps {
  selectedPlan?: SelectedPlanIntent | null;
  onSelectPlan: (intent: SelectedPlanIntent) => void;
  onNavigateLanding: () => void;
  onNavigateLogin: () => void;
  onNavigateRegister: () => void;
}

export function PricingView({
  selectedPlan,
  onSelectPlan,
  onNavigateLanding,
  onNavigateLogin,
  onNavigateRegister,
}: PricingViewProps) {
  const [selectedDuration, setSelectedDuration] = useState<BillingDurationMonths>(
    selectedPlan && selectedPlan.planCode !== 'free'
      ? selectedPlan.durationMonths
      : 1,
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const plans = plansService.getAllPlans();

  const handleChoosePlan = (plan: SubscriptionPlan) => {
    setErrorMsg(null);
    const effectiveDuration: BillingDurationMonths = plan.isFree ? 1 : selectedDuration;
    const res = plansService.buildSelectedPlanIntent(
      plan.code,
      effectiveDuration,
      'public_pricing',
    );
    if (!res.ok || !res.data) {
      setErrorMsg(res.message || 'تعذر اختيار هذه الخطة حاليًا.');
      return;
    }
    onSelectPlan(res.data);
  };

  return (
    <div className="w-full min-h-screen bg-obsidian text-neutral-100 flex flex-col">
      {/* شريط علوي موحد */}
      <header className="w-full border-b border-gold/20 bg-obsidian/95 backdrop-blur-md sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4 sm:gap-8">
          <button
            type="button"
            onClick={onNavigateLanding}
            className="text-lg font-extrabold text-gold-gradient whitespace-nowrap shrink-0"
          >
            QREZA Restaurant
          </button>

          <nav className="hidden md:flex items-center gap-6 text-sm font-semibold text-neutral-300">
            <button
              type="button"
              onClick={onNavigateLanding}
              className="hover:text-gold-light transition-colors whitespace-nowrap shrink-0"
            >
              الرئيسية
            </button>
            <span className="text-gold-light whitespace-nowrap shrink-0">
              الخطط والأسعار
            </span>
            <button
              type="button"
              onClick={onNavigateLogin}
              className="hover:text-gold-light transition-colors whitespace-nowrap shrink-0"
            >
              تسجيل الدخول
            </button>
          </nav>

          <button
            type="button"
            onClick={onNavigateRegister}
            className="px-4 py-2 rounded-xl bg-gold text-obsidian text-xs sm:text-sm font-extrabold hover:bg-gold-light transition-colors whitespace-nowrap shrink-0"
          >
            إنشاء حساب مطعم
          </button>
        </div>
      </header>

      <main className="max-w-6xl mx-auto w-full px-4 sm:px-6 py-8 sm:py-12 space-y-10 flex-grow">
        {/* العنوان ومُحدّد المدة */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <h1 className="text-2xl sm:text-4xl font-extrabold text-white">
              خطط وأسعار <span className="text-gold-gradient">QREZA Restaurant</span>
            </h1>
            <p className="text-sm sm:text-base text-neutral-300 leading-relaxed">
              جميع الخطط متاحة للاطلاع دون تسجيل دخول والأسعار بالجنيه المصري. اختر المدة
              لتحديث الأسعار تلقائيًا، وسيتم حفظ اختيارك عند الانتقال إلى إنشاء حساب المطعم.
            </p>
          </div>

          <div
            className="inline-flex items-center gap-1 p-1.5 rounded-2xl bg-slatePanel border border-gold/25 self-start overflow-x-auto max-w-full"
            role="group"
            aria-label="اختيار مدة الاشتراك"
          >
            {PAID_DURATIONS.map((duration) => {
              const active = selectedDuration === duration;
              return (
                <button
                  key={duration}
                  type="button"
                  onClick={() => setSelectedDuration(duration)}
                  className={`min-h-[42px] px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-gold text-obsidian'
                      : 'text-neutral-300 hover:text-gold-light hover:bg-white/5'
                  }`}
                >
                  {plansService.getDurationShortLabelAr(duration)}
                </button>
              );
            })}
          </div>
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="p-4 rounded-2xl bg-red-500/10 border border-red-500/40 text-sm text-red-200"
          >
            {errorMsg}
          </div>
        )}

        {/* بطاقات الخطط */}
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5 items-stretch">
          {plans.map((plan) => {
            const effectiveDuration: BillingDurationMonths = plan.isFree
              ? 1
              : selectedDuration;
            const price = plansService.getPlanPrice(plan.code, effectiveDuration) ?? 0;
            const isSelected =
              selectedPlan?.planCode === plan.code &&
              selectedPlan?.durationMonths === effectiveDuration;

            return (
              <div
                key={plan.code}
                className={`p-6 rounded-3xl flex flex-col justify-between gap-6 border transition-colors ${
                  plan.isPopular || isSelected
                    ? 'bg-slatePanel border-gold/60'
                    : 'bg-charcoal border-white/10 hover:border-gold/35'
                }`}
              >
                <div className="space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="text-xs text-neutral-400">
                        {plan.isFree ? 'تجربة البداية' : 'خطة مدفوعة'}
                        {plan.isPopular ? ' · الأكثر اختيارًا' : ''}
                      </div>
                      <h2 className="text-xl font-extrabold text-white mt-0.5">
                        الخطة {plan.nameAr}
                      </h2>
                    </div>
                    <div className="text-left shrink-0">
                      <div className="text-xs text-neutral-400">حد البطاقات</div>
                      <div className="text-lg font-extrabold text-gold-light tabular-nums">
                        {plan.maxCards} بطاقات
                      </div>
                    </div>
                  </div>

                  <p className="text-xs text-neutral-400 leading-relaxed">
                    {plan.shortSubtitleAr}
                  </p>

                  <div className="py-4 border-y border-white/10">
                    <div className="flex items-baseline gap-2">
                      <span className="text-3xl font-extrabold text-white tabular-nums">
                        {price}
                      </span>
                      <span className="text-sm font-bold text-gold-light">ج.م</span>
                    </div>
                    <div className="text-xs text-neutral-400 mt-1">
                      {plan.isFree
                        ? 'لمدة شهر واحد فقط (تُفعّل تلقائيًا عند رفض الخطة المدفوعة وقبول الحساب)'
                        : `لمدة ${plansService.getDurationLabelAr(effectiveDuration)} — تُبدأ من تاريخ تفعيل الإدارة`}
                    </div>
                  </div>

                  <ul className="space-y-2.5 text-sm text-neutral-200">
                    {plan.featuresAr.map((feat) => (
                      <li key={feat} className="leading-relaxed">
                        • {feat}
                      </li>
                    ))}
                  </ul>
                </div>

                <button
                  type="button"
                  onClick={() => handleChoosePlan(plan)}
                  className={`w-full min-h-[46px] px-4 py-2.5 rounded-xl text-sm font-extrabold transition-colors whitespace-nowrap ${
                    plan.isPopular || isSelected
                      ? 'bg-gold text-obsidian hover:bg-gold-light'
                      : 'bg-slatePanel border border-gold/40 text-gold-light hover:bg-gold/15'
                  }`}
                >
                  {isSelected
                    ? 'تم اختيار هذه الخطة — متابعة التسجيل'
                    : `اختيار الخطة ${plan.nameAr}`}
                </button>
              </div>
            );
          })}
        </div>

        {/* جدول المقارنة الكامل لجميع المدد */}
        <section className="space-y-4">
          <div className="space-y-1">
            <h2 className="text-xl font-extrabold text-white">جدول الأسعار الكامل</h2>
            <p className="text-xs text-neutral-400">
              الأسعار الرسمية بالجنيه المصري — لا يمكن للمالك تعديل أسعار الخطط العامة.
            </p>
          </div>
          <div className="overflow-x-auto rounded-2xl border border-gold/25 bg-slatePanel/75">
            <table className="w-full text-right text-sm min-w-[600px]">
              <thead className="bg-obsidian/90 text-gold-light border-b border-gold/20">
                <tr>
                  <th className="px-4 py-3.5 font-bold">الخطة</th>
                  <th className="px-4 py-3.5 font-bold">البطاقات</th>
                  <th className="px-4 py-3.5 font-bold">شهر</th>
                  <th className="px-4 py-3.5 font-bold">3 شهور</th>
                  <th className="px-4 py-3.5 font-bold">6 شهور</th>
                  <th className="px-4 py-3.5 font-bold">12 شهر</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5 text-neutral-200">
                {plans.map((plan) => (
                  <tr key={plan.code} className="hover:bg-white/[0.02]">
                    <td className="px-4 py-3.5 font-bold text-white">{plan.nameAr}</td>
                    <td className="px-4 py-3.5 tabular-nums">{plan.maxCards}</td>
                    <td className="px-4 py-3.5 tabular-nums">
                      {plan.pricesByDuration[1] ?? '—'}
                    </td>
                    <td className="px-4 py-3.5 tabular-nums">
                      {plan.pricesByDuration[3] ?? '—'}
                    </td>
                    <td className="px-4 py-3.5 tabular-nums">
                      {plan.pricesByDuration[6] ?? '—'}
                    </td>
                    <td className="px-4 py-3.5 tabular-nums font-bold text-gold-light">
                      {plan.pricesByDuration[12] ?? '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* تنويه السياسات */}
        <section className="p-5 sm:p-6 rounded-2xl bg-charcoal border border-gold/20 space-y-2 text-sm text-neutral-300 leading-relaxed">
          <h3 className="font-bold text-gold-light">سياسة تفعيل الخطط والاشتراكات</h3>
          <p>
            • لا تتفعل أي خطة مدفوعة قبل موافقة الإدارة، وتبدأ مدتها من تاريخ تفعيلها إداريًا.
          </p>
          <p>
            • إذا اعتمدت الإدارة حساب المطعم ورفضت الخطة المدفوعة، تُفعّل الخطة المجانية
            تلقائيًا (4 بطاقات لمدة شهر واحد من تاريخ تفعيل الحساب).
          </p>
          <p>
            • بعد انتهاء الاشتراك تُمنح مهلة سماح 3 أيام تستمر خلالها الخدمة، ولا تُحذف بيانات
            المطعم أو الطاولات أو QR أو الفواتير بعد انتهاء المهلة.
          </p>
        </section>

        {/* أزرار سفلية للتنقل */}
        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <button
            type="button"
            onClick={onNavigateLanding}
            className="min-h-[44px] px-5 py-2.5 rounded-xl bg-charcoal border border-white/15 text-neutral-200 text-sm font-bold hover:border-gold/40"
          >
            العودة للصفحة التعريفية
          </button>
          <button
            type="button"
            onClick={onNavigateLogin}
            className="min-h-[44px] px-5 py-2.5 rounded-xl bg-slatePanel border border-gold/35 text-gold-light text-sm font-bold hover:bg-gold/10"
          >
            تسجيل الدخول
          </button>
        </div>
      </main>
    </div>
  );
}
