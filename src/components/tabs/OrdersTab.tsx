import { useState } from 'react';
import { ORDER_STATUSES, getStatusMeta } from '../../constants/adminData';
import type {
  AppState,
  ClosedInvoiceSnapshot,
  Order,
  OrderBatch,
  OrderItem,
  OrderStatusKey,
} from '../../types/admin';
import {
  calculateTotals,
  flattenOrderItems,
  getActiveInvoices,
  getProcessedBatches,
  getUnprocessedBatches,
} from '../../utils/invoiceEngine';

interface OrdersTabProps {
  state: AppState;
  onResolveWaiterCall: (id: string) => void;
  onUpdateOrderStatus: (orderId: string, status: OrderStatusKey) => void;
  onUpdateBatchStatus: (
    orderId: string,
    batchId: string,
    status: OrderStatusKey,
  ) => void;
  onProcessBatch: (
    invoiceId: string,
    batchId: string,
    unavailableCartItemIds: string[],
  ) => void;
  onReopenOrder: (orderId: string) => void;
  onCloseInvoice: (invoiceId: string) => void;
}

function getItemStatusBadge(item: OrderItem) {
  if (item.status === 'unavailable') {
    return (
      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-500/20 text-red-300 border border-red-500/40">
        غير متوفر
      </span>
    );
  }
  if (item.status === 'preparing') {
    return (
      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40">
        جاري التجهيز
      </span>
    );
  }
  return (
    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-500/20 text-blue-300 border border-blue-500/40">
      طلب جديد
    </span>
  );
}

function renderItemModifiers(item: OrderItem) {
  if (!item.modifiers || item.modifiers.length === 0) return null;
  return (
    <div className="text-[10px] text-neutral-400 mt-0.5">
      {item.modifiers.map((m) => (m.price > 0 ? `${m.name} (+${m.price})` : m.name)).join('، ')}
    </div>
  );
}

