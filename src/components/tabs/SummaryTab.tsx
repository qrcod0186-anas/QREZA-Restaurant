import {
  calculateTotals,
  flattenOrderItems,
  getActiveInvoices,
  getUnprocessedBatches,
} from '../../utils/invoiceEngine';
import type { AppState } from '../../types/admin';
import type { SubscriptionDashboardSnapshot } from '../../types/subscription';

interface SummaryTabProps {
  state: AppState;
  subscriptionSnapshot?: SubscriptionDashboardSnapshot | null;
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
  subscriptionSnapshot,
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

  const sub = subscriptionSnapshot?.subscription ?? null;
  const subEval = subscriptionSnapshot?.evaluation ?? null;

  return (
    <div className="space-y-6">
      {/* تنبيه الاشتراك عند قرب الانتهاء أو مهلة السماح أو الإيقاف */}
      {subEval && subEval.alertLevel !== 'none' && subEval.headlineAr && (
        <div
          role="alert"
          className={`p-4 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
            subEval.alertLevel === 'danger'
              ? 'bg-red-500/10 border-red-500/40 text-red-100'
              : 'bg-amber-500/10 border-amber-500/40 text-amber-100'
          }`}
        >
          <div className="space-y-0.5 text-sm">
            <div className="font-extrabold">{subEval.headlineAr}</div>
            {subEval.messageAr && (
              <div className="text-xs opacity-90">{subEval.messageAr}</div>
            )}
          </div>
          {onOpenSubscriptions && (
            <button
              type="button"
              onClick={onOpenSubscriptions}
              className="px-4 py-2 rounded-xl bg-gold text-obsidian text-xs font-extrabold hover:bg-gold-light whitespace-nowrap self-start sm:self-auto"
            >
              إدارة الاشتراك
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

      {/* ملخص الاشتراك الحالي لمالك المطعم */}
      {subscriptionSnapshot && (
        <div className="p-5 rounded-2xl bg-obsidian/80 border border-gold/30 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="text-xs text-neutral-400">
              ملخص الاشتراك (بيانات تجريبية للمرحلة الأولى)
            </div>
            <div className="text-lg font-extrabold text-white">
              {sub ? `الخطة ${sub.nominalPlanNameAr}` : 'لا يوجد اشتراك مفعّل'} ·{' '}
              <span className="text-gold-light text-sm font-bold">
                {subEval?.statusLabelAr}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-neutral-300 tabular-nums">
              <span>
                البطاقات المفعّلة: {subscriptionSnapshot.activeCardsCount} /{' '}
                {sub?.maxCards ?? 0}
              </span>
              <span>
                موقوفة بالحد: {subscriptionSnapshot.suspendedByLimitCount}
              </span>
              <span>
                المتبقي:{' '}
                {subEval?.inGracePeriod
                  ? `${subEval.graceDaysRemaining} أيام سماح`
                  : `${subEval?.daysRemaining ?? 0} يوم`}
              </span>
            </div>
          </div>
          {onOpenSubscriptions && (
            <button
              type="button"
              onClick={onOpenSubscriptions}
              className="min-h-[42px] px-5 py-2 rounded-xl bg-gold text-obsidian text-xs font-extrabold hover:bg-gold-light transition-colors whitespace-nowrap self-start md:self-auto"
            >
              عرض الخطط والاشتراكات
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
