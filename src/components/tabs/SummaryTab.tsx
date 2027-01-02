import {
  calculateTotals,
  flattenOrderItems,
  getActiveInvoices,
  getUnprocessedBatches,
} from '../../utils/invoiceEngine';
import type { AppState } from '../../types/admin';
import type { RestaurantSubscriptionOverview } from '../../types/realSubscription';

interface SummaryTabProps {
  state: AppState;
  subscriptionOverview?: RestaurantSubscriptionOverview | null;
  onOpenSubscriptions?: () => void;
}

interface StatCardProps {
  title: string;
  value: string | number;
  icon: string;
  colorClass: string;
}

function StatCard({ title, value, icon, colorClass }: StatCardProps) {
  return (
    <div className="p-4 rounded-2xl bg-obsidian/80 border border-gold/25 flex items-center justify-between">
      <div>
        <div className="text-[11px] text-neutral-400">{title}</div>
        <div className={`text-xl font-extrabold ${colorClass} mt-1 tabular-nums`}>{value}</div>
      </div>
      <i className={`fa-solid ${icon} text-2xl opacity-30 ${colorClass}`} />
    </div>
  );
}

export function SummaryTab({
  state,
  subscriptionOverview,
  onOpenSubscriptions,
}: SummaryTabProps) {
  const activeInvoices = getActiveInvoices(state);
  const newBatchesCount = activeInvoices.reduce(
    (sum, inv) => sum + getUnprocessedBatches(inv).length,
    0,
  );
  const prepOrders = activeInvoices.filter((o) => o.status === 'preparing').length;
  const billOrders = activeInvoices.filter((o) => o.status === 'bill_requested').length;
  const pendingCalls = state.waiterCalls.filter((c) => c.status === 'pending').length;

  const activeValue = activeInvoices.reduce(
    (sum, o) => sum + calculateTotals(state, flattenOrderItems(o), o.couponCode).grandTotal,
    0,
  );
  const closedValue = state.closedInvoices.reduce(
    (sum, snap) => sum + snap.totals.grandTotal,
    0,
  );
  const totalValue = activeValue + closedValue;

  const currentSub = subscriptionOverview?.currentSubscription ?? null;
  const subStatus = currentSub?.normalizedStatus ?? 'unknown';
  const showNonActiveAlert =
    subscriptionOverview?.state === 'ready' &&
    (subStatus === 'expired' || subStatus === 'suspended' || subStatus === 'cancelled');

  const summaryPlanTitle = (() => {
    if (!subscriptionOverview) return null;
    if (subscriptionOverview.state === 'loading') return 'جاري التحميل من Supabase...';
    if (subscriptionOverview.state === 'unconfigured') return 'اتصال Supabase غير مضبوط';
    if (subscriptionOverview.state === 'rls_denied') return 'غير متاح وفق الصلاحيات (RLS)';
    if (subscriptionOverview.state === 'network_error') return 'تعذر الاتصال (الحالة غير معروفة)';
    if (subscriptionOverview.state === 'schema_error') return 'تعذر قراءة الأعمدة أو العلاقات';
    if (subscriptionOverview.state === 'unknown_error') return 'تعذر التحقق (الحالة غير معروفة)';
    if (subscriptionOverview.state === 'no_subscription') return 'لا يوجد اشتراك مسجل';
    if (!currentSub) return 'الحالة غير معروفة';
    const planName = currentSub.plan
      ? currentSub.plan.name_ar?.trim() ||
        currentSub.plan.name_en?.trim() ||
        currentSub.plan.plan_code
      : currentSub.row.plan_id
        ? 'خطة غير متاحة'
        : 'بدون خطة مرتبطة';
    return `${planName} · ${currentSub.statusLabelAr}`;
  })();

  return (
    <div className="space-y-6">
      {/* تنبيه عند انتهاء/إيقاف/إلغاء الاشتراك فقط — دون تعطيل أي وظيفة */}
      {showNonActiveAlert && currentSub && (
        <div
          role="alert"
          className="p-4 rounded-2xl border border-red-500/40 bg-red-500/10 text-red-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="space-y-0.5 text-sm">
            <div className="font-extrabold">
              حالة اشتراك المطعم: {currentSub.statusLabelAr}
            </div>
            <div className="text-xs opacity-90">
              يستمر دخول الكاشير وإدارة المنيو والطاولات وإغلاق الجلسات القائمة بشكل طبيعي.
              التحقق النهائي من طلبات العملاء الجديدة يتم في Supabase.
            </div>
          </div>
          {onOpenSubscriptions && (
            <button
              type="button"
              onClick={onOpenSubscriptions}
              className="px-4 py-2 rounded-xl bg-gold text-obsidian text-xs font-extrabold hover:bg-gold-light whitespace-nowrap self-start sm:self-auto"
            >
              عرض الاشتراك
            </button>
          )}
        </div>
      )}

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        <StatCard
          title="الفواتير المفتوحة"
          value={activeInvoices.length}
          icon="fa-clipboard-list"
          colorClass="text-gold-light"
        />
        <StatCard
          title="دفعات جديدة غير معالجة"
          value={newBatchesCount}
          icon="fa-bell"
          colorClass="text-blue-300"
        />
        <StatCard
          title="قيد التحضير"
          value={prepOrders}
          icon="fa-fire-burner"
          colorClass="text-amber-300"
        />
        <StatCard
          title="طلبات الفاتورة"
          value={billOrders}
          icon="fa-receipt"
          colorClass="text-emerald-300"
        />
        <StatCard
          title="استدعاءات النادل"
          value={pendingCalls}
          icon="fa-bell-concierge"
          colorClass="text-red-300"
        />
        <StatCard
          title="إجمالي قيمة الطلبات"
          value={`${totalValue} ج.م`}
          icon="fa-coins"
          colorClass="text-gold"
        />
      </div>

      {/* ملخص اشتراك المطعم الفعلي من Supabase */}
      {subscriptionOverview && summaryPlanTitle && (
        <div className="p-5 rounded-2xl bg-obsidian/80 border border-gold/30 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="text-xs text-neutral-400">
              اشتراك المطعم (بيانات Supabase الفعلية)
            </div>
            <div className="text-lg font-extrabold text-white">{summaryPlanTitle}</div>
            {currentSub && (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-neutral-300 tabular-nums">
                <span>
                  المدة المتبقية: {currentSub.remaining.labelAr}
                </span>
                <span>
                  ينتهي:{' '}
                  {currentSub.row.ends_at
                    ? new Date(currentSub.row.ends_at).toLocaleDateString('ar-EG')
                    : 'غير محدد'}
                </span>
              </div>
            )}
          </div>
          {onOpenSubscriptions && (
            <button
              type="button"
              onClick={onOpenSubscriptions}
              className="min-h-[42px] px-5 py-2 rounded-xl bg-gold text-obsidian text-xs font-extrabold hover:bg-gold-light transition-colors whitespace-nowrap self-start md:self-auto"
            >
              تفاصيل اشتراك المطعم
            </button>
          )}
        </div>
      )}

      <div className="p-4 rounded-2xl bg-obsidian/70 border border-gold/25 text-xs text-neutral-300 leading-relaxed space-y-1.5">
        <h4 className="font-bold text-gold-light">
          <i className="fa-solid fa-circle-info ml-1" />
          حول لوحة الإدارة المستقلة
        </h4>
        <p>
          تُجمع جميع طلبات كل طاولة داخل فاتورة نشطة واحدة مع فصل الدفعات الجديدة عن الدفعات السابقة.
          تُعرض البيانات مباشرة من قاعدة بيانات <code className="text-gold-light">Supabase</code>{' '}
          دون أي اعتماد على التخزين المحلي في المتصفح.
        </p>
        <p className="text-[11px] text-neutral-400">
          الأرشيف المغلق: {state.closedInvoices.length} فاتورة • إشعارات النقص:{' '}
          {state.notifications.length}
        </p>
      </div>
    </div>
  );
}
