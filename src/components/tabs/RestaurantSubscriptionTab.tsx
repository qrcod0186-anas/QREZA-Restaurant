import {
  SUBSCRIPTION_OPERATIONAL_NOTE_AR,
  formatBillingInterval,
  formatJsonFeatureList,
  formatPlanPrice,
  getGrantTypeLabelAr,
  getPaymentStatusLabelAr,
} from '../../services/realSubscriptionService';
import type { RestaurantRole } from '../../types/auth';
import type { RestaurantSubscriptionOverview } from '../../types/realSubscription';

interface RestaurantSubscriptionTabProps {
  overview: RestaurantSubscriptionOverview;
  role: RestaurantRole;
  onRefresh?: () => void;
}

function formatDateTimeAr(iso: string | null | undefined): string {
  if (!iso) return 'غير محدد';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'غير محدد';
  return d.toLocaleDateString('ar-EG', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

function getStatusTextClass(status: string): string {
  switch (status) {
    case 'active':
      return 'text-emerald-300';
    case 'pending_payment':
      return 'text-amber-300';
    case 'expired':
    case 'suspended':
    case 'cancelled':
      return 'text-red-300';
    default:
      return 'text-neutral-300';
  }
}

export function RestaurantSubscriptionTab({
  overview,
  role,
  onRefresh,
}: RestaurantSubscriptionTabProps) {
  const {
    state,
    errorMessage,
    currentSubscription,
    history,
    plansError,
    grants,
    payments,
    events,
    latestPaymentForCurrent,
    renewalStatusLabelAr,
  } = overview;

  const isLoading = state === 'loading';
  const hasHardError =
    state === 'unconfigured' ||
    state === 'rls_denied' ||
    state === 'network_error' ||
    state === 'schema_error' ||
    state === 'unknown_error';

  const currentPlan = currentSubscription?.plan ?? null;
  const planDisplayName = currentPlan
    ? currentPlan.name_ar?.trim() || currentPlan.name_en?.trim() || currentPlan.plan_code
    : currentSubscription?.row.plan_id
      ? plansError
        ? 'تعذر تحميل اسم الخطة'
        : 'الخطة المرتبطة غير متاحة'
      : 'لا توجد خطة مرتبطة';

  const priceDisplay = currentPlan
    ? formatPlanPrice(currentPlan.price_amount, currentPlan.currency_code)
    : null;
  const intervalDisplay = currentPlan
    ? formatBillingInterval(
        currentPlan.billing_interval_unit,
        currentPlan.billing_interval_count,
      )
    : null;
  const featuresList = formatJsonFeatureList(currentPlan?.features);
  const limitsList = formatJsonFeatureList(currentPlan?.limits);

  return (
    <div className="space-y-6">
      {/* رأس القسم */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <h3 className="text-xl font-extrabold text-white">اشتراك المطعم</h3>
          <p className="text-xs text-neutral-400 leading-relaxed">
            بيانات الاشتراك والمدفوعات والمنح مقروءة مباشرة من قاعدة بيانات Supabase وفق
            صلاحيات حسابك (قراءة فقط — الإدارة والتجديد والمنح تتم من QREZA Admin).
          </p>
        </div>
        {onRefresh && (
          <button
            type="button"
            disabled={isLoading}
            onClick={onRefresh}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-charcoal border border-gold/35 text-gold-light text-xs font-bold hover:bg-gold/10 transition-colors disabled:opacity-50 whitespace-nowrap"
          >
            {isLoading ? 'جاري التحديث...' : 'تحديث بيانات الاشتراك'}
          </button>
        )}
      </div>

      {/* تنويه استمرارية التشغيل */}
      <div className="p-4 rounded-2xl bg-obsidian/70 border border-gold/25 text-xs sm:text-sm text-neutral-200 leading-relaxed">
        {SUBSCRIPTION_OPERATIONAL_NOTE_AR}
      </div>

      {/* تنويه صلاحية الموظف */}
      {role !== 'owner' && state === 'rls_denied' && (
        <div
          role="alert"
          className="p-5 rounded-2xl bg-amber-500/10 border border-amber-500/40 text-sm text-amber-100 space-y-1.5"
        >
          <div className="font-extrabold">لا تتوفر صلاحية قراءة الاشتراك لهذا الحساب</div>
          <p className="text-xs leading-relaxed opacity-95">
            سياسات الأمان (RLS) في قاعدة البيانات لا تتيح لهذا الدور عرض بيانات الاشتراك.
            يمكنك متابعة مهامك التشغيلية المعتادة دون انقطاع.
          </p>
        </div>
      )}

      {/* حالة التحميل */}
      {isLoading && (
        <div className="p-6 rounded-2xl bg-obsidian/80 border border-gold/20 text-sm text-neutral-300 text-center">
          جاري قراءة بيانات اشتراك المطعم من Supabase...
        </div>
      )}

      {/* حالات الخطأ المميزة بوضوح */}
      {!isLoading && hasHardError && !(role !== 'owner' && state === 'rls_denied') && (
        <div
          role="alert"
          className={`p-5 rounded-2xl border space-y-2 ${
            state === 'unconfigured' || state === 'network_error'
              ? 'bg-amber-500/10 border-amber-500/40 text-amber-100'
              : 'bg-red-500/10 border-red-500/40 text-red-100'
          }`}
        >
          <div className="text-base font-extrabold">
            {state === 'unconfigured'
              ? 'اتصال Supabase غير مضبوط'
              : state === 'rls_denied'
                ? 'غير مسموح بقراءة بيانات الاشتراك (RLS)'
                : state === 'network_error'
                  ? 'تعذر الاتصال بقاعدة البيانات'
                  : state === 'schema_error'
                    ? 'خطأ في أسماء الأعمدة أو العلاقات'
                    : 'تعذر تحميل بيانات الاشتراك'}
          </div>
          <p className="text-sm leading-relaxed opacity-95">
            {errorMessage || 'حالة الاشتراك غير معروفة حاليًا.'}
          </p>
          <p className="text-xs opacity-85">
            لن يُفترض أن الاشتراك فعال أو منتهٍ بسبب هذا الخطأ، وتظل جميع وظائف المطعم
            التشغيلية متاحة بالكامل.
          </p>
          {onRefresh && (
            <button
              type="button"
              onClick={onRefresh}
              className="mt-2 min-h-[40px] px-4 py-2 rounded-xl bg-obsidian/80 border border-current/40 text-xs font-bold hover:bg-black/30"
            >
              إعادة المحاولة
            </button>
          )}
        </div>
      )}

      {/* عدم وجود اشتراك مسجل للمطعم */}
      {!isLoading && state === 'no_subscription' && (
        <div className="p-6 rounded-2xl bg-obsidian/80 border border-gold/25 space-y-2">
          <h4 className="text-base font-extrabold text-gold-light">
            بيانات الاشتراك غير متاحة حاليًا
          </h4>
          <p className="text-sm text-neutral-300 leading-relaxed">
            لا يوجد سجل اشتراك مرتبط بهذا المطعم في قاعدة البيانات حتى الآن. لا يتم إنشاء
            اشتراك تلقائي أو افتراض وجود خطة مجانية من داخل تطبيق المطعم.
          </p>
        </div>
      )}

      {/* عرض الاشتراك الفعلي */}
      {!isLoading && state === 'ready' && currentSubscription && (
        <section className="space-y-5">
          {/* تنبيه خاص عند انتهاء الاشتراك أو إيقافه أو إلغائه */}
          {(currentSubscription.normalizedStatus === 'expired' ||
            currentSubscription.normalizedStatus === 'suspended' ||
            currentSubscription.normalizedStatus === 'cancelled') && (
            <div
              role="alert"
              className="p-5 rounded-2xl bg-red-500/10 border border-red-500/40 text-red-100 space-y-1.5"
            >
              <div className="text-base font-extrabold">
                حالة الاشتراك: {currentSubscription.statusLabelAr}
              </div>
              <p className="text-sm leading-relaxed opacity-95">
                لا يتم إيقاف دخول الكاشير أو الويتر، ولا تتعطل إدارة المنيو أو الطاولات أو
                QR، وتستمر متابعة وإغلاق الجلسات والفواتير القائمة بشكل طبيعي. منع طلبات
                العملاء الجديدة يُفرض من قاعدة البيانات (Supabase) فقط.
              </p>
            </div>
          )}

          {/* خطأ قراءة الخطة المرتبطة */}
          {(plansError || currentSubscription.missingPlan) && (
            <div
              role="alert"
              className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/40 text-amber-100 text-xs sm:text-sm"
            >
              {plansError
                ? `تعذر تحميل تفاصيل الخطة المرتبطة من جدول subscription_plans: ${plansError.message}`
                : 'سجل الاشتراك يشير إلى plan_id غير موجود أو غير متاح للقراءة في جدول subscription_plans.'}
            </div>
          )}

          {/* الشبكة الأساسية لمعلومات الاشتراك */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="p-4 rounded-2xl bg-obsidian/85 border border-gold/25 space-y-1">
              <div className="text-xs text-neutral-400">اسم الخطة الحالية</div>
              <div className="text-lg font-extrabold text-gold-light">{planDisplayName}</div>
              <div className="text-[11px] text-neutral-400">
                {currentSubscription.sourceLabelAr}
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-obsidian/85 border border-gold/25 space-y-1">
              <div className="text-xs text-neutral-400">حالة الاشتراك</div>
              <div
                className={`text-lg font-extrabold ${getStatusTextClass(currentSubscription.normalizedStatus)}`}
              >
                {currentSubscription.statusLabelAr}
              </div>
              <div className="text-[11px] text-neutral-400">{renewalStatusLabelAr}</div>
            </div>

            <div className="p-4 rounded-2xl bg-obsidian/85 border border-gold/25 space-y-1">
              <div className="text-xs text-neutral-400">تاريخ البداية والانتهاء</div>
              <div className="text-sm font-bold text-white tabular-nums">
                {formatDateTimeAr(currentSubscription.row.starts_at)}
              </div>
              <div className="text-xs text-neutral-400 tabular-nums">
                ينتهي: {formatDateTimeAr(currentSubscription.row.ends_at)}
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-obsidian/85 border border-gold/25 space-y-1">
              <div className="text-xs text-neutral-400">المدة المتبقية</div>
              <div className="text-lg font-extrabold text-white tabular-nums">
                {currentSubscription.remaining.labelAr}
              </div>
              <div className="text-[11px] text-neutral-400">
                محسوبة من التواريخ المسجلة
              </div>
            </div>
          </div>

          {/* السعر وحالة الدفع والمزايا والحدود */}
          <div className="grid md:grid-cols-2 gap-4">
            <div className="p-5 rounded-2xl bg-obsidian/80 border border-white/10 space-y-3 text-sm">
              <h4 className="font-bold text-gold-light">تفاصيل الخطة والدفع</h4>
              <div className="space-y-2 text-xs sm:text-sm">
                <div className="flex justify-between gap-3 border-b border-white/5 pb-2">
                  <span className="text-neutral-400">سعر الخطة</span>
                  <strong className="text-white tabular-nums">
                    {priceDisplay ?? 'غير متاح'}
                    {intervalDisplay ? ` / ${intervalDisplay}` : ''}
                  </strong>
                </div>
                <div className="flex justify-between gap-3 border-b border-white/5 pb-2">
                  <span className="text-neutral-400">حالة الدفع</span>
                  <strong className="text-white">
                    {payments.errorCode
                      ? 'غير متاح وفق الصلاحيات'
                      : latestPaymentForCurrent
                        ? getPaymentStatusLabelAr(latestPaymentForCurrent.status)
                        : 'لا توجد دفعة مسجلة'}
                  </strong>
                </div>
                {latestPaymentForCurrent && !payments.errorCode && (
                  <div className="flex justify-between gap-3 border-b border-white/5 pb-2">
                    <span className="text-neutral-400">قيمة آخر دفعة</span>
                    <strong className="text-gold-light tabular-nums">
                      {formatPlanPrice(
                        latestPaymentForCurrent.amount,
                        latestPaymentForCurrent.currency_code,
                      ) ?? 'غير محدد'}
                    </strong>
                  </div>
                )}
                <div className="flex justify-between gap-3">
                  <span className="text-neutral-400">حالة التجديد</span>
                  <strong className="text-neutral-200">{renewalStatusLabelAr}</strong>
                </div>
                {currentSubscription.row.admin_note && (
                  <div className="pt-2 border-t border-white/5 text-xs text-neutral-300 leading-relaxed">
                    <span className="text-neutral-400">ملاحظة الإدارة: </span>
                    {currentSubscription.row.admin_note}
                  </div>
                )}
              </div>
            </div>

            <div className="p-5 rounded-2xl bg-obsidian/80 border border-white/10 space-y-3 text-sm">
              <h4 className="font-bold text-gold-light">المزايا والحدود</h4>
              {featuresList.length === 0 && limitsList.length === 0 ? (
                <p className="text-xs text-neutral-400 leading-relaxed">
                  لا توجد تفاصيل مزايا أو حدود مسجلة لهذه الخطة في قاعدة البيانات حاليًا.
                </p>
              ) : (
                <div className="space-y-3 text-xs sm:text-sm">
                  {featuresList.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="text-xs font-bold text-neutral-400">المزايا</div>
                      <ul className="space-y-1 text-neutral-200">
                        {featuresList.map((item) => (
                          <li key={item}>• {item}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {limitsList.length > 0 && (
                    <div className="space-y-1.5 pt-2 border-t border-white/5">
                      <div className="text-xs font-bold text-neutral-400">الحدود</div>
                      <ul className="space-y-1 text-neutral-200 tabular-nums">
                        {limitsList.map((item) => (
                          <li key={item}>• {item}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* سجل الاشتراكات السابقة */}
      {!isLoading && (state === 'ready' || state === 'no_subscription') && (
        <section className="space-y-3 border-t border-gold/15 pt-5">
          <h4 className="text-base font-extrabold text-white">سجل الاشتراكات</h4>
          {history.length === 0 ? (
            <div className="p-4 rounded-2xl bg-obsidian/60 border border-white/10 text-xs text-neutral-400">
              لا توجد اشتراكات مسجلة في السجل.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-gold/20 bg-obsidian/70">
              <table className="w-full text-right text-xs sm:text-sm min-w-[640px]">
                <thead className="bg-obsidian text-gold-light border-b border-gold/20">
                  <tr>
                    <th className="px-4 py-3 font-bold">الخطة</th>
                    <th className="px-4 py-3 font-bold">المصدر</th>
                    <th className="px-4 py-3 font-bold">الحالة</th>
                    <th className="px-4 py-3 font-bold">تاريخ البداية</th>
                    <th className="px-4 py-3 font-bold">تاريخ الانتهاء</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5 text-neutral-200">
                  {history.map((item) => {
                    const name = item.plan
                      ? item.plan.name_ar?.trim() ||
                        item.plan.name_en?.trim() ||
                        item.plan.plan_code
                      : item.row.plan_id
                        ? 'خطة غير متاحة'
                        : 'بدون خطة';
                    return (
                      <tr key={item.row.id} className="hover:bg-white/[0.02]">
                        <td className="px-4 py-3 font-bold text-white">{name}</td>
                        <td className="px-4 py-3">{item.sourceLabelAr}</td>
                        <td
                          className={`px-4 py-3 font-semibold ${getStatusTextClass(item.normalizedStatus)}`}
                        >
                          {item.statusLabelAr}
                        </td>
                        <td className="px-4 py-3 tabular-nums">
                          {formatDateTimeAr(item.row.starts_at)}
                        </td>
                        <td className="px-4 py-3 tabular-nums">
                          {formatDateTimeAr(item.row.ends_at)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* سجل المدفوعات */}
      {!isLoading && (state === 'ready' || state === 'no_subscription') && (
        <section className="space-y-3 border-t border-gold/15 pt-5">
          <h4 className="text-base font-extrabold text-white">سجل المدفوعات</h4>
          {payments.errorCode ? (
            <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/35 text-xs text-amber-100">
              {payments.errorMessage}
            </div>
          ) : payments.rows.length === 0 ? (
            <div className="p-4 rounded-2xl bg-obsidian/60 border border-white/10 text-xs text-neutral-400">
              لا توجد مدفوعات مسجلة لهذا المطعم.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-gold/20 bg-obsidian/70">
              <table className="w-full text-right text-xs sm:text-sm min-w-[600px]">
                <thead className="bg-obsidian text-gold-light border-b border-gold/20">
                  <tr>
                    <th className="px-4 py-3 font-bold">المبلغ</th>
                    <th className="px-4 py-3 font-bold">الحالة</th>
                    <th className="px-4 py-3 font-bold">المزود</th>
                    <th className="px-4 py-3 font-bold">المرجع</th>
                    <th className="px-4 py-3 font-bold">تاريخ الدفع</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5 text-neutral-200">
                  {payments.rows.map((p) => (
                    <tr key={p.id} className="hover:bg-white/[0.02]">
                      <td className="px-4 py-3 tabular-nums font-bold text-gold-light">
                        {formatPlanPrice(p.amount, p.currency_code) ?? 'غير محدد'}
                      </td>
                      <td className="px-4 py-3">{getPaymentStatusLabelAr(p.status)}</td>
                      <td className="px-4 py-3">{p.provider_code || '—'}</td>
                      <td className="px-4 py-3 tabular-nums text-xs" dir="ltr">
                        {p.provider_reference || '—'}
                      </td>
                      <td className="px-4 py-3 tabular-nums">
                        {formatDateTimeAr(p.paid_at || p.created_at)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* سجل المنح */}
      {!isLoading &&
        (state === 'ready' || state === 'no_subscription') &&
        (grants.rows.length > 0 || grants.errorCode) && (
          <section className="space-y-3 border-t border-gold/15 pt-5">
            <h4 className="text-base font-extrabold text-white">سجل المنح</h4>
            {grants.errorCode ? (
              <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/35 text-xs text-amber-100">
                {grants.errorMessage}
              </div>
            ) : (
              <div className="overflow-x-auto rounded-2xl border border-gold/20 bg-obsidian/70">
                <table className="w-full text-right text-xs sm:text-sm min-w-[560px]">
                  <thead className="bg-obsidian text-gold-light border-b border-gold/20">
                    <tr>
                      <th className="px-4 py-3 font-bold">نوع المنحة</th>
                      <th className="px-4 py-3 font-bold">تاريخ البداية</th>
                      <th className="px-4 py-3 font-bold">تاريخ الانتهاء</th>
                      <th className="px-4 py-3 font-bold">السبب</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5 text-neutral-200">
                    {grants.rows.map((g) => (
                      <tr key={g.id} className="hover:bg-white/[0.02]">
                        <td className="px-4 py-3 font-bold text-white">
                          {getGrantTypeLabelAr(g.grant_type)}
                        </td>
                        <td className="px-4 py-3 tabular-nums">
                          {formatDateTimeAr(g.starts_at)}
                        </td>
                        <td className="px-4 py-3 tabular-nums">
                          {formatDateTimeAr(g.ends_at)}
                        </td>
                        <td className="px-4 py-3 text-xs text-neutral-300">
                          {g.reason || '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

      {/* سجل أحداث التدقيق (قابل للطي) */}
      {!isLoading &&
        (state === 'ready' || state === 'no_subscription') &&
        (events.rows.length > 0 || events.errorCode) && (
          <details className="rounded-2xl bg-obsidian/60 border border-white/10 p-4">
            <summary className="text-sm font-bold text-gold-light cursor-pointer">
              سجل أحداث الاشتراك ({events.errorCode ? 'غير متاح' : events.rows.length})
            </summary>
            <div className="pt-3 space-y-2 text-xs">
              {events.errorCode ? (
                <p className="text-amber-200">{events.errorMessage}</p>
              ) : (
                events.rows.map((ev) => (
                  <div
                    key={ev.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-2 border-b border-white/5 last:border-b-0"
                  >
                    <span className="font-semibold text-white">{ev.event_type}</span>
                    <span className="text-neutral-400 tabular-nums">
                      {formatDateTimeAr(ev.created_at)}
                    </span>
                  </div>
                ))
              )}
            </div>
          </details>
        )}
    </div>
  );
}
