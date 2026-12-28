import { useRef, useState } from 'react';
import type { FormEvent } from 'react';
import {
  calculateTotals,
  flattenOrderItems,
  getActiveInvoiceForTable,
  getUnprocessedBatches,
} from '../../utils/invoiceEngine';
import { QrCameraScanner } from '../QrCameraScanner';
import type { ParsedQrCard } from '../../utils/qrCardParser';
import type { AppState, TableInfo, TableStatus } from '../../types/admin';
import {
  BIND_RPC_ERROR_MESSAGES,
  buildBindRequestFingerprint,
  generateBindIdempotencyKey,
} from '../../services/tablesService';
import type { SaveTableResult, TableFormInput } from '../../services/tablesService';
import type { DbSyncStatus } from './MenuTab';

interface TablesTabProps {
  state: AppState;
  restaurantId?: string | null;
  dbSyncStatus?: DbSyncStatus;
  dbError?: string | null;
  /** خريطة مؤقتة بالذاكرة لحالات البطاقات المؤكدة من RPC خلال الجلسة الحالية (مثل active) */
  confirmedCardStatuses?: Record<string, string>;
  /** معرّفات الطاولات التي لديها جلسة فاتورة مفتوحة حاليًا (منفصلة عن is_active وservice_status) */
  openSessionTableIds?: string[];
  canManageCatalog?: boolean;
  canManageServiceStatus?: boolean;
  onAddTable?: () => void;
  onSaveTable?: (input: TableFormInput, editingId?: string) => Promise<SaveTableResult>;
  onToggleArchiveTable?: (tableId: string, archived: boolean) => Promise<boolean>;
  onSetServiceStatus?: (
    tableId: string,
    status: 'open' | 'closed',
  ) => Promise<boolean>;
  onNotifyCustomerLinkUnavailable: (tableNumber: string) => void;
  onOpenOrdersTab?: () => void;
}

const STATUS_MAP: Record<TableStatus, [string, string]> = {
  available: ['متاحة', 'text-emerald-300 bg-emerald-500/15'],
  occupied: ['مشغولة', 'text-amber-300 bg-amber-500/15'],
  reserved: ['محجوزة', 'text-blue-300 bg-blue-500/15'],
};

interface ScannedQrState {
  rawPayload: string;
}

