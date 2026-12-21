import {
  calculateTotals,
  flattenOrderItems,
  getActiveInvoiceForTable,
  getUnprocessedBatches,
} from '../../utils/invoiceEngine';
import type { AppState, TableStatus } from '../../types/admin';

interface TablesTabProps {
  state: AppState;
  onAddTable: () => void;
  onNotifyCustomerLinkUnavailable: (tableNumber: string) => void;
  onOpenOrdersTab?: () => void;
}

const STATUS_MAP: Record<TableStatus, [string, string]> = {
  available: ['متاحة', 'text-emerald-300 bg-emerald-500/15'],
  occupied: ['مشغولة', 'text-amber-300 bg-amber-500/15'],
  reserved: ['محجوزة', 'text-blue-300 bg-blue-500/15'],
};

export function TablesTab({
  state,
  onAddTable,
  onNotifyCustomerLinkUnavailable,
  onOpenOrdersTab,
}: TablesTabProps) {
  return (
    <>
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-sm font-bold text-gold-light">
          إدارة الطاولات ومحاكاة QR ({state.tables.length})
        </h3>
        <button
          type="button"
          onClick={onAddTable}
          className="px-3 py-1.5 rounded-xl bg-gold text-obsidian text-xs font-bold"
        >
          + إضافة طاولة
        </button>
      </div>
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {state.tables.map((t) => {
          const openOrder = getActiveInvoiceForTable(state, t.id);
          const st = STATUS_MAP[t.status] || STATUS_MAP.available;
          const newCount = openOrder ? getUnprocessedBatches(openOrder).length : 0;
          const total = openOrder
            ? calculateTotals(state, flattenOrderItems(openOrder), openOrder.couponCode)
                .grandTotal
            : 0;
          const archivedCount = state.closedInvoices.filter((c) => c.tableId === t.id).length;

          return (
            <div
              key={t.id}
              className="p-4 rounded-2xl bg-obsidian/85 border border-gold/25 space-y-3"
            >
              <div className="flex items-center justify-between">
                <div>
                  <div className="font-bold text-white text-sm">{t.name}</div>
                  <div className="text-[11px] text-neutral-400">
                    عدد المقاعد: {t.seats}
                    {archivedCount > 0 ? ` • أرشيف: ${archivedCount}` : ''}
                  </div>
                </div>
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${st[1]}`}>
                  {st[0]}
                </span>
              </div>
              <div className="text-[11px] text-neutral-300 space-y-1">
                <div>
                  الفاتورة النشطة:{' '}
                  {openOrder ? (
                    <strong className="text-gold-light">
                      {openOrder.id} (دورة #{openOrder.cycleNumber || 1})
                    </strong>
                  ) : (
                    <span className="text-neutral-500">لا يوجد</span>
                  )}
                </div>
                {openOrder && (
                  <div className="flex items-center justify-between text-[10px]">
                    <span className="text-neutral-400">
                      الدفعات: {openOrder.batches.length}
                      {newCount > 0 ? (
                        <strong className="text-blue-300 mr-1.5">
                          ({newCount} جديدة)
                        </strong>
                      ) : (
                        ''
                      )}
                    </span>
                    <span className="text-gold-light font-bold">{total} ج.م</span>
                  </div>
                )}
              </div>
              <div className="flex gap-2">
                {openOrder && onOpenOrdersTab && (
                  <button
                    type="button"
                    onClick={onOpenOrdersTab}
                    className="px-3 py-2 rounded-xl bg-charcoal border border-gold/30 text-neutral-200 text-[11px] font-bold hover:border-gold/60"
                  >
                    عرض الفاتورة
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onNotifyCustomerLinkUnavailable(t.number)}
                  className="flex-1 py-2 rounded-xl bg-gold/15 border border-gold/40 text-gold-light text-[11px] font-bold hover:bg-gold/25"
                >
                  <i className="fa-solid fa-qrcode ml-1" />
                  فتح رابط QR الطاولة
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}
