import {
  calculateTotals,
  flattenOrderItems,
  getActiveInvoices,
  getUnprocessedBatches,
} from '../../utils/invoiceEngine';
import type { AppState } from '../../types/admin';

interface SummaryTabProps {
  state: AppState;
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
        <div className={`text-xl font-extrabold ${colorClass} mt-1`}>{value}</div>
      </div>
      <i className={`fa-solid ${icon} text-2xl opacity-30 ${colorClass}`} />
    </div>
  );
}

export function SummaryTab({ state }: SummaryTabProps) {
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

  return (
    <>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 mb-6">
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
      <div className="p-4 rounded-2xl bg-obsidian/70 border border-gold/25 text-xs text-neutral-300 leading-relaxed space-y-1.5">
        <h4 className="font-bold text-gold-light">
          <i className="fa-solid fa-circle-info ml-1" />
          حول لوحة الإدارة المستقلة
        </h4>
        <p>
          تُجمع جميع طلبات كل طاولة داخل فاتورة نشطة واحدة مع فصل الدفعات الجديدة عن الدفعات السابقة.
          كل التغييرات تُحفظ محلياً في{' '}
          <code className="text-gold-light">LocalStorage</code> (مخطط v{state.schemaVersion})
          وتُزامن تلقائياً مع أي نافذة أخرى مفتوحة على نفس المتصفح.
        </p>
        <p className="text-[11px] text-neutral-400">
          الأرشيف المغلق: {state.closedInvoices.length} فاتورة • إشعارات النقص المحلية:{' '}
          {state.notifications.length}
        </p>
      </div>
    </>
  );
}
