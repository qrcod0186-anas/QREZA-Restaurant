import { useRef, useState } from 'react';
import type { FormEvent } from 'react';
import {
  generateSessionIdempotencyKey,
} from '../../services/restaurantSessionService';
import type {
  AddCashierItemInput,
  BatchItemDecisionInput,
  BillRequestActionStatus,
  LiveBillRequest,
  LiveOrderBatch,
  LiveSessionItem,
  LiveTableSession,
  LiveWaiterCall,
  SessionActionResult,
  WaiterCallStatus,
} from '../../services/restaurantSessionService';
import type { RolePermissions } from '../../utils/rbac';

interface OrdersTabProps {
  openSessions: LiveTableSession[];
  closedSessions: LiveTableSession[];
  waiterCalls: LiveWaiterCall[];
  permissions: RolePermissions;
  loading?: boolean;
  error?: string | null;
  realtimeNotice?: string | null;
  onRefresh?: () => void;
  onReviewBatch: (
    batchId: string,
    decisions: BatchItemDecisionInput[],
    alreadyReviewedItemIds: Set<string>,
  ) => Promise<SessionActionResult<unknown>>;
  onAddManualItem: (
    input: AddCashierItemInput,
  ) => Promise<SessionActionResult<unknown>>;
  onCloseSession: (
    sessionId: string,
    pendingItemsCount: number,
  ) => Promise<SessionActionResult<unknown>>;
  onHandleBillRequest: (
    billRequestId: string,
    status: BillRequestActionStatus,
  ) => Promise<SessionActionResult<unknown>>;
  onResolveWaiterCall: (
    waiterCallId: string,
    currentStatus?: WaiterCallStatus,
  ) => Promise<SessionActionResult<unknown>>;
}

interface ManualItemDraft {
  itemName: string;
  quantity: string;
  unitPrice: string;
  sizeSnapshot: string;
  modifiersText: string;
}

const EMPTY_MANUAL_DRAFT: ManualItemDraft = {
  itemName: '',
  quantity: '1',
  unitPrice: '',
  sizeSnapshot: '',
  modifiersText: '',
};

const BILL_STATUS_META: Record<string, { label: string; cls: string }> = {
  pending: {
    label: 'طلب فاتورة جديد',
    cls: 'bg-amber-500/20 text-amber-200 border-amber-500/40',
  },
  acknowledged: {
    label: 'تم الاطلاع',
    cls: 'bg-blue-500/20 text-blue-200 border-blue-500/40',
  },
  fulfilled: {
    label: 'تم التنفيذ',
    cls: 'bg-emerald-500/20 text-emerald-200 border-emerald-500/40',
  },
  cancelled: {
    label: 'ملغي',
    cls: 'bg-red-500/20 text-red-200 border-red-500/40',
  },
};

const WAITER_STATUS_META: Record<string, { label: string; cls: string }> = {
  pending: {
    label: 'بانتظار الاستجابة',
    cls: 'bg-red-500/20 text-red-200 border-red-500/40',
  },
  acknowledged: {
    label: 'جارٍ المتابعة',
    cls: 'bg-amber-500/20 text-amber-200 border-amber-500/40',
  },
  resolved: {
    label: 'تم الحل',
    cls: 'bg-emerald-500/20 text-emerald-200 border-emerald-500/40',
  },
  cancelled: {
    label: 'ملغي',
    cls: 'bg-neutral-500/20 text-neutral-300 border-neutral-500/40',
  },
};

function getItemBadge(status: LiveSessionItem['status']) {
  if (status === 'accepted') {
    return (
      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
        مقبول
      </span>
    );
  }
  if (status === 'unavailable') {
    return (
      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-500/20 text-red-300 border border-red-500/40">
        غير متوفر
      </span>
    );
  }
  return (
    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-500/20 text-blue-300 border border-blue-500/40">
      معلق للمراجعة
    </span>
  );
}