export function OrdersTab({
  state,
  onResolveWaiterCall,
  onUpdateOrderStatus,
  onUpdateBatchStatus,
  onProcessBatch,
  onReopenOrder,
  onCloseInvoice,
}: OrdersTabProps) {
  const pendingCalls = state.waiterCalls.filter((c) => c.status === 'pending');
  const activeInvoices = getActiveInvoices(state);
  const closedInvoices = state.closedInvoices;

  // حفظ اختيار الكاشير للأصناف غير المتوفرة محليًا لكل دفعة جديدة قبل الضغط على «بدء تجهيز الطلب بالكامل»
  const [unavailableDrafts, setUnavailableDrafts] = useState<Record<string, string[]>>({});
  const [expandedArchiveIds, setExpandedArchiveIds] = useState<Record<string, boolean>>({});
  const [processingBatchIds, setProcessingBatchIds] = useState<Record<string, boolean>>({});
  const [collapsedInvoiceIds, setCollapsedInvoiceIds] = useState<Record<string, boolean>>({});

  const toggleItemUnavailable = (batchId: string, cartItemId: string) => {
    setUnavailableDrafts((prev) => {
      const current = prev[batchId] || [];
      const exists = current.includes(cartItemId);
      return {
        ...prev,
        [batchId]: exists
          ? current.filter((id) => id !== cartItemId)
          : [...current, cartItemId],
      };
    });
  };

  const handleStartProcessingBatch = (invoiceId: string, batch: OrderBatch) => {
    if (processingBatchIds[batch.id]) return;
    setProcessingBatchIds((prev) => ({ ...prev, [batch.id]: true }));
    const selectedUnavailable = unavailableDrafts[batch.id] || [];
    onProcessBatch(invoiceId, batch.id, selectedUnavailable);
    setUnavailableDrafts((prev) => {
      const next = { ...prev };
      delete next[batch.id];
      return next;
    });
    setProcessingBatchIds((prev) => {
      const next = { ...prev };
      delete next[batch.id];
      return next;
    });
  };

  const toggleInvoiceExpanded = (invoiceId: string) => {
    setCollapsedInvoiceIds((prev) => ({
      ...prev,
      [invoiceId]: !prev[invoiceId],
    }));
  };

  const toggleArchiveExpanded = (invoiceId: string) => {
    setExpandedArchiveIds((prev) => ({
      ...prev,
      [invoiceId]: !prev[invoiceId],
    }));
  };

  const getNotificationsForItem = (batchId: string, cartItemId: string) =>
    state.notifications.find((n) => n.batchId === batchId && n.cartItemId === cartItemId);

  const renderActiveInvoice = (invoice: Order) => {
    const tbl = state.tables.find((t) => t.id === invoice.tableId);
    const tableLabel = tbl?.name || invoice.tableName || `طاولة ${invoice.tableNumber}`;
    const allItems = flattenOrderItems(invoice);
    const totals = calculateTotals(state, allItems, invoice.couponCode);
    const newBatches = getUnprocessedBatches(invoice);
    const previousBatches = getProcessedBatches(invoice);
    const invoiceMeta = getStatusMeta(invoice.status);
    const isCollapsed = Boolean(collapsedInvoiceIds[invoice.id]);
    const invoiceNotifications = state.notifications.filter(
      (n) => n.invoiceId === invoice.id,
    );

    return (
      <div
        key={invoice.id}
        className="p-4 rounded-2xl bg-obsidian/85 border border-gold/30 space-y-4"
      >
        {/* رأس فاتورة الطاولة */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gold/15 pb-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-extrabold text-gold-gradient text-sm">
                طاولة {invoice.tableNumber}
              </span>
              <span className="text-xs text-white font-bold">{tableLabel}</span>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-charcoal border border-gold/25 text-gold-light">
                {invoice.id}
              </span>
              <span className="text-[10px] text-neutral-400">
                دورة #{invoice.cycleNumber || 1}
              </span>
              <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${invoiceMeta.color}`}>
                {invoiceMeta.label}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-[11px] text-neutral-400">
              <span>
                <i className="fa-regular fa-clock ml-1" />
                بدأت: {invoice.createdAt}
              </span>
              <span>الدفعات: {invoice.batches.length}</span>
              <span>الأصناف: {allItems.length}</span>
              {newBatches.length > 0 ? (
                <span className="px-2 py-0.5 rounded-full bg-blue-500/20 border border-blue-500/40 text-blue-300 font-bold text-[10px]">
                  <i className="fa-solid fa-bell ml-1" />
                  {newBatches.length} دفعات جديدة غير معالجة
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 font-bold text-[10px]">
                  جميع الدفعات تمت معالجتها
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs font-extrabold text-gold-light bg-gold/10 px-2.5 py-1 rounded-lg border border-gold/25">
              {totals.grandTotal} ج.م
            </span>
            <select
              value={invoice.status}
              onChange={(e) =>
                onUpdateOrderStatus(invoice.id, e.target.value as OrderStatusKey)
              }
              className="bg-charcoal border border-gold/40 rounded-xl px-2.5 py-1 text-xs font-bold text-white outline-none"
            >
              {ORDER_STATUSES.filter((s) => s.key !== 'closed').map((s) => (
                <option key={s.key} value={s.key}>
                  {s.label}
                </option>
              ))}
            </select>
            {invoice.status === 'bill_requested' && (
              <button
                type="button"
                onClick={() => onReopenOrder(invoice.id)}
                className="px-2.5 py-1 rounded-xl bg-amber-600/30 border border-amber-500/50 text-amber-200 text-[11px] font-bold"
              >
                إعادة فتح
              </button>
            )}
            <button
              type="button"
              onClick={() => onCloseInvoice(invoice.id)}
              className={`px-3 py-1 rounded-xl text-[11px] font-bold border transition-colors ${
                newBatches.length > 0
                  ? 'bg-neutral-700/40 border-neutral-500/40 text-neutral-300 hover:bg-neutral-700/60'
                  : 'bg-emerald-600/30 border-emerald-500/50 text-emerald-200 hover:bg-emerald-600/45'
              }`}
              title={
                newBatches.length > 0
                  ? 'لا يمكن إغلاق الحساب مع وجود دفعات جديدة غير معالجة'
                  : 'إغلاق حساب الطاولة وحفظ الفاتورة في الأرشيف'
              }
            >
              <i className="fa-solid fa-file-invoice-dollar ml-1" />
              إغلاق الحساب
            </button>
            <button
              type="button"
              onClick={() => toggleInvoiceExpanded(invoice.id)}
              className="px-2.5 py-1 rounded-xl bg-charcoal border border-gold/25 text-neutral-300 text-[11px] font-bold hover:border-gold/50"
            >
              <i className={`fa-solid ${isCollapsed ? 'fa-chevron-down' : 'fa-chevron-up'}`} />
            </button>
          </div>
        </div>

        {!isCollapsed && (
          <div className="space-y-4">
            {/* 1. قسم الطلبات الجديدة (غير المعالجة) */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold text-blue-300 flex items-center gap-1.5">
                  <i className="fa-solid fa-sparkles" />
                  طلبات جديدة ({newBatches.length})
                </h4>
                {newBatches.length > 0 && (
                  <span className="text-[10px] text-neutral-400">
                    حدد الأصناف غير المتوفرة فقط — باقي الأصناف تُعتبر متوفرة تلقائيًا
                  </span>
                )}
              </div>

              {newBatches.length === 0 ? (
                <div className="p-3 rounded-xl bg-charcoal/50 border border-white/10 text-[11px] text-neutral-400">
                  لا توجد دفعات جديدة غير معالجة على هذه الطاولة حاليًا.
                </div>
              ) : (
                <div className="space-y-3">
                  {newBatches.map((batch) => {
                    const markedIds = unavailableDrafts[batch.id] || [];
                    const markedCount = markedIds.length;
                    return (
                      <div
                        key={batch.id}
                        className="p-3 rounded-xl bg-blue-500/5 border border-blue-500/35 space-y-2.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-blue-500/20 pb-2">
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="font-bold text-blue-200">
                              الدفعة #{batch.batchNumber}
                            </span>
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-500/20 text-blue-300 border border-blue-500/40">
                              طلب جديد
                            </span>
                            <span className="text-[11px] text-neutral-400">
                              {batch.sourceLabel} • {batch.sentAt}
                            </span>
                            {batch.replacesNotificationId && (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/20 text-amber-200 border border-amber-500/35">
                                <i className="fa-solid fa-arrows-rotate ml-1" />
                                طلب بديل
                              </span>
                            )}
                          </div>
                          <span className="text-[10px] text-neutral-500 font-mono" title={batch.idempotencyKey}>
                            {batch.idempotencyKey.slice(0, 18)}
                          </span>
                        </div>

                        <div className="space-y-2">
                          {batch.items.map((it) => {
                            const isMarkedUnavailable = markedIds.includes(it.cartItemId);
                            const lineTotal = it.unitPrice * it.qty;
                            return (
                              <div
                                key={it.cartItemId}
                                className={`p-2.5 rounded-xl border flex flex-wrap items-center justify-between gap-2 text-xs transition-colors ${
                                  isMarkedUnavailable
                                    ? 'bg-red-500/10 border-red-500/40'
                                    : 'bg-charcoal/90 border-gold/15'
                                }`}
                              >
                                <div className="min-w-0 flex-1">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span
                                      className={`font-bold ${
                                        isMarkedUnavailable
                                          ? 'text-red-200 line-through'
                                          : 'text-white'
                                      }`}
                                    >
                                      {it.name} {it.sizeName ? `(${it.sizeName})` : ''} × {it.qty}
                                    </span>
                                    {getItemStatusBadge(it)}
                                    {it.note && (
                                      <em className="text-[11px] text-amber-300">- {it.note}</em>
                                    )}
                                  </div>
                                  {renderItemModifiers(it)}
                                </div>

                                <div className="flex items-center gap-3 shrink-0">
                                  <span
                                    className={`font-bold text-[11px] ${
                                      isMarkedUnavailable
                                        ? 'text-red-300 line-through'
                                        : 'text-gold-light'
                                    }`}
                                  >
                                    {lineTotal} ج.م
                                  </span>
                                  <label className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-obsidian border border-red-500/35 cursor-pointer text-[11px] text-red-200 font-bold">
                                    <input
                                      type="checkbox"
                                      checked={isMarkedUnavailable}
                                      onChange={() =>
                                        toggleItemUnavailable(batch.id, it.cartItemId)
                                      }
                                      className="accent-red-500 w-3.5 h-3.5"
                                    />
                                    <span>غير متوفر</span>
                                  </label>
                                </div>
                              </div>
                            );
                          })}
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                          <div className="text-[11px] text-neutral-400">
                            {markedCount > 0 ? (
                              <span className="text-red-300 font-bold">
                                سيتم تحويل {markedCount} صنف إلى غير متوفر وخصم قيمته، والباقي إلى جاري التجهيز.
                              </span>
                            ) : (
                              <span>سيتم تحويل جميع أصناف هذه الدفعة إلى جاري التجهيز.</span>
                            )}
                          </div>
                          <button
                            type="button"
                            disabled={Boolean(processingBatchIds[batch.id])}
                            onClick={() => handleStartProcessingBatch(invoice.id, batch)}
                            className="px-4 py-2 rounded-xl bg-gold text-obsidian text-xs font-extrabold hover:bg-gold-light transition-colors shadow disabled:opacity-50"
                          >
                            <i className="fa-solid fa-fire-burner ml-1.5" />
                            بدء تجهيز الطلب بالكامل
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* 2. قسم الدفعات السابقة (المعالجة) */}
            <div className="space-y-2.5">
              <h4 className="text-xs font-bold text-gold-light flex items-center gap-1.5">
                <i className="fa-solid fa-clock-rotate-left" />
                الدفعات السابقة ({previousBatches.length})
              </h4>

              {previousBatches.length === 0 ? (
                <div className="p-3 rounded-xl bg-charcoal/50 border border-white/10 text-[11px] text-neutral-400">
                  لا توجد دفعات معالجة سابقة بعد.
                </div>
              ) : (
                <div className="space-y-2">
                  {previousBatches.map((batch) => {
                    const batchMeta = getStatusMeta(batch.status);
                    return (
                      <div
                        key={batch.id}
                        className="p-3 rounded-xl bg-charcoal/90 border border-gold/15 text-xs space-y-2"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-bold text-gold-light">
                              الدفعة #{batch.batchNumber} ({batch.sentAt})
                            </span>
                            <span className="text-[10px] text-neutral-400">
                              {batch.sourceLabel}
                            </span>
                            {batch.processedAtDisplay && (
                              <span className="text-[10px] text-neutral-400">
                                • عولجت: {batch.processedAtDisplay}
                              </span>
                            )}
                            {batch.replacesNotificationId && (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/20 text-amber-200 border border-amber-500/35">
                                طلب بديل
                              </span>
                            )}
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${batchMeta.color}`}
                            >
                              {batchMeta.label}
                            </span>
                          </div>
                          <select
                            value={batch.status}
                            onChange={(e) =>
                              onUpdateBatchStatus(
                                invoice.id,
                                batch.id,
                                e.target.value as OrderStatusKey,
                              )
                            }
                            className="bg-obsidian border border-gold/30 rounded-lg px-2 py-0.5 text-[11px] text-neutral-200 outline-none"
                          >
                            {ORDER_STATUSES.slice(1, 5).map((s) => (
                              <option key={s.key} value={s.key}>
                                {s.label}
                              </option>
                            ))}
                            <option value="cancelled">ملغي / غير متوفر</option>
                          </select>
                        </div>

                        <div className="space-y-1.5">
                          {batch.items.map((it) => {
                            const lineTotal = it.unitPrice * it.qty;
                            const isUnavail = it.status === 'unavailable';
                            const notif = isUnavail
                              ? getNotificationsForItem(batch.id, it.cartItemId)
                              : undefined;
                            return (
                              <div
                                key={it.cartItemId}
                                className={`flex flex-wrap items-center justify-between gap-2 text-[11px] p-2 rounded-lg ${
                                  isUnavail ? 'bg-red-500/10 border border-red-500/25' : 'bg-obsidian/50'
                                }`}
                              >
                                <div>
                                  <span
                                    className={
                                      isUnavail
                                        ? 'text-red-200 line-through font-semibold'
                                        : 'text-neutral-200 font-semibold'
                                    }
                                  >
                                    {it.name} {it.sizeName ? `(${it.sizeName})` : ''} × {it.qty}
                                  </span>{' '}
                                  {getItemStatusBadge(it)}
                                  {it.note && (
                                    <em className="text-amber-300 mr-1.5">- {it.note}</em>
                                  )}
                                  {notif && (
                                    <span className="mr-1.5 text-[10px] text-red-300">
                                      <i className="fa-solid fa-bell-slash ml-1" />
                                      إشعار محلي محفوظ
                                      {notif.replacementBatchId ? ' (تم إرسال بديل)' : ''}
                                    </span>
                                  )}
                                  {renderItemModifiers(it)}
                                </div>
                                <div className="flex items-center gap-2 shrink-0">
                                  {isUnavail ? (
                                    <>
                                      <span className="text-neutral-500 line-through">
                                        {lineTotal} ج.م
                                      </span>
                                      <span className="text-red-300 font-bold">
                                        خصم -{lineTotal} ج.م
                                      </span>
                                    </>
                                  ) : (
                                    <span className="text-gold-light font-bold">
                                      {lineTotal} ج.م
                                    </span>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* 3. تفاصيل الحساب والخصومات */}
            <div className="p-3 rounded-xl bg-obsidian/70 border border-gold/20 grid sm:grid-cols-2 lg:grid-cols-4 gap-2 text-[11px]">
              <div className="flex justify-between sm:flex-col gap-0.5">
                <span className="text-neutral-400">إجمالي الأصناف المسجلة</span>
                <span className="text-white font-bold">{totals.grossSubtotal} ج.م</span>
              </div>
              <div className="flex justify-between sm:flex-col gap-0.5">
                <span className="text-neutral-400">خصم الأصناف غير المتوفرة</span>
                <span className={totals.unavailableDiscount > 0 ? 'text-red-300 font-bold' : 'text-neutral-400'}>
                  {totals.unavailableDiscount > 0
                    ? `-${totals.unavailableDiscount} ج.م (${totals.unavailableItemCount})`
                    : '0 ج.م'}
                </span>
              </div>
              <div className="flex justify-between sm:flex-col gap-0.5">
                <span className="text-neutral-400">
                  الصافي{totals.discountAmount > 0 ? ' / خصومات أخرى' : ''}
                </span>
                <span className="text-neutral-200 font-bold">
                  {totals.subtotal} ج.م
                  {totals.discountAmount > 0 ? ` (-${totals.discountAmount})` : ''}
                </span>
              </div>
              <div className="flex justify-between sm:flex-col gap-0.5">
                <span className="text-neutral-400">
                  الإجمالي المستحق
                  {state.settings.features.serviceFeeEnabled ? ` (خدمة: ${totals.serviceFee})` : ''}
                  {state.settings.features.taxEnabled
                    ? ` (ضريبة: ${totals.taxAmount}${totals.taxInclusive ? ' مضمنة' : ''})`
                    : ''}
                </span>
                <span className="text-gold-light text-sm font-extrabold">
                  {totals.grandTotal} ج.م
                </span>
              </div>
            </div>

            {invoiceNotifications.length > 0 && (
              <div className="p-2.5 rounded-xl bg-red-500/5 border border-red-500/25 text-[11px] text-red-200 flex items-center justify-between flex-wrap gap-2">
                <span>
                  <i className="fa-solid fa-envelope-open-text ml-1.5 text-red-300" />
                  تم حفظ {invoiceNotifications.length} إشعار نقص محليًا (جاهز للربط المستقبلي مع QREZA Menu — لا يُرسل لجهاز الزائر حاليًا).
                </span>
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  const renderArchivedInvoice = (snap: ClosedInvoiceSnapshot) => {
    const isOpen = Boolean(expandedArchiveIds[snap.id]);
    return (
      <div
        key={snap.id}
        className="p-3.5 rounded-2xl bg-obsidian/70 border border-neutral-600/35 space-y-2.5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="space-y-0.5">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-bold text-white">{snap.tableName}</span>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-neutral-700/60 text-neutral-200">
                {snap.id}
              </span>
              <span className="text-[10px] text-neutral-400">دورة #{snap.cycleNumber}</span>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-neutral-500/20 text-neutral-300 border border-neutral-500/40">
                مغلقة
              </span>
            </div>
            <div className="text-[10px] text-neutral-400">
              فُتحت: {snap.createdAt} • أُغلقت: {snap.closedAtDisplay} • الدفعات:{' '}
              {snap.batchCount} • الأصناف: {snap.itemCount}
              {snap.unavailableCount > 0 ? ` • غير متوفر: ${snap.unavailableCount}` : ''}
            </div>
          </div>

          <div className="flex items-center gap-2">
            {snap.totals.unavailableDiscount > 0 && (
              <span className="text-[11px] font-bold text-red-300 bg-red-500/10 px-2 py-0.5 rounded-lg">
                خصم -{snap.totals.unavailableDiscount} ج.م
              </span>
            )}
            <span className="text-xs font-extrabold text-gold-light bg-gold/10 px-2.5 py-1 rounded-lg">
              {snap.totals.grandTotal} ج.م
            </span>
            <button
              type="button"
              onClick={() => toggleArchiveExpanded(snap.id)}
              className="px-2.5 py-1 rounded-xl bg-charcoal border border-gold/25 text-neutral-300 text-[11px] font-bold hover:border-gold/50"
            >
              {isOpen ? 'إخفاء السجل' : 'عرض السجل'}
            </button>
          </div>
        </div>

        {isOpen && (
          <div className="space-y-2 border-t border-white/10 pt-2.5">
            {snap.batches.map((b) => (
              <div
                key={b.id}
                className="p-2.5 rounded-xl bg-charcoal/80 border border-white/10 text-[11px] space-y-1"
              >
                <div className="flex justify-between text-neutral-300 font-bold">
                  <span>
                    الدفعة #{b.batchNumber} — {b.sourceLabel} ({b.sentAt})
                  </span>
                  <span className="text-neutral-400">{getStatusMeta(b.status).label}</span>
                </div>
                {b.items.map((it) => (
                  <div key={it.cartItemId} className="flex justify-between text-neutral-300">
                    <span>
                      <span className={it.status === 'unavailable' ? 'line-through text-red-200' : ''}>
                        {it.name} × {it.qty}
                      </span>{' '}
                      {getItemStatusBadge(it)}
                    </span>
                    <span className={it.status === 'unavailable' ? 'text-red-300' : 'text-gold-light'}>
                      {it.status === 'unavailable'
                        ? `-${it.unitPrice * it.qty} ج.م`
                        : `${it.unitPrice * it.qty} ج.م`}
                    </span>
                  </div>
                ))}
              </div>
            ))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {pendingCalls.length > 0 && (
        <div className="space-y-2">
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

      {/* الفواتير النشطة المجمعة حسب الطاولة */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-gold-light">
            فواتير الطاولات المفتوحة ({activeInvoices.length})
          </h3>
          <span className="text-[11px] text-neutral-400">
            فاتورة نشطة واحدة لكل طاولة — تُجمع كل الدفعات بداخلها باستقلالية
          </span>
        </div>

        {activeInvoices.length === 0 ? (
          <div className="text-center py-10 text-neutral-400 text-xs rounded-2xl bg-obsidian/50 border border-gold/15">
            لا توجد فواتير طاولات مفتوحة حاليًا. استخدم «وضع الاختبار» لمحاكاة دفعات جديدة.
          </div>
        ) : (
          <div className="space-y-4">{activeInvoices.map(renderActiveInvoice)}</div>
        )}
      </div>

      {/* إشعارات الأصناف غير المتوفرة المحفوظة محليًا */}
      {state.notifications.length > 0 && (
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-red-300 flex items-center gap-2">
              <i className="fa-solid fa-bell-slash" />
              إشعارات الأصناف غير المتوفرة المحلية ({state.notifications.length})
            </h3>
            <span className="text-[10px] text-neutral-400">
              محفوظة محليًا للربط المستقبلي مع QREZA Menu
            </span>
          </div>
          <div className="grid sm:grid-cols-2 gap-2">
            {state.notifications.slice(0, 8).map((n) => (
              <div
                key={n.id}
                className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-[11px] space-y-1"
              >
                <div className="flex justify-between font-bold text-red-200">
                  <span>
                    طاولة {n.tableNumber} • دفعة #{n.batchNumber}
                  </span>
                  <span>-{n.refundAmount} ج.م</span>
                </div>
                <div className="text-neutral-200">
                  {n.itemName} × {n.qty}
                </div>
                <div className="flex justify-between text-[10px] text-neutral-400">
                  <span>{n.createdAt}</span>
                  <span>
                    {n.replacementBatchId ? 'مرتبط بدفعة بديلة' : 'بانتظار مزامنة المنيو'}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* أرشيف الفواتير المغلقة */}
      <div className="space-y-2.5 pt-2 border-t border-gold/15">
        <h3 className="text-sm font-bold text-neutral-300 flex items-center gap-2">
          <i className="fa-solid fa-box-archive text-gold" />
          أرشيف الفواتير المغلقة ({closedInvoices.length})
        </h3>
        {closedInvoices.length === 0 ? (
          <div className="p-4 rounded-2xl bg-obsidian/50 border border-white/10 text-xs text-neutral-500 text-center">
            لم يتم إغلاق أي فواتير بعد. عند إغلاق حساب أي طاولة ستُحفظ نسخة ثابتة هنا.
          </div>
        ) : (
          <div className="space-y-2.5">{closedInvoices.map(renderArchivedInvoice)}</div>
        )}
      </div>
    </div>
  );
}
