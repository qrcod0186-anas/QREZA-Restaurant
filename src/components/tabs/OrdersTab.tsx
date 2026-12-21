import {
  ORDER_STATUSES,
  calculateTotals,
  flattenOrderItems,
} from '../../constants/adminData';
import type { AppState, OrderStatusKey } from '../../types/admin';

interface OrdersTabProps {
  state: AppState;
  onResolveWaiterCall: (id: string) => void;
  onUpdateOrderStatus: (orderId: string, status: OrderStatusKey) => void;
  onUpdateBatchStatus: (
    orderId: string,
    batchId: string,
    status: OrderStatusKey,
  ) => void;
  onReopenOrder: (orderId: string) => void;
  onCloseOrder: (orderId: string) => void;
}

export function OrdersTab({
  state,
  onResolveWaiterCall,
  onUpdateOrderStatus,
  onUpdateBatchStatus,
  onReopenOrder,
  onCloseOrder,
}: OrdersTabProps) {
  const pendingCalls = state.waiterCalls.filter((c) => c.status === 'pending');

  return (
    <>
      {pendingCalls.length > 0 && (
        <div className="mb-6 space-y-2">
          <h3 className="text-sm font-bold text-red-300 flex items-center gap-2">
            <i className="fa-solid fa-bell-concierge" />
            استدعاءات النادل النشطة ({pendingCalls.length})
          </h3>
          <div className="grid sm:grid-cols-2 gap-2">
            {pendingCalls.map((c) => (
              <div
                key={c.id}
                className="p-3 rounded-2xl bg-red-500/10 border border-red-500/40 flex items-center justify-between gap-2 text-xs"
              >
                <div>
                  <strong className="text-white">{c.tableName}</strong> —{' '}
                  <span className="text-red-200">{c.reason}</span>
                  <div className="text-[10px] text-neutral-400 mt-0.5">
                    {c.note || 'بدون ملاحظات'} • {c.createdAt}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onResolveWaiterCall(c.id)}
                  className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[11px]"
                >
                  تمت الاستجابة
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      <h3 className="text-sm font-bold text-gold-light mb-3">
        الطلبات المفتوحة والسابقة ({state.orders.length})
      </h3>

      {state.orders.length === 0 ? (
        <div className="text-center py-10 text-neutral-400 text-xs">
          لا توجد طلبات حتى الآن.
        </div>
      ) : (
        <div className="space-y-4">
          {state.orders.map((o) => {
            const tbl = state.tables.find((t) => t.id === o.tableId);
            const totals = calculateTotals(state, flattenOrderItems(o), o.couponCode);

            return (
              <div
                key={o.id}
                className="p-4 rounded-2xl bg-obsidian/85 border border-gold/30 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gold/15 pb-3">
                  <div>
                    <span className="font-extrabold text-gold-gradient text-sm">{o.id}</span>
                    <span className="text-xs text-white font-bold mr-2">
                      {tbl?.name || 'طاولة'}
                    </span>
                    <span className="text-[11px] text-neutral-400 mr-2">{o.createdAt}</span>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-extrabold text-gold-light bg-gold/10 px-2.5 py-1 rounded-lg">
                      {totals.grandTotal} ج.م
                    </span>
                    <select
                      value={o.status}
                      onChange={(e) =>
                        onUpdateOrderStatus(o.id, e.target.value as OrderStatusKey)
                      }
                      className="bg-charcoal border border-gold/40 rounded-xl px-2.5 py-1 text-xs font-bold text-white outline-none"
                    >
                      {ORDER_STATUSES.map((s) => (
                        <option key={s.key} value={s.key}>
                          {s.label}
                        </option>
                      ))}
                    </select>
                    {o.status === 'bill_requested' && (
                      <button
                        type="button"
                        onClick={() => onReopenOrder(o.id)}
                        className="px-2.5 py-1 rounded-xl bg-amber-600/30 border border-amber-500/50 text-amber-200 text-[11px] font-bold"
                      >
                        إعادة فتح
                      </button>
                    )}
                    {o.status !== 'closed' && (
                      <button
                        type="button"
                        onClick={() => onCloseOrder(o.id)}
                        className="px-2.5 py-1 rounded-xl bg-emerald-600/30 border border-emerald-500/50 text-emerald-200 text-[11px] font-bold"
                      >
                        إغلاق الطلب
                      </button>
                    )}
                  </div>
                </div>

                <div className="space-y-2">
                  {o.batches.map((b) => (
                    <div
                      key={b.id}
                      className="p-2.5 rounded-xl bg-charcoal/90 border border-gold/15 text-xs space-y-1.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold text-gold-light">
                          الدفعة #{b.batchNumber} ({b.sentAt})
                        </span>
                        <select
                          value={b.status}
                          onChange={(e) =>
                            onUpdateBatchStatus(
                              o.id,
                              b.id,
                              e.target.value as OrderStatusKey,
                            )
                          }
                          className="bg-obsidian border border-gold/30 rounded-lg px-2 py-0.5 text-[11px] text-neutral-200 outline-none"
                        >
                          {ORDER_STATUSES.slice(0, 5).map((s) => (
                            <option key={s.key} value={s.key}>
                              {s.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      {b.items.map((it) => (
                        <div
                          key={it.cartItemId}
                          className="flex justify-between text-[11px] text-neutral-300"
                        >
                          <span>
                            {it.name} {it.sizeName ? `(${it.sizeName})` : ''} × {it.qty}{' '}
                            {it.note && <em className="text-amber-300">- {it.note}</em>}
                          </span>
                          <span className="text-gold-light">{it.unitPrice * it.qty} ج.م</span>
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}