export function OrdersTab({
  openSessions,
  closedSessions,
  waiterCalls,
  permissions,
  loading = false,
  error = null,
  realtimeNotice = null,
  onRefresh,
  onReviewBatch,
  onAddManualItem,
  onCloseSession,
  onHandleBillRequest,
  onResolveWaiterCall,
}: OrdersTabProps) {
  // مسودات قرار المراجعة المستقل لكل صنف داخل الدفعة
  const [itemDecisions, setItemDecisions] = useState<
    Record<string, Record<string, { decision: 'accepted' | 'unavailable'; reason: string }>>
  >({});
  const [reviewingBatchIds, setReviewingBatchIds] = useState<Record<string, boolean>>({});
  const [batchErrors, setBatchErrors] = useState<Record<string, string>>({});

  // نماذج إضافة الأصناف اليدوية ومفاتيح منع التكرار الثابتة لنفس المحاولة
  const [manualOpenIds, setManualOpenIds] = useState<Record<string, boolean>>({});
  const [manualDrafts, setManualDrafts] = useState<Record<string, ManualItemDraft>>({});
  const [manualSavingIds, setManualSavingIds] = useState<Record<string, boolean>>({});
  const [manualErrors, setManualErrors] = useState<Record<string, string>>({});
  const manualKeysRef = useRef<Record<string, { fingerprint: string; key: string }>>({});

  const [closingSessionIds, setClosingSessionIds] = useState<Record<string, boolean>>({});
  const [sessionErrors, setSessionErrors] = useState<Record<string, string>>({});
  const [handlingBillIds, setHandlingBillIds] = useState<Record<string, boolean>>({});
  const [resolvingCallIds, setResolvingCallIds] = useState<Record<string, boolean>>({});
  const [collapsedSessionIds, setCollapsedSessionIds] = useState<Record<string, boolean>>({});
  const [expandedClosedIds, setExpandedClosedIds] = useState<Record<string, boolean>>({});

  const activeWaiterCalls = waiterCalls.filter(
    (c) => c.status === 'pending' || c.status === 'acknowledged',
  );
  const recentResolvedCalls = waiterCalls
    .filter((c) => c.status === 'resolved' || c.status === 'cancelled')
    .slice(0, 6);

  const setDecisionForItem = (
    batchId: string,
    itemId: string,
    decision: 'accepted' | 'unavailable',
    reason?: string,
  ) => {
    setItemDecisions((prev) => ({
      ...prev,
      [batchId]: {
        ...(prev[batchId] || {}),
        [itemId]: {
          decision,
          reason:
            reason !== undefined
              ? reason
              : prev[batchId]?.[itemId]?.reason || '',
        },
      },
    }));
  };

  const handleSubmitBatchReview = async (batch: LiveOrderBatch) => {
    if (!permissions.canReviewBatches || reviewingBatchIds[batch.id]) return;
    const pendingItems = batch.items.filter((i) => i.status === 'pending');
    if (pendingItems.length === 0) return;

    const alreadyReviewed = new Set(
      batch.items.filter((i) => i.status !== 'pending').map((i) => i.id),
    );
    const draftMap = itemDecisions[batch.id] || {};
    const decisions: BatchItemDecisionInput[] = pendingItems.map((it) => {
      const picked = draftMap[it.id] || { decision: 'accepted' as const, reason: '' };
      return {
        item_id: it.id,
        decision: picked.decision,
        reason: picked.decision === 'unavailable' ? picked.reason.trim() || 'غير متوفر حاليًا' : null,
      };
    });

    setBatchErrors((prev) => {
      const n = { ...prev };
      delete n[batch.id];
      return n;
    });
    setReviewingBatchIds((prev) => ({ ...prev, [batch.id]: true }));
    try {
      const res = await onReviewBatch(batch.id, decisions, alreadyReviewed);
      if (!res.ok) {
        setBatchErrors((prev) => ({
          ...prev,
          [batch.id]: res.message || 'تعذر حفظ قرار مراجعة الدفعة.',
        }));
        return;
      }
      setItemDecisions((prev) => {
        const n = { ...prev };
        delete n[batch.id];
        return n;
      });
    } finally {
      setReviewingBatchIds((prev) => ({ ...prev, [batch.id]: false }));
    }
  };

  const updateManualDraft = (sessionId: string, patch: Partial<ManualItemDraft>) => {
    setManualDrafts((prev) => ({
      ...prev,
      [sessionId]: { ...(prev[sessionId] || EMPTY_MANUAL_DRAFT), ...patch },
    }));
  };

  const handleManualSubmit = async (e: FormEvent, sessionId: string) => {
    e.preventDefault();
    if (!permissions.canAddManualItems || manualSavingIds[sessionId]) return;

    const draft = manualDrafts[sessionId] || EMPTY_MANUAL_DRAFT;
    const itemName = draft.itemName.trim();
    const quantity = Math.floor(Number(draft.quantity));
    const unitPrice = Number(draft.unitPrice);
    const modifiersSnapshot = draft.modifiersText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .map((name) => ({ name, price: 0 }));

    if (!itemName) {
      setManualErrors((prev) => ({ ...prev, [sessionId]: 'يرجى إدخال اسم الصنف.' }));
      return;
    }
    if (!Number.isFinite(quantity) || quantity < 1) {
      setManualErrors((prev) => ({ ...prev, [sessionId]: 'الكمية يجب أن تكون 1 على الأقل.' }));
      return;
    }
    if (!Number.isFinite(unitPrice) || unitPrice < 0) {
      setManualErrors((prev) => ({ ...prev, [sessionId]: 'يرجى إدخال سعر وحدة صالح.' }));
      return;
    }

    // مفتاح idempotency ثابت لنفس محاولة الإضافة لمنع التكرار عند إعادة المحاولة
    const fingerprint = JSON.stringify([
      sessionId,
      itemName,
      quantity,
      unitPrice,
      draft.sizeSnapshot.trim(),
      modifiersSnapshot,
    ]);
    const existing = manualKeysRef.current[sessionId];
    const idempotencyKey =
      existing && existing.fingerprint === fingerprint
        ? existing.key
        : generateSessionIdempotencyKey();
    manualKeysRef.current[sessionId] = { fingerprint, key: idempotencyKey };

    setManualErrors((prev) => {
      const n = { ...prev };
      delete n[sessionId];
      return n;
    });
    setManualSavingIds((prev) => ({ ...prev, [sessionId]: true }));
    try {
      const res = await onAddManualItem({
        sessionId,
        itemName,
        quantity,
        unitPrice,
        idempotencyKey,
        sizeSnapshot: draft.sizeSnapshot.trim() || null,
        modifiersSnapshot: modifiersSnapshot.length > 0 ? modifiersSnapshot : null,
      });
      if (!res.ok) {
        setManualErrors((prev) => ({
          ...prev,
          [sessionId]: res.message || 'تعذر إضافة الصنف اليدوي.',
        }));
        return;
      }
      delete manualKeysRef.current[sessionId];
      setManualDrafts((prev) => ({ ...prev, [sessionId]: EMPTY_MANUAL_DRAFT }));
      setManualOpenIds((prev) => ({ ...prev, [sessionId]: false }));
    } finally {
      setManualSavingIds((prev) => ({ ...prev, [sessionId]: false }));
    }
  };

  const handleClose = async (session: LiveTableSession) => {
    if (!permissions.canCloseSessions || closingSessionIds[session.id]) return;
    setSessionErrors((prev) => {
      const n = { ...prev };
      delete n[session.id];
      return n;
    });
    setClosingSessionIds((prev) => ({ ...prev, [session.id]: true }));
    try {
      const res = await onCloseSession(session.id, session.pendingItemsCount);
      if (!res.ok) {
        setSessionErrors((prev) => ({
          ...prev,
          [session.id]: res.message || 'تعذر إغلاق الجلسة.',
        }));
      }
    } finally {
      setClosingSessionIds((prev) => ({ ...prev, [session.id]: false }));
    }
  };

  const handleBillAction = async (
    bill: LiveBillRequest,
    status: BillRequestActionStatus,
  ) => {
    if (!permissions.canManageBillRequests || handlingBillIds[bill.id]) return;
    setHandlingBillIds((prev) => ({ ...prev, [bill.id]: true }));
    try {
      await onHandleBillRequest(bill.id, status);
    } finally {
      setHandlingBillIds((prev) => ({ ...prev, [bill.id]: false }));
    }
  };

  const handleResolveCall = async (call: LiveWaiterCall) => {
    if (
      !permissions.canResolveWaiterCalls ||
      call.status !== 'pending' ||
      resolvingCallIds[call.id]
    ) {
      return;
    }
    setResolvingCallIds((prev) => ({ ...prev, [call.id]: true }));
    try {
      await onResolveWaiterCall(call.id, call.status);
    } finally {
      setResolvingCallIds((prev) => ({ ...prev, [call.id]: false }));
    }
  };

  const inputClass =
    'w-full bg-charcoal border border-gold/30 focus:border-gold rounded-xl px-2.5 py-1.5 text-xs text-white outline-none';

  const renderWaiterCallsSection = () => (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-red-300 flex items-center gap-2">
          <i className="fa-solid fa-bell-concierge" />
          استدعاءات الويتر النشطة ({activeWaiterCalls.length})
        </h3>
        {onRefresh && (
          <button
            type="button"
            disabled={loading}
            onClick={onRefresh}
            className="px-3 py-1 rounded-xl bg-charcoal border border-gold/30 text-gold-light text-[11px] font-bold hover:border-gold disabled:opacity-50"
          >
            <i className={`fa-solid fa-rotate-right ml-1 ${loading ? 'fa-spin' : ''}`} />
            تحديث من القاعدة
          </button>
        )}
      </div>

      {activeWaiterCalls.length === 0 ? (
        <div className="p-4 rounded-2xl bg-obsidian/60 border border-gold/15 text-xs text-neutral-400 text-center">
          لا توجد استدعاءات ويتر نشطة حاليًا.
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 gap-2.5">
          {activeWaiterCalls.map((c) => {
            const meta = WAITER_STATUS_META[c.status] || WAITER_STATUS_META.pending;
            return (
              <div
                key={c.id}
                className="p-3 rounded-2xl bg-red-500/10 border border-red-500/40 flex flex-col gap-2 text-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <strong className="text-white">
                        {c.tableId ? `طاولة ${c.tableNumber} (${c.tableName})` : c.tableName}
                      </strong>
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${meta.cls}`}>
                        {meta.label}
                      </span>
                    </div>
                    <div className="text-red-200 font-semibold mt-1">{c.reason}</div>
                    <div className="text-[11px] text-neutral-300 mt-0.5">
                      ملاحظة العميل: {c.note || 'بدون ملاحظات'}
                    </div>
                    <div className="text-[10px] text-neutral-400 mt-0.5">
                      <i className="fa-regular fa-clock ml-1" />
                      {c.createdAtDisplay || 'الآن'}
                    </div>
                  </div>
                  {permissions.canResolveWaiterCalls && c.status === 'pending' && (
                    <button
                      type="button"
                      disabled={Boolean(resolvingCallIds[c.id])}
                      onClick={() => void handleResolveCall(c)}
                      className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[11px] shrink-0 disabled:opacity-50"
                    >
                      {resolvingCallIds[c.id] ? 'جارٍ الحل...' : 'تم الحل'}
                    </button>
                  )}
                </div>
                {c.status === 'acknowledged' && (
                  <div className="text-[10px] text-amber-200/90 border-t border-amber-500/20 pt-1.5">
                    الدالة المنشورة حاليًا تدعم إنهاء الاستدعاء في حالة الانتظار (pending) فقط ولا تدعم إنهاء حالة جارٍ المتابعة (acknowledged).
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {recentResolvedCalls.length > 0 && (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2 pt-1">
          {recentResolvedCalls.map((c) => {
            const meta = WAITER_STATUS_META[c.status] || WAITER_STATUS_META.resolved;
            return (
              <div
                key={c.id}
                className="p-2.5 rounded-xl bg-obsidian/60 border border-white/10 text-[11px] flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="text-neutral-200 font-bold truncate">
                    {c.tableId ? `طاولة ${c.tableNumber} — ${c.reason}` : `${c.tableName} — ${c.reason}`}
                  </div>
                  <div className="text-[10px] text-neutral-400 truncate">
                    {c.createdAtDisplay}
                  </div>
                </div>
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border shrink-0 ${meta.cls}`}>
                  {meta.label}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );

  // دور الويتر: عرض استدعاءات الويتر وحلّها فقط دون أي صلاحيات كاشير
  if (!permissions.canReviewBatches && !permissions.canManageBillRequests) {
    return (
      <div className="space-y-4">
        {error && (
          <div className="p-3 rounded-2xl bg-red-500/10 border border-red-500/40 text-[11px] text-red-200">
            <i className="fa-solid fa-triangle-exclamation ml-1.5" />
            {error}
          </div>
        )}
        {realtimeNotice && (
          <div className="p-2.5 rounded-2xl bg-amber-500/10 border border-amber-500/35 text-[11px] text-amber-200">
            <i className="fa-solid fa-wifi ml-1.5" />
            {realtimeNotice}
          </div>
        )}
        <div className="p-3 rounded-2xl bg-obsidian/70 border border-gold/25 text-xs text-neutral-300">
          صلاحية الحساب الحالي: <strong className="text-gold-light">ويتر</strong> — يمكنك مشاهدة استدعاءات الويتر وحلّها فقط.
        </div>
        {renderWaiterCallsSection()}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {error && (
        <div className="p-3 rounded-2xl bg-red-500/10 border border-red-500/40 text-[11px] text-red-200">
          <i className="fa-solid fa-triangle-exclamation ml-1.5" />
          {error}
        </div>
      )}

      {realtimeNotice && (
        <div className="p-2.5 rounded-2xl bg-amber-500/10 border border-amber-500/35 text-[11px] text-amber-200">
          <i className="fa-solid fa-wifi ml-1.5" />
          {realtimeNotice}
        </div>
      )}

      {/* استدعاءات الويتر */}
      {renderWaiterCallsSection()}

      {/* الجلسات المفتوحة */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-gold-light">
            جلسات الطاولات المفتوحة والفواتير ({openSessions.length})
          </h3>
          <span className="text-[11px] text-neutral-400">
            بيانات حية من Supabase — الأصناف المعلقة لا تُعد مستحقة قبل اعتمادها
          </span>
        </div>

        {openSessions.length === 0 ? (
          <div className="text-center py-10 text-neutral-400 text-xs rounded-2xl bg-obsidian/50 border border-gold/15">
            {loading
              ? 'جارٍ تحميل جلسات الطاولات المفتوحة...'
              : 'لا توجد جلسات طاولات مفتوحة حاليًا.'}
          </div>
        ) : (
          <div className="space-y-4">
            {openSessions.map((session) => {
              const isCollapsed = Boolean(collapsedSessionIds[session.id]);
              const activeBillReq = session.billRequests.find(
                (b) => b.status === 'pending' || b.status === 'acknowledged',
              );
              const draft = manualDrafts[session.id] || EMPTY_MANUAL_DRAFT;
              const manualOpen = Boolean(manualOpenIds[session.id]);
              const canClose = session.pendingItemsCount === 0;
              const invoice = session.sharedInvoice;
              const invoiceError = session.sharedInvoiceError;
              const pendingBatches = session.batches.filter((b) =>
                b.items.some((i) => i.status === 'pending'),
              );
              const unavailableItems = session.batches.flatMap((b) =>
                b.items.filter((i) => i.status === 'unavailable'),
              );

              return (
                <div
                  key={session.id}
                  className="p-4 rounded-2xl bg-obsidian/85 border border-gold/30 space-y-4"
                >
                  {/* رأس الجلسة */}
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gold/15 pb-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-extrabold text-gold-gradient text-sm">
                          طاولة {session.tableNumber}
                        </span>
                        <span className="text-xs text-white font-bold">{session.tableName}</span>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/35">
                          جلسة مفتوحة
                        </span>
                        {session.newBatchesCount > 0 && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-500/20 text-blue-200 border border-blue-500/40">
                            {session.newBatchesCount} دفعات جديدة
                          </span>
                        )}
                        {activeBillReq && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/20 text-amber-200 border border-amber-500/40">
                            <i className="fa-solid fa-receipt ml-1" />
                            طلب فاتورة
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-3 text-[11px] text-neutral-400">
                        <span>فُتحت: {session.openedAtDisplay || '—'}</span>
                        <span>معلقة: <strong className="text-blue-300">{session.pendingItemsCount}</strong></span>
                        <span>مقبولة: <strong className="text-emerald-300">{session.acceptedItemsCount}</strong></span>
                        <span>غير متوفرة: <strong className="text-red-300">{session.unavailableItemsCount}</strong></span>
                        <span>استدعاءات: <strong className="text-amber-300">{session.waiterCalls.filter((w) => w.status === 'pending').length}</strong></span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap">
                      {permissions.canAddManualItems && (
                        <button
                          type="button"
                          onClick={() =>
                            setManualOpenIds((prev) => ({
                              ...prev,
                              [session.id]: !prev[session.id],
                            }))
                          }
                          className="px-3 py-1 rounded-xl bg-charcoal border border-gold/40 text-gold-light text-[11px] font-bold hover:bg-gold/15"
                        >
                          <i className="fa-solid fa-plus ml-1" />
                          إضافة صنف يدوي
                        </button>
                      )}
                      {permissions.canCloseSessions && (
                        <button
                          type="button"
                          disabled={!canClose || Boolean(closingSessionIds[session.id])}
                          onClick={() => void handleClose(session)}
                          title={
                            canClose
                              ? 'إغلاق الفاتورة وإنهاء الجلسة'
                              : 'لا يمكن الإغلاق قبل مراجعة جميع الأصناف المعلقة'
                          }
                          className={`px-3 py-1 rounded-xl text-[11px] font-bold border transition-colors disabled:opacity-45 disabled:cursor-not-allowed ${
                            canClose
                              ? 'bg-emerald-600/30 border-emerald-500/50 text-emerald-200 hover:bg-emerald-600/45'
                              : 'bg-neutral-700/40 border-neutral-500/40 text-neutral-300'
                          }`}
                        >
                          <i className="fa-solid fa-file-invoice-dollar ml-1" />
                          {closingSessionIds[session.id] ? 'جارٍ الإغلاق...' : 'إغلاق الحساب'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          setCollapsedSessionIds((prev) => ({
                            ...prev,
                            [session.id]: !prev[session.id],
                          }))
                        }
                        className="px-2.5 py-1 rounded-xl bg-charcoal border border-gold/25 text-neutral-300 text-[11px] font-bold"
                      >
                        <i className={`fa-solid ${isCollapsed ? 'fa-chevron-down' : 'fa-chevron-up'}`} />
                      </button>
                    </div>
                  </div>

                  {sessionErrors[session.id] && (
                    <div
                      role="alert"
                      className="p-2.5 rounded-xl bg-red-500/10 border border-red-500/40 text-[11px] text-red-200"
                    >
                      {sessionErrors[session.id]}
                    </div>
                  )}

                  {/* الفاتورة المشتركة: المصدر المعتمد لبنود الفاتورة والإجماليات من get_shared_invoice_v1 */}
                  {invoiceError || !invoice ? (
                    <div
                      role="alert"
                      className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/40 flex flex-wrap items-center justify-between gap-2 text-xs text-red-200"
                    >
                      <div className="space-y-0.5">
                        <div className="font-bold">
                          <i className="fa-solid fa-triangle-exclamation ml-1.5" />
                          تعذر تحميل الفاتورة المشتركة لهذه الجلسة
                        </div>
                        <div className="text-[11px] text-red-200/90">
                          {invoiceError || 'لم تصل بيانات الفاتورة من الخادم. لا يُعرض إجمالي صفر لتجنب التضليل.'}
                        </div>
                      </div>
                      {onRefresh && (
                        <button
                          type="button"
                          disabled={loading}
                          onClick={onRefresh}
                          className="px-3 py-1.5 rounded-xl bg-red-500/20 border border-red-400/50 text-red-100 text-[11px] font-bold hover:bg-red-500/30 disabled:opacity-50"
                        >
                          <i className={`fa-solid fa-rotate-right ml-1 ${loading ? 'fa-spin' : ''}`} />
                          إعادة المحاولة
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="p-3.5 rounded-xl bg-charcoal/85 border border-gold/25 space-y-3 text-xs">
                      <div className="grid sm:grid-cols-3 gap-3 pb-3 border-b border-gold/15">
                        <div>
                          <div className="text-[10px] text-neutral-400">المعتمد</div>
                          <div className="text-sm font-extrabold text-emerald-300 mt-0.5">
                            {invoice.approvedTotal} {invoice.currency}
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] text-neutral-400">
                            المعلق (غير مستحق قبل الاعتماد)
                          </div>
                          <div className="text-sm font-extrabold text-blue-300 mt-0.5">
                            {invoice.pendingTotal} {invoice.currency}
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] text-neutral-400">الإجمالي الشامل</div>
                          <div className="text-base font-extrabold text-gold-light mt-0.5">
                            {invoice.grandTotal} {invoice.currency}
                          </div>
                        </div>
                      </div>

                      {/* بنود الفاتورة المعتمدة (تشمل طلبات العملاء المقبولة + أصناف الكاشير) */}
                      <div className="space-y-1.5">
                        <div className="text-[11px] font-bold text-emerald-300">
                          بنود الفاتورة المعتمدة ({invoice.approvedItems.length})
                        </div>
                        {invoice.approvedItems.length === 0 ? (
                          <div className="text-[11px] text-neutral-400">
                            لا توجد أصناف معتمدة في الفاتورة حتى الآن.
                          </div>
                        ) : (
                          <div className="space-y-1.5">
                            {invoice.approvedItems.map((it, idx) => (
                              <div
                                key={it.id || `approved-${session.id}-${idx}`}
                                className="p-2 rounded-lg bg-obsidian/70 border border-emerald-500/20 flex flex-wrap items-start justify-between gap-2"
                              >
                                <div className="min-w-0 flex-1 space-y-0.5">
                                  <div className="font-bold text-white">
                                    {it.name}
                                    {it.size ? ` (${it.size})` : ''} × {it.quantity}
                                  </div>
                                  {it.modifiers.length > 0 && (
                                    <div className="text-[10px] text-neutral-400">
                                      الإضافات:{' '}
                                      {it.modifiers
                                        .map((m) =>
                                          m.price && m.price > 0
                                            ? `${m.name} (+${m.price})`
                                            : m.name,
                                        )
                                        .join('، ')}
                                    </div>
                                  )}
                                  {it.note && (
                                    <div className="text-[10px] text-amber-300">
                                      ملاحظة: {it.note}
                                    </div>
                                  )}
                                  <div className="text-[10px] text-neutral-400">
                                    سعر الوحدة: {it.unitPrice} {invoice.currency}
                                  </div>
                                </div>
                                <div className="font-extrabold text-emerald-300 text-[11px] shrink-0">
                                  {it.lineTotal} {invoice.currency}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* بنود معلقة من الفاتورة المشتركة (غير مستحقة قبل اعتماد الكاشير) */}
                      {invoice.pendingItems.length > 0 && (
                        <div className="space-y-1.5 pt-2 border-t border-white/10">
                          <div className="text-[11px] font-bold text-blue-300">
                            أصناف معلقة في انتظار الموافقة ({invoice.pendingItems.length}) — غير مستحقة قبل الاعتماد
                          </div>
                          <div className="space-y-1">
                            {invoice.pendingItems.map((it, idx) => (
                              <div
                                key={it.id || `pending-${session.id}-${idx}`}
                                className="p-2 rounded-lg bg-blue-500/10 border border-blue-500/25 flex flex-wrap items-start justify-between gap-2"
                              >
                                <div className="min-w-0 flex-1 space-y-0.5">
                                  <div className="font-bold text-blue-100">
                                    {it.name}
                                    {it.size ? ` (${it.size})` : ''} × {it.quantity}
                                  </div>
                                  {it.note && (
                                    <div className="text-[10px] text-amber-200">
                                      ملاحظة: {it.note}
                                    </div>
                                  )}
                                </div>
                                <div className="font-bold text-blue-200 text-[11px] shrink-0">
                                  {it.lineTotal} {invoice.currency}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {!isCollapsed && (
                    <div className="space-y-4">
                      {/* طلبات الفاتورة الواردة */}
                      {session.billRequests.length > 0 && (
                        <div className="space-y-2">
                          <h4 className="text-xs font-bold text-amber-300">
                            <i className="fa-solid fa-receipt ml-1.5" />
                            طلبات الفاتورة ({session.billRequests.length})
                          </h4>
                          <div className="space-y-2">
                            {session.billRequests.map((br) => {
                              const meta = BILL_STATUS_META[br.status] || BILL_STATUS_META.pending;
                              const isClosedReq =
                                br.status === 'fulfilled' || br.status === 'cancelled';
                              return (
                                <div
                                  key={br.id}
                                  className="p-3 rounded-xl bg-amber-500/5 border border-amber-500/35 flex flex-wrap items-center justify-between gap-2 text-xs"
                                >
                                  <div className="space-y-0.5">
                                    <div className="flex items-center gap-2 flex-wrap">
                                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${meta.cls}`}>
                                        {meta.label}
                                      </span>
                                      <span className="text-[10px] text-neutral-400">
                                        {br.requestedAtDisplay}
                                      </span>
                                    </div>
                                    {br.note && (
                                      <div className="text-[11px] text-neutral-200">{br.note}</div>
                                    )}
                                  </div>
                                  {permissions.canManageBillRequests && !isClosedReq && (
                                    <div className="flex gap-1.5 flex-wrap">
                                      {br.status !== 'acknowledged' && (
                                        <button
                                          type="button"
                                          disabled={Boolean(handlingBillIds[br.id])}
                                          onClick={() => void handleBillAction(br, 'acknowledged')}
                                          className="px-2.5 py-1 rounded-lg bg-blue-500/20 border border-blue-500/40 text-blue-200 text-[10px] font-bold disabled:opacity-50"
                                        >
                                          تم الاطلاع
                                        </button>
                                      )}
                                      <button
                                        type="button"
                                        disabled={Boolean(handlingBillIds[br.id])}
                                        onClick={() => void handleBillAction(br, 'fulfilled')}
                                        className="px-2.5 py-1 rounded-lg bg-emerald-500/20 border border-emerald-500/40 text-emerald-200 text-[10px] font-bold disabled:opacity-50"
                                      >
                                        تم التنفيذ
                                      </button>
                                      <button
                                        type="button"
                                        disabled={Boolean(handlingBillIds[br.id])}
                                        onClick={() => void handleBillAction(br, 'cancelled')}
                                        className="px-2.5 py-1 rounded-lg bg-red-500/20 border border-red-500/40 text-red-200 text-[10px] font-bold disabled:opacity-50"
                                      >
                                        إلغاء
                                      </button>
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {/* نموذج إضافة صنف يدوي */}
                      {manualOpen && permissions.canAddManualItems && (
                        <form
                          onSubmit={(e) => void handleManualSubmit(e, session.id)}
                          className="p-3 rounded-2xl bg-charcoal/90 border border-gold/35 space-y-2.5"
                        >
                          <div className="text-xs font-bold text-gold-light">
                            إضافة صنف يدوي إلى فاتورة طاولة {session.tableNumber}
                          </div>
                          {manualErrors[session.id] && (
                            <div className="p-2 rounded-lg bg-red-500/10 border border-red-500/40 text-[11px] text-red-200">
                              {manualErrors[session.id]}
                            </div>
                          )}
                          <div className="grid sm:grid-cols-3 gap-2">
                            <input
                              type="text"
                              placeholder="اسم الصنف *"
                              value={draft.itemName}
                              onChange={(e) =>
                                updateManualDraft(session.id, { itemName: e.target.value })
                              }
                              className={inputClass}
                            />
                            <input
                              type="number"
                              min={1}
                              placeholder="الكمية *"
                              value={draft.quantity}
                              onChange={(e) =>
                                updateManualDraft(session.id, { quantity: e.target.value })
                              }
                              className={inputClass}
                            />
                            <input
                              type="number"
                              min={0}
                              step="0.01"
                              placeholder="سعر الوحدة *"
                              value={draft.unitPrice}
                              onChange={(e) =>
                                updateManualDraft(session.id, { unitPrice: e.target.value })
                              }
                              className={inputClass}
                            />
                          </div>
                          <div className="grid sm:grid-cols-2 gap-2">
                            <input
                              type="text"
                              placeholder="الحجم (اختياري)"
                              value={draft.sizeSnapshot}
                              onChange={(e) =>
                                updateManualDraft(session.id, { sizeSnapshot: e.target.value })
                              }
                              className={inputClass}
                            />
                            <input
                              type="text"
                              placeholder="الإضافات مفصولة بفاصلة (اختياري)"
                              value={draft.modifiersText}
                              onChange={(e) =>
                                updateManualDraft(session.id, { modifiersText: e.target.value })
                              }
                              className={inputClass}
                            />
                          </div>
                          <div className="flex gap-2">
                            <button
                              type="submit"
                              disabled={Boolean(manualSavingIds[session.id])}
                              className="px-4 py-1.5 rounded-xl bg-gold text-obsidian text-xs font-extrabold disabled:opacity-50"
                            >
                              {manualSavingIds[session.id] ? 'جارٍ الإضافة...' : 'حفظ الصنف'}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setManualOpenIds((prev) => ({ ...prev, [session.id]: false }))
                              }
                              className="px-3 py-1.5 rounded-xl bg-obsidian border border-gold/25 text-neutral-300 text-xs font-bold"
                            >
                              إلغاء
                            </button>
                          </div>
                        </form>
                      )}

                      {/* قسم مراجعة الدفعات المعلقة فقط — لمنع تكرار الأصناف المعتمدة المعروضة في الفاتورة المشتركة أعلاه */}
                      <div className="space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h4 className="text-xs font-bold text-gold-light">
                            <i className="fa-solid fa-layer-group ml-1.5" />
                            دفعات الطلبات بانتظار المراجعة ({pendingBatches.length})
                          </h4>
                          <span className="text-[10px] text-neutral-400">
                            الأصناف المعتمدة معروضة في الفاتورة المشتركة أعلاه لمنع التكرار
                          </span>
                        </div>
                        {pendingBatches.length === 0 ? (
                          <div className="p-3 rounded-xl bg-charcoal/50 border border-white/10 text-[11px] text-neutral-400">
                            لا توجد دفعات طلبات بانتظار المراجعة حاليًا.
                          </div>
                        ) : (
                          pendingBatches.map((batch) => {
                            const hasPending = batch.items.some((i) => i.status === 'pending');
                            const decisionsForBatch = itemDecisions[batch.id] || {};
                            return (
                              <div
                                key={batch.id}
                                className={`p-3 rounded-xl border space-y-2.5 ${
                                  hasPending
                                    ? 'bg-blue-500/5 border-blue-500/35'
                                    : 'bg-charcoal/85 border-gold/15'
                                }`}
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2 text-xs border-b border-white/10 pb-2">
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <span
                                      className="font-bold text-gold-light"
                                      title="ترتيب زمني محلي للعرض حسب وقت الإرسال"
                                    >
                                      الدفعة ({batch.displayOrder})
                                    </span>
                                    <span className="text-[11px] text-neutral-400">
                                      أُرسلت: {batch.submittedAtDisplay || '—'}
                                    </span>
                                  </div>
                                  <span
                                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                      hasPending
                                        ? 'bg-blue-500/20 text-blue-200 border-blue-500/40'
                                        : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                                    }`}
                                  >
                                    {hasPending ? 'بانتظار المراجعة' : 'تمت المراجعة'}
                                  </span>
                                </div>

                                {batchErrors[batch.id] && (
                                  <div className="p-2 rounded-lg bg-red-500/10 border border-red-500/40 text-[11px] text-red-200">
                                    {batchErrors[batch.id]}
                                  </div>
                                )}

                                <div className="space-y-2">
                                  {batch.items.map((item) => {
                                    const isPending = item.status === 'pending';
                                    const draftDecision =
                                      decisionsForBatch[item.id]?.decision || 'accepted';
                                    const draftReason = decisionsForBatch[item.id]?.reason || '';

                                    return (
                                      <div
                                        key={item.id}
                                        className={`p-2.5 rounded-xl border text-xs space-y-2 ${
                                          item.status === 'unavailable' ||
                                          (isPending && draftDecision === 'unavailable')
                                            ? 'bg-red-500/10 border-red-500/35'
                                            : 'bg-obsidian/70 border-gold/15'
                                        }`}
                                      >
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                          <div className="min-w-0 flex-1 space-y-0.5">
                                            <div className="flex items-center gap-2 flex-wrap">
                                              <span
                                                className={`font-bold ${
                                                  item.status === 'unavailable'
                                                    ? 'text-red-200 line-through'
                                                    : 'text-white'
                                                }`}
                                              >
                                                {item.itemName}
                                                {item.sizeSnapshot ? ` (${item.sizeSnapshot})` : ''}{' '}
                                                × {item.quantity}
                                              </span>
                                              {getItemBadge(item.status)}
                                            </div>
                                            {item.modifiersSnapshot.length > 0 && (
                                              <div className="text-[10px] text-neutral-400">
                                                الإضافات:{' '}
                                                {item.modifiersSnapshot
                                                  .map((m) =>
                                                    m.price && m.price > 0
                                                      ? `${m.name} (+${m.price})`
                                                      : m.name,
                                                  )
                                                  .join('، ')}
                                              </div>
                                            )}
                                            {item.customerNote && (
                                              <div className="text-[11px] text-amber-300">
                                                ملاحظة العميل: {item.customerNote}
                                              </div>
                                            )}
                                            {item.status === 'unavailable' &&
                                              item.unavailableReason && (
                                                <div className="text-[10px] text-red-300">
                                                  السبب: {item.unavailableReason}
                                                </div>
                                              )}
                                          </div>

                                          <div className="flex items-center gap-2 shrink-0">
                                            <span
                                              className={`font-bold text-[11px] ${
                                                item.status === 'unavailable'
                                                  ? 'text-red-300 line-through'
                                                  : 'text-gold-light'
                                              }`}
                                            >
                                              {item.lineTotal} {invoice?.currency || 'ج.م'}
                                            </span>
                                          </div>
                                        </div>

                                        {isPending && permissions.canReviewBatches && (
                                          <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-white/5">
                                            <button
                                              type="button"
                                              onClick={() =>
                                                setDecisionForItem(batch.id, item.id, 'accepted')
                                              }
                                              className={`px-2.5 py-1 rounded-lg text-[10px] font-bold border ${
                                                draftDecision === 'accepted'
                                                  ? 'bg-emerald-500/25 border-emerald-400 text-emerald-200'
                                                  : 'bg-charcoal border-white/15 text-neutral-300'
                                              }`}
                                            >
                                              قبول
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() =>
                                                setDecisionForItem(
                                                  batch.id,
                                                  item.id,
                                                  'unavailable',
                                                  draftReason,
                                                )
                                              }
                                              className={`px-2.5 py-1 rounded-lg text-[10px] font-bold border ${
                                                draftDecision === 'unavailable'
                                                  ? 'bg-red-500/25 border-red-400 text-red-200'
                                                  : 'bg-charcoal border-white/15 text-neutral-300'
                                              }`}
                                            >
                                              غير متوفر
                                            </button>
                                            {draftDecision === 'unavailable' && (
                                              <input
                                                type="text"
                                                placeholder="سبب عدم التوفر (اختياري)"
                                                value={draftReason}
                                                onChange={(e) =>
                                                  setDecisionForItem(
                                                    batch.id,
                                                    item.id,
                                                    'unavailable',
                                                    e.target.value,
                                                  )
                                                }
                                                className="flex-1 min-w-[160px] bg-charcoal border border-red-500/40 rounded-lg px-2 py-1 text-[11px] text-white outline-none"
                                              />
                                            )}
                                          </div>
                                        )}
                                      </div>
                                    );
                                  })}
                                </div>

                                {hasPending && permissions.canReviewBatches && (
                                  <div className="flex items-center justify-between flex-wrap gap-2 pt-1">
                                    <span className="text-[10px] text-neutral-400">
                                      تُقبل الأصناف المتاحة وتُرفض غير المتوفرة بشكل مستقل داخل نفس الدفعة.
                                    </span>
                                    <button
                                      type="button"
                                      disabled={Boolean(reviewingBatchIds[batch.id])}
                                      onClick={() => void handleSubmitBatchReview(batch)}
                                      className="px-4 py-1.5 rounded-xl bg-gold text-obsidian text-xs font-extrabold disabled:opacity-50"
                                    >
                                      {reviewingBatchIds[batch.id]
                                        ? 'جارٍ اعتماد المراجعة...'
                                        : 'اعتماد مراجعة الدفعة'}
                                    </button>
                                  </div>
                                )}
                              </div>
                            );
                          })
                        )}
                        {unavailableItems.length > 0 && (
                          <details className="p-2.5 rounded-xl bg-red-500/5 border border-red-500/25 text-[11px]">
                            <summary className="cursor-pointer font-bold text-red-300">
                              أصناف تم تحديدها كغير متوفرة ({unavailableItems.length})
                            </summary>
                            <div className="mt-2 space-y-1">
                              {unavailableItems.map((it) => (
                                <div key={it.id} className="flex justify-between gap-2 text-red-200/90">
                                  <span className="line-through">
                                    {it.itemName} × {it.quantity}
                                    {it.unavailableReason ? ` — ${it.unavailableReason}` : ''}
                                  </span>
                                  <span>{it.lineTotal} {invoice?.currency || 'ج.م'}</span>
                                </div>
                              ))}
                            </div>
                          </details>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* أرشيف الجلسات المغلقة (قراءة فقط — لا تُعاد فتح نفس الجلسة) */}
      <div className="space-y-2.5 pt-2 border-t border-gold/15">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-neutral-300 flex items-center gap-2">
            <i className="fa-solid fa-box-archive text-gold" />
            الجلسات المغلقة ({closedSessions.length})
          </h3>
          <span className="text-[10px] text-neutral-400">
            لا تُعاد فتح الجلسات المنتهية — مسح QR الثابت لاحقًا ينشئ جلسة وفاتورة جديدتين
          </span>
        </div>

        {closedSessions.length === 0 ? (
          <div className="p-4 rounded-2xl bg-obsidian/50 border border-white/10 text-xs text-neutral-500 text-center">
            لا توجد جلسات مغلقة بعد.
          </div>
        ) : (
          <div className="space-y-2.5">
            {closedSessions.map((session) => {
              const expanded = Boolean(expandedClosedIds[session.id]);
              return (
                <div
                  key={session.id}
                  className="p-3.5 rounded-2xl bg-obsidian/70 border border-neutral-600/35 space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <strong className="text-white">
                          طاولة {session.tableNumber} ({session.tableName})
                        </strong>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-neutral-600/30 text-neutral-200">
                          انتهت الجلسة
                        </span>
                      </div>
                      <div className="text-[10px] text-neutral-400 mt-0.5">
                        فُتحت: {session.openedAtDisplay} • أُغلقت: {session.closedAtDisplay || '—'}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-extrabold text-gold-light bg-gold/10 px-2.5 py-1 rounded-lg">
                        {session.sharedInvoice?.approvedTotal ?? 0} {session.sharedInvoice?.currency || 'ج.م'}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedClosedIds((prev) => ({
                            ...prev,
                            [session.id]: !prev[session.id],
                          }))
                        }
                        className="px-2.5 py-1 rounded-xl bg-charcoal border border-gold/25 text-neutral-300 text-[11px] font-bold"
                      >
                        {expanded ? 'إخفاء' : 'عرض التفاصيل'}
                      </button>
                    </div>
                  </div>

                  {expanded && (
                    <div className="space-y-2 border-t border-white/10 pt-2 text-[11px]">
                      <div className="text-neutral-400">
                        هذه الجلسة مغلقة ولا يمكن إعادة فتحها. مسح كارت QR الثابت للطاولة ينشئ جلسة وفاتورة جديدتين.
                      </div>
                      {session.batches.map((b) => (
                        <div
                          key={b.id}
                          className="p-2 rounded-xl bg-charcoal/80 border border-white/10 space-y-1"
                        >
                          <div className="font-bold text-neutral-200">
                            الدفعة ({b.displayOrder}) — {b.submittedAtDisplay || '—'}
                          </div>
                          {b.items.map((it) => (
                            <div key={it.id} className="flex justify-between gap-2">
                              <span
                                className={
                                  it.status === 'unavailable'
                                    ? 'line-through text-red-200'
                                    : 'text-neutral-200'
                                }
                              >
                                {it.itemName} × {it.quantity} {getItemBadge(it.status)}
                              </span>
                              <span className="text-gold-light">
                                {it.lineTotal} {session.sharedInvoice?.currency || 'ج.م'}
                              </span>
                            </div>
                          ))}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