export function TablesTab({
  state,
  restaurantId = null,
  dbSyncStatus = 'unconfigured',
  dbError = null,
  confirmedCardStatuses = {},
  openSessionTableIds = [],
  canManageCatalog = true,
  canManageServiceStatus = true,
  onAddTable,
  onSaveTable,
  onToggleArchiveTable,
  onSetServiceStatus,
  onNotifyCustomerLinkUnavailable,
  onOpenOrdersTab,
}: TablesTabProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [serviceStatusUpdatingId, setServiceStatusUpdatingId] = useState<string | null>(null);
  const [editingTable, setEditingTable] = useState<TableInfo | null>(null);
  const [tableNumber, setTableNumber] = useState('');
  const [tableName, setTableName] = useState('');
  const [seats, setSeats] = useState(4);
  const [currentLinkedCardId, setCurrentLinkedCardId] = useState<string | null>(null);
  const [scannedQr, setScannedQr] = useState<ScannedQrState | null>(null);
  const [qrScanError, setQrScanError] = useState<string | null>(null);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [sortOrder, setSortOrder] = useState(0);
  const [isActive, setIsActive] = useState(true);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [canSafeRetry, setCanSafeRetry] = useState(false);

  const submittingRef = useRef(false);
  // الاحتفاظ بمفتاح منع التكرار وبصمة الطلب الأصلي لإعادة المحاولة الآمنة فقط عند تطابق الطلب
  const pendingBindAttemptRef = useRef<{ fingerprint: string; key: string } | null>(null);

  const resetQrFlow = () => {
    setScannedQr(null);
    setQrScanError(null);
    setScannerOpen(false);
    setCanSafeRetry(false);
    pendingBindAttemptRef.current = null;
  };

  const openNewModal = () => {
    if (!onSaveTable) {
      if (onAddTable) onAddTable();
      return;
    }
    setEditingTable(null);
    setTableNumber('');
    setTableName('');
    setSeats(4);
    setCurrentLinkedCardId(null);
    resetQrFlow();
    setFormError(null);
    setSortOrder(state.tables.length + 1);
    setIsActive(true);
    setModalOpen(true);
  };

  const openEditModal = (t: TableInfo) => {
    if (!onSaveTable) return;
    setEditingTable(t);
    setTableNumber(t.number);
    setTableName(t.name);
    setSeats(t.seats);
    setCurrentLinkedCardId(t.qrCardId || null);
    resetQrFlow();
    setFormError(null);
    setSortOrder(t.sortOrder ?? 0);
    setIsActive(t.isActive ?? true);
    setModalOpen(true);
  };

  const closeModal = () => {
    resetQrFlow();
    setModalOpen(false);
    setFormError(null);
  };

  const handleQrScanned = (parsed: ParsedQrCard) => {
    setScannerOpen(false);
    setFormError(null);
    setQrScanError(null);
    setCanSafeRetry(false);

    if (editingTable?.qrCardId) {
      setScannedQr(null);
      setQrScanError(BIND_RPC_ERROR_MESSAGES.restaurant_table_already_has_qr_card);
      return;
    }

    if (!parsed.ok || !parsed.rawPayload) {
      setScannedQr(null);
      setQrScanError(parsed.error || BIND_RPC_ERROR_MESSAGES.invalid_qr_payload);
      return;
    }

    // عند مسح بطاقة جديدة تتغير بيانات الطلب فيُصفَّر مفتاح منع التكرار ليُولَّد مفتاح جديد
    if (pendingBindAttemptRef.current) {
      pendingBindAttemptRef.current = null;
    }

    setScannedQr({ rawPayload: parsed.rawPayload });
  };

  const getOrCreateIdempotencyKey = (fingerprint: string): string => {
    if (
      pendingBindAttemptRef.current &&
      pendingBindAttemptRef.current.fingerprint === fingerprint
    ) {
      return pendingBindAttemptRef.current.key;
    }
    const freshKey = generateBindIdempotencyKey();
    pendingBindAttemptRef.current = { fingerprint, key: freshKey };
    return freshKey;
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    // منع النقر المزدوج المتزامن قبل إعادة التصيير
    if (!onSaveTable || saving || submittingRef.current) return;

    const isExistingTable = Boolean(editingTable);
    const hasExistingCard = Boolean(editingTable?.qrCardId);
    const wantsQrBind = !isExistingTable || Boolean(scannedQr);

    if (isExistingTable && hasExistingCard && scannedQr) {
      setFormError(BIND_RPC_ERROR_MESSAGES.restaurant_table_already_has_qr_card);
      return;
    }

    if (!isExistingTable && !tableNumber.trim()) {
      setFormError('يرجى إدخال رقم الطاولة.');
      return;
    }

    if (isExistingTable && !wantsQrBind && !tableNumber.trim()) {
      setFormError('يرجى إدخال رقم الطاولة.');
      return;
    }

    if (!isExistingTable && !scannedQr) {
      setFormError('يرجى مسح بطاقة QR بالكاميرا قبل حفظ الطاولة الجديدة.');
      return;
    }

    const effectiveNumber = isExistingTable && wantsQrBind ? null : tableNumber.trim();
    const effectiveName =
      isExistingTable && wantsQrBind
        ? editingTable?.name.trim() || null
        : tableName.trim() || null;
    const effectiveSeats =
      isExistingTable && wantsQrBind
        ? Math.max(1, Number(editingTable?.seats) || 4)
        : Math.max(1, Number(seats) || 4);
    const effectiveSortOrder =
      isExistingTable && wantsQrBind
        ? Number(editingTable?.sortOrder ?? 0)
        : Number(sortOrder) || 0;
    const effectiveIsActive =
      isExistingTable && wantsQrBind ? Boolean(editingTable?.isActive ?? true) : isActive;

    let idempotencyKey: string | null = null;
    if (wantsQrBind && scannedQr) {
      const fingerprint = buildBindRequestFingerprint({
        restaurantId: restaurantId || '',
        tableId: editingTable?.id || null,
        tableNumber: effectiveNumber,
        tableName: effectiveName,
        seats: effectiveSeats,
        sortOrder: effectiveSortOrder,
        isActive: effectiveIsActive,
        qrPayload: scannedQr.rawPayload,
      });
      idempotencyKey = getOrCreateIdempotencyKey(fingerprint);
    }

    submittingRef.current = true;
    setSaving(true);
    try {
      const res = await onSaveTable(
        {
          tableNumber: effectiveNumber || editingTable?.number || '',
          tableName: effectiveName || '',
          seats: effectiveSeats,
          sortOrder: effectiveSortOrder,
          isActive: effectiveIsActive,
          qrPayload: wantsQrBind && scannedQr ? scannedQr.rawPayload : null,
          idempotencyKey,
        },
        editingTable?.id,
      );

      if (res.ok) {
        closeModal();
        return;
      }

      if (res.errorCode === 'idempotency_key_reused_with_different_request') {
        pendingBindAttemptRef.current = null;
        setCanSafeRetry(false);
      } else {
        setCanSafeRetry(Boolean(wantsQrBind && res.isAmbiguousNetworkError));
      }

      setFormError(res.message || 'تعذر إتمام العملية. لم يتم حفظ التغييرات.');
    } finally {
      submittingRef.current = false;
      setSaving(false);
    }
  };

  const isEditingExistingUnlinked = Boolean(editingTable && !currentLinkedCardId);
  const isBindingToExistingTable = Boolean(isEditingExistingUnlinked && scannedQr);
  const inputClass =
    'w-full bg-charcoal border border-gold/30 focus:border-gold rounded-xl px-3 py-2 text-xs text-white outline-none disabled:opacity-60 disabled:cursor-not-allowed';

  return (
    <div className="space-y-4">
      {dbSyncStatus === 'error' && dbError && (
        <div className="p-3 rounded-2xl bg-red-500/10 border border-red-500/40 text-[11px] text-red-200">
          <i className="fa-solid fa-triangle-exclamation ml-1.5" />
          {dbError}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-gold-light">
            إدارة الطاولات وربط كروت QR ({state.tables.length})
          </h3>
          <p className="text-[11px] text-neutral-400">
            تُربط وتُفعّل بطاقات QR عبر مسح الكاميرا ودالة الخادم الذرية الواحدة مع منع التكرار وتحديث الحالة من قاعدة البيانات.
          </p>
        </div>
        {canManageCatalog && (
          <button
            type="button"
            onClick={openNewModal}
            className="px-3 py-1.5 rounded-xl bg-gold text-obsidian text-xs font-bold"
          >
            + إضافة طاولة
          </button>
        )}
      </div>

      {state.tables.length === 0 ? (
        <div className="p-8 rounded-2xl bg-obsidian/60 border border-gold/15 text-xs text-neutral-400 text-center">
          لا توجد طاولات مسجلة حاليًا.
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {state.tables.map((t) => {
            const openOrder = getActiveInvoiceForTable(state, t.id);
            const st = STATUS_MAP[t.status] || STATUS_MAP.available;
            const hasOpenSession = openSessionTableIds.includes(t.id);
            const isServiceOpen = t.serviceStatus === 'open';
            const isServiceClosed = t.serviceStatus === 'closed';
            const isUpdatingService = serviceStatusUpdatingId === t.id;
            const newCount = openOrder ? getUnprocessedBatches(openOrder).length : 0;
            const total = openOrder
              ? calculateTotals(state, flattenOrderItems(openOrder), openOrder.couponCode)
                  .grandTotal
              : 0;
            const archivedCount = state.closedInvoices.filter((c) => c.tableId === t.id).length;
            const isArchived = Boolean(t.archivedAt);
            const confirmedStatus = t.qrCardId
              ? confirmedCardStatuses[t.qrCardId.toLowerCase()]
              : undefined;

            return (
              <div
                key={t.id}
                className={`p-4 rounded-2xl bg-obsidian/85 border space-y-3 ${
                  isArchived ? 'border-neutral-600/50 opacity-75' : 'border-gold/25'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="font-bold text-white text-sm">{t.name}</div>
                    <div className="text-[11px] text-neutral-400">
                      رقم #{t.number} • {t.seats} مقاعد
                      {archivedCount > 0 ? ` • أرشيف: ${archivedCount}` : ''}
                    </div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                      isServiceOpen
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : isServiceClosed
                          ? 'bg-neutral-600/30 text-neutral-300'
                          : st[1]
                    }`}
                  >
                    {isServiceOpen
                      ? 'مفتوحة للعملاء'
                      : isServiceClosed
                        ? 'مغلقة للعملاء'
                        : st[0]}
                  </span>
                </div>

                {/* فصل صريح بين الحالات الثلاث: is_active / service_status / session.status */}
                <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                  <span
                    className={`px-2 py-0.5 rounded-lg border font-bold ${
                      t.isActive
                        ? 'bg-blue-500/10 border-blue-500/35 text-blue-200'
                        : 'bg-red-500/10 border-red-500/35 text-red-200'
                    }`}
                  >
                    السجل: {t.isActive ? 'مفعّل' : 'معطّل'}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-lg border font-bold ${
                      isServiceOpen
                        ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-200'
                        : isServiceClosed
                          ? 'bg-amber-500/10 border-amber-500/35 text-amber-200'
                          : 'bg-neutral-600/20 border-neutral-500/30 text-neutral-300'
                    }`}
                  >
                    الخدمة: {isServiceOpen ? 'مفتوحة' : isServiceClosed ? 'مغلقة' : 'غير محددة'}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-lg border font-bold ${
                      hasOpenSession
                        ? 'bg-gold/15 border-gold/40 text-gold-light'
                        : 'bg-charcoal border-white/10 text-neutral-400'
                    }`}
                  >
                    الجلسة: {hasOpenSession ? 'مفتوحة' : 'لا توجد'}
                  </span>
                </div>

                {canManageServiceStatus && onSetServiceStatus && !isArchived && (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={isUpdatingService || isServiceOpen}
                      onClick={async () => {
                        if (isUpdatingService) return;
                        setServiceStatusUpdatingId(t.id);
                        try {
                          await onSetServiceStatus(t.id, 'open');
                        } finally {
                          setServiceStatusUpdatingId(null);
                        }
                      }}
                      className="flex-1 py-1.5 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-200 text-[11px] font-bold hover:bg-emerald-500/25 disabled:opacity-45"
                    >
                      <i className="fa-solid fa-door-open ml-1" />
                      فتح الطاولة
                    </button>
                    <button
                      type="button"
                      disabled={isUpdatingService || isServiceClosed}
                      onClick={async () => {
                        if (isUpdatingService) return;
                        setServiceStatusUpdatingId(t.id);
                        try {
                          await onSetServiceStatus(t.id, 'closed');
                        } finally {
                          setServiceStatusUpdatingId(null);
                        }
                      }}
                      className="flex-1 py-1.5 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-200 text-[11px] font-bold hover:bg-amber-500/25 disabled:opacity-45"
                    >
                      <i className="fa-solid fa-door-closed ml-1" />
                      إغلاق الطاولة
                    </button>
                  </div>
                )}

                {(t.qrCardId || onSaveTable) && (
                  <div className="p-2 rounded-xl bg-charcoal/70 border border-gold/15 text-[10px] flex items-center justify-between gap-2">
                    <span className="text-neutral-400 truncate">
                      كارت QR:{' '}
                      <strong className={t.qrCardId ? 'text-gold-light' : 'text-neutral-500'}>
                        {t.qrCardId || 'غير مربوط'}
                      </strong>
                    </span>
                    <div className="flex items-center gap-1 shrink-0">
                      {confirmedStatus === 'active' && (
                        <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-bold">
                          active
                        </span>
                      )}
                      {isArchived && (
                        <span className="px-1.5 py-0.5 rounded bg-red-500/20 text-red-300">
                          مؤرشفة
                        </span>
                      )}
                    </div>
                  </div>
                )}

                <div className="text-[11px] text-neutral-300 space-y-1 border-t border-white/5 pt-2">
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

                <div className="flex gap-2 flex-wrap">
                  {openOrder && onOpenOrdersTab && (
                    <button
                      type="button"
                      onClick={onOpenOrdersTab}
                      className="px-3 py-2 rounded-xl bg-charcoal border border-gold/30 text-neutral-200 text-[11px] font-bold hover:border-gold/60"
                    >
                      عرض الفاتورة
                    </button>
                  )}
                  {canManageCatalog && onSaveTable && (
                    <button
                      type="button"
                      onClick={() => openEditModal(t)}
                      className="px-2.5 py-2 rounded-xl bg-charcoal border border-gold/30 text-gold-light text-[11px] font-bold hover:border-gold/60"
                      title="تعديل بيانات الطاولة"
                    >
                      <i className="fa-solid fa-pen" />
                    </button>
                  )}
                  {canManageCatalog && onToggleArchiveTable && (
                    <button
                      type="button"
                      onClick={() => onToggleArchiveTable(t.id, !isArchived)}
                      className={`px-2.5 py-2 rounded-xl text-[11px] font-bold ${
                        isArchived
                          ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/35'
                          : 'bg-red-500/15 text-red-300 border border-red-500/35'
                      }`}
                      title={isArchived ? 'إعادة تفعيل' : 'أرشفة'}
                    >
                      <i className={`fa-solid ${isArchived ? 'fa-rotate-left' : 'fa-box-archive'}`} />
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
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleSubmit}
            className="w-full max-w-md bg-slatePanel border border-gold/40 rounded-3xl p-5 shadow-2xl space-y-3 my-6"
          >
            <h3 className="text-base font-bold text-gold-light">
              {editingTable ? 'تعديل بيانات الطاولة' : 'إضافة طاولة جديدة'}
            </h3>

            {formError && (
              <div
                role="alert"
                className="p-2.5 rounded-xl bg-red-500/10 border border-red-500/40 text-[11px] text-red-200 space-y-1"
              >
                <div>{formError}</div>
                {canSafeRetry && (
                  <div className="text-[10px] text-amber-200">
                    تم الاحتفاظ بنفس مفتاح منع التكرار (idempotency_key) — أعد المحاولة بالزر أدناه دون تغيير البيانات.
                  </div>
                )}
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-neutral-300">
                  رقم الطاولة (table_number) *
                </label>
                <input
                  type="text"
                  required
                  disabled={isBindingToExistingTable}
                  value={tableNumber}
                  onChange={(e) => setTableNumber(e.target.value)}
                  className={inputClass}
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-neutral-300">عدد المقاعد</label>
                <input
                  type="number"
                  min={1}
                  disabled={isBindingToExistingTable}
                  value={seats}
                  onChange={(e) => setSeats(Number(e.target.value))}
                  className={inputClass}
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-bold text-neutral-300">
                اسم الطاولة (table_name)
              </label>
              <input
                type="text"
                placeholder="مثال: طاولة 5 (التراس)"
                disabled={isBindingToExistingTable}
                value={tableName}
                onChange={(e) => setTableName(e.target.value)}
                className={inputClass}
              />
            </div>

            {/* عرض البطاقة المرتبطة حاليًا (للقراءة فقط — لا فك ارتباط أو استبدال) */}
            {editingTable && currentLinkedCardId && (
              <div className="p-3 rounded-2xl bg-charcoal/80 border border-gold/25 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-[11px] font-bold text-neutral-300">
                    البطاقة المرتبطة حاليًا (qr_card_id)
                  </div>
                  {confirmedCardStatuses[currentLinkedCardId.toLowerCase()] === 'active' && (
                    <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[10px] font-bold">
                      active
                    </span>
                  )}
                </div>
                <div
                  dir="ltr"
                  className="text-[11px] font-mono break-all text-left text-gold-light"
                >
                  {currentLinkedCardId}
                </div>
                <p className="text-[10px] text-amber-200">
                  هذه الطاولة مرتبطة مسبقًا ببطاقة QR. لا يمكن استبدال البطاقة أو فصلها من هذه الشاشة؛ يُحفظ فقط تعديل بيانات الطاولة.
                </p>
              </div>
            )}

            {/* مسح بطاقة QR بالكاميرا (لإضافة طاولة جديدة أو ربط بطاقة بطاولة موجودة فارغة) */}
            {(!editingTable || isEditingExistingUnlinked) && (
              <div className="space-y-2 pt-1">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-[11px] font-bold text-neutral-300">
                    {editingTable
                      ? 'ربط بطاقة QR بالطاولة (اختياري)'
                      : 'بطاقة QR المسبق الإصدار *'}
                  </label>
                  <span className="text-[10px] text-gold-light">مسح بالكاميرا فقط</span>
                </div>

                {qrScanError && (
                  <div
                    role="alert"
                    className="p-3 rounded-2xl bg-red-500/10 border border-red-500/40 text-[11px] text-red-200 space-y-2"
                  >
                    <div className="flex items-start gap-2">
                      <i className="fa-solid fa-circle-xmark mt-0.5 shrink-0" />
                      <span>{qrScanError}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setQrScanError(null);
                        setScannerOpen(true);
                      }}
                      className="px-3 py-1.5 rounded-xl bg-charcoal border border-gold/35 text-gold-light text-[11px] font-bold"
                    >
                      <i className="fa-solid fa-camera ml-1" />
                      إعادة المسح بالكاميرا
                    </button>
                  </div>
                )}

                {scannedQr ? (
                  <div className="p-3 rounded-2xl bg-emerald-500/10 border border-emerald-500/35 space-y-2">
                    <div className="flex items-center gap-2 text-xs text-emerald-200 font-bold">
                      <i className="fa-solid fa-qrcode" />
                      <span>تم التقاط بطاقة QR بنجاح</span>
                    </div>
                    <div
                      dir="ltr"
                      className="px-2.5 py-1.5 rounded-lg bg-obsidian/80 border border-emerald-500/25 text-[11px] text-gold-light font-mono break-all text-left select-all"
                    >
                      {scannedQr.rawPayload}
                    </div>
                    <p className="text-[10px] text-neutral-300">
                      {isBindingToExistingTable
                        ? 'عند الحفظ سيتم التحقق والربط وتفعيل البطاقة (active) دون تعديل رقم الطاولة أو اسمها أو إعداداتها.'
                        : 'عند الحفظ سيتم التحقق وإنشاء الطاولة وربط البطاقة وتفعيلها (active) عبر معاملة خادم ذرية واحدة.'}
                    </p>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => {
                          resetQrFlow();
                          setFormError(null);
                          setScannerOpen(true);
                        }}
                        className="flex-1 py-1.5 rounded-xl bg-charcoal border border-gold/35 text-gold-light text-[11px] font-bold hover:border-gold disabled:opacity-50"
                      >
                        <i className="fa-solid fa-camera ml-1" />
                        إعادة المسح بالكاميرا
                      </button>
                      {editingTable && (
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => {
                            resetQrFlow();
                            setFormError(null);
                          }}
                          className="px-3 py-1.5 rounded-xl bg-charcoal border border-neutral-500/40 text-neutral-300 text-[11px] font-bold disabled:opacity-50"
                        >
                          إلغاء المسح
                        </button>
                      )}
                    </div>
                  </div>
                ) : (
                  !scannerOpen &&
                  !qrScanError && (
                    <button
                      type="button"
                      onClick={() => {
                        setFormError(null);
                        setQrScanError(null);
                        setScannerOpen(true);
                      }}
                      className="w-full py-3 rounded-2xl bg-gold/15 border border-dashed border-gold/50 text-gold-light text-xs font-bold hover:bg-gold/25 transition-colors flex items-center justify-center gap-2"
                    >
                      <i className="fa-solid fa-qrcode text-base" />
                      <span>مسح بطاقة QR بالكاميرا</span>
                    </button>
                  )
                )}

                {scannerOpen && (
                  <QrCameraScanner
                    onScan={handleQrScanned}
                    onCancel={() => setScannerOpen(false)}
                  />
                )}
              </div>
            )}

            <div className="grid grid-cols-2 gap-3 items-center">
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-neutral-300">الترتيب</label>
                <input
                  type="number"
                  disabled={isBindingToExistingTable}
                  value={sortOrder}
                  onChange={(e) => setSortOrder(Number(e.target.value))}
                  className={inputClass}
                />
              </div>
              <label className="flex items-center gap-2 text-xs text-neutral-200 mt-4">
                <input
                  type="checkbox"
                  disabled={isBindingToExistingTable}
                  checked={isActive}
                  onChange={(e) => setIsActive(e.target.checked)}
                  className="accent-amber-400"
                />
                طاولة نشطة
              </label>
            </div>

            <div className="flex gap-2 pt-2">
              <button
                type="submit"
                disabled={saving}
                className="flex-1 py-2 rounded-xl bg-gold text-obsidian text-xs font-bold disabled:opacity-50"
              >
                {saving
                  ? 'جاري التنفيذ...'
                  : canSafeRetry
                    ? 'إعادة المحاولة (نفس الطلب)'
                    : editingTable && !scannedQr
                      ? 'حفظ تعديل البيانات'
                      : 'ربط وتفعيل الطاولة'}
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={closeModal}
                className="px-4 py-2 rounded-xl bg-charcoal border border-gold/30 text-neutral-300 text-xs font-bold disabled:opacity-50"
              >
                إلغاء
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
