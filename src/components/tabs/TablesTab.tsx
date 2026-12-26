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
import type { QrScanValidationResult, TableFormInput } from '../../services/tablesService';
import type { DbServiceResult } from '../../services/supabaseErrors';
import type { DbSyncStatus } from './MenuTab';

interface TablesTabProps {
  state: AppState;
  dbSyncStatus?: DbSyncStatus;
  dbError?: string | null;
  isAtomicBindAvailable?: boolean;
  onAddTable?: () => void;
  onValidateQrScan?: (rawQrPayload: string) => Promise<DbServiceResult<QrScanValidationResult>>;
  onSaveTable?: (input: TableFormInput, editingId?: string) => Promise<boolean>;
  onToggleArchiveTable?: (tableId: string, archived: boolean) => Promise<boolean>;
  onNotifyCustomerLinkUnavailable: (tableNumber: string) => void;
  onOpenOrdersTab?: () => void;
}

const STATUS_MAP: Record<TableStatus, [string, string]> = {
  available: ['متاحة', 'text-emerald-300 bg-emerald-500/15'],
  occupied: ['مشغولة', 'text-amber-300 bg-amber-500/15'],
  reserved: ['محجوزة', 'text-blue-300 bg-blue-500/15'],
};

function generateSubmitIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `tbl_bind_${crypto.randomUUID()}`;
  }
  return `tbl_bind_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

interface VerifiedQrState {
  cardId: string;
  serviceCode: 'restaurant';
  status: string;
  rawPayload: string;
}

export function TablesTab({
  state,
  dbSyncStatus = 'unconfigured',
  dbError = null,
  isAtomicBindAvailable = false,
  onAddTable,
  onValidateQrScan,
  onSaveTable,
  onToggleArchiveTable,
  onNotifyCustomerLinkUnavailable,
  onOpenOrdersTab,
}: TablesTabProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [editingTable, setEditingTable] = useState<TableInfo | null>(null);
  const [tableNumber, setTableNumber] = useState('');
  const [tableName, setTableName] = useState('');
  const [seats, setSeats] = useState(4);
  const [currentLinkedCardId, setCurrentLinkedCardId] = useState<string | null>(null);
  const [verifiedCard, setVerifiedCard] = useState<VerifiedQrState | null>(null);
  const [validatingQr, setValidatingQr] = useState(false);
  const [qrValidationError, setQrValidationError] = useState<string | null>(null);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [sortOrder, setSortOrder] = useState(0);
  const [isActive, setIsActive] = useState(true);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const submittingRef = useRef(false);
  const submitKeyRef = useRef<string>(generateSubmitIdempotencyKey());

  const resetQrFlow = () => {
    setVerifiedCard(null);
    setValidatingQr(false);
    setQrValidationError(null);
    setScannerOpen(false);
    submitKeyRef.current = generateSubmitIdempotencyKey();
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

  const handleQrScanned = async (parsed: ParsedQrCard) => {
    setScannerOpen(false);
    setFormError(null);
    setQrValidationError(null);
    setVerifiedCard(null);

    if (!parsed.ok || !parsed.rawPayload) {
      setQrValidationError(parsed.error || 'محتوى كود QR غير صالح.');
      return;
    }

    if (!onValidateQrScan) {
      setQrValidationError(
        'خدمة التحقق المركزي من بطاقات QR غير متاحة حاليًا. لا يمكن اعتماد البطاقة دون تحقق الخادم.',
      );
      return;
    }

    setValidatingQr(true);
    try {
      const res = await onValidateQrScan(parsed.rawPayload);
      if (!res.ok || !res.data) {
        setQrValidationError(
          res.message || 'تعذر التحقق المركزي من بطاقة QR.',
        );
        return;
      }

      // فحص إضافي في الواجهة لمنع تكرار ربط نفس البطاقة بطاولتين ضمن المطعم
      const duplicateTable = state.tables.find(
        (t) =>
          t.id !== editingTable?.id &&
          typeof t.qrCardId === 'string' &&
          t.qrCardId.trim().toLowerCase() === res.data!.cardId.toLowerCase(),
      );
      if (duplicateTable) {
        setQrValidationError(
          `هذه البطاقة مرتبطة بالفعل بالطاولة رقم ${duplicateTable.number} ولا يمكن ربطها بطاولتين.`,
        );
        return;
      }

      setVerifiedCard({
        cardId: res.data.cardId,
        serviceCode: res.data.serviceCode,
        status: res.data.status,
        rawPayload: parsed.rawPayload,
      });
      submitKeyRef.current = generateSubmitIdempotencyKey();
    } finally {
      setValidatingQr(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    // منع النقر المزدوج المتزامن قبل إعادة التصيير
    if (!onSaveTable || saving || validatingQr || submittingRef.current) return;

    if (!tableNumber.trim()) {
      setFormError('يرجى إدخال رقم الطاولة.');
      return;
    }

    const wantsQrBind = !editingTable || Boolean(verifiedCard);

    if (!editingTable && !verifiedCard) {
      setFormError(
        'يرجى مسح بطاقة QR بالكاميرا وإتمام التحقق المركزي قبل حفظ الطاولة.',
      );
      return;
    }

    if (wantsQrBind && !isAtomicBindAvailable) {
      setFormError(
        'عملية الربط والتفعيل الذرية غير متاحة حاليًا من جهة الخادم. تم إيقاف الحفظ لمنع ربط غير آمن أو تفعيل غير مكتمل للبطاقة.',
      );
      return;
    }

    submittingRef.current = true;
    setSaving(true);
    try {
      const ok = await onSaveTable(
        {
          tableNumber: tableNumber.trim(),
          tableName: tableName.trim() || `طاولة ${tableNumber.trim()}`,
          seats: Math.max(1, Number(seats) || 4),
          sortOrder: Number(sortOrder) || 0,
          isActive,
          qrPayload: verifiedCard ? verifiedCard.rawPayload : null,
          validatedCardId: verifiedCard ? verifiedCard.cardId : null,
          idempotencyKey: wantsQrBind ? submitKeyRef.current : null,
        },
        editingTable?.id,
      );
      if (ok) closeModal();
    } finally {
      submittingRef.current = false;
      setSaving(false);
    }
  };

  const inputClass =
    'w-full bg-charcoal border border-gold/30 focus:border-gold rounded-xl px-3 py-2 text-xs text-white outline-none';

  return (
    <div className="space-y-4">
      {dbSyncStatus === 'error' && dbError && (
        <div className="p-3 rounded-2xl bg-red-500/10 border border-red-500/40 text-[11px] text-red-200">
          <i className="fa-solid fa-triangle-exclamation ml-1.5" />
          {dbError}
        </div>
      )}

      {!isAtomicBindAvailable && onSaveTable && (
        <div className="p-3 rounded-2xl bg-amber-500/10 border border-amber-500/40 text-[11px] text-amber-200">
          <i className="fa-solid fa-shield-halved ml-1.5" />
          عملية الربط والتفعيل الذرية للبطاقات غير متاحة حاليًا من جهة الخادم؛ يمكنك التحقق من البطاقات وتعديل بيانات الطاولات الحالية فقط دون تنفيذ ربط غير آمن.
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-gold-light">
            إدارة الطاولات وربط كروت QR ({state.tables.length})
          </h3>
          <p className="text-[11px] text-neutral-400">
            يتم التعرف على معرّف البطاقة عبر مسح الكاميرا والتحقق المركزي من الخادم فقط، مع منع الربط المكرر أو التفعيل غير الذري.
          </p>
        </div>
        <button
          type="button"
          onClick={openNewModal}
          className="px-3 py-1.5 rounded-xl bg-gold text-obsidian text-xs font-bold"
        >
          + إضافة طاولة
        </button>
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
            const newCount = openOrder ? getUnprocessedBatches(openOrder).length : 0;
            const total = openOrder
              ? calculateTotals(state, flattenOrderItems(openOrder), openOrder.couponCode)
                  .grandTotal
              : 0;
            const archivedCount = state.closedInvoices.filter((c) => c.tableId === t.id).length;
            const isArchived = Boolean(t.archivedAt);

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
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${st[1]}`}>
                    {st[0]}
                  </span>
                </div>

                {(t.qrCardId || onSaveTable) && (
                  <div className="p-2 rounded-xl bg-charcoal/70 border border-gold/15 text-[10px] flex items-center justify-between gap-2">
                    <span className="text-neutral-400 truncate">
                      كارت QR:{' '}
                      <strong className={t.qrCardId ? 'text-gold-light' : 'text-neutral-500'}>
                        {t.qrCardId || 'غير مربوط'}
                      </strong>
                    </span>
                    {isArchived && (
                      <span className="px-1.5 py-0.5 rounded bg-red-500/20 text-red-300 shrink-0">
                        مؤرشفة
                      </span>
                    )}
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
                  {onSaveTable && (
                    <button
                      type="button"
                      onClick={() => openEditModal(t)}
                      className="px-2.5 py-2 rounded-xl bg-charcoal border border-gold/30 text-gold-light text-[11px] font-bold hover:border-gold/60"
                      title="تعديل بيانات الطاولة"
                    >
                      <i className="fa-solid fa-pen" />
                    </button>
                  )}
                  {onToggleArchiveTable && (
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
                className="p-2.5 rounded-xl bg-red-500/10 border border-red-500/40 text-[11px] text-red-200"
              >
                {formError}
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
                value={tableName}
                onChange={(e) => setTableName(e.target.value)}
                className={inputClass}
              />
            </div>

            {/* عرض البطاقة المرتبطة حاليًا (للقراءة فقط — لا فك ارتباط غير مصرح به) */}
            {editingTable && (
              <div className="p-3 rounded-2xl bg-charcoal/80 border border-gold/25 space-y-1">
                <div className="text-[11px] font-bold text-neutral-300">
                  البطاقة المرتبطة حاليًا (qr_card_id)
                </div>
                <div
                  dir="ltr"
                  className="text-[11px] font-mono break-all text-left text-gold-light"
                >
                  {currentLinkedCardId || 'غير مربوطة ببطاقة QR'}
                </div>
                <p className="text-[10px] text-neutral-400">
                  تُحفظ بيانات الطاولة دون المساس بالبطاقة المرتبطة. فك الارتباط أو الاستبدال يتطلب مسارًا ذريًا مصرحًا به.
                </p>
              </div>
            )}

            {/* مسح والتحقق المركزي من بطاقة QR عبر الكاميرا فقط */}
            <div className="space-y-2 pt-1">
              <div className="flex items-center justify-between gap-2">
                <label className="text-[11px] font-bold text-neutral-300">
                  {editingTable
                    ? 'مسح بطاقة بديلة (يتطلب مسارًا ذريًا)'
                    : 'بطاقة QR المسبق الإصدار *'}
                </label>
                <span className="text-[10px] text-gold-light">مسح بالكاميرا فقط</span>
              </div>

              {validatingQr && (
                <div className="p-3 rounded-2xl bg-blue-500/10 border border-blue-500/35 text-xs text-blue-200 flex items-center gap-2">
                  <i className="fa-solid fa-spinner fa-spin" />
                  <span>جاري التحقق المركزي من البطاقة في قاعدة البيانات...</span>
                </div>
              )}

              {qrValidationError && !validatingQr && (
                <div
                  role="alert"
                  className="p-3 rounded-2xl bg-red-500/10 border border-red-500/40 text-[11px] text-red-200 space-y-2"
                >
                  <div className="flex items-start gap-2">
                    <i className="fa-solid fa-circle-xmark mt-0.5 shrink-0" />
                    <span>{qrValidationError}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setQrValidationError(null);
                      setScannerOpen(true);
                    }}
                    className="px-3 py-1.5 rounded-xl bg-charcoal border border-gold/35 text-gold-light text-[11px] font-bold"
                  >
                    <i className="fa-solid fa-camera ml-1" />
                    إعادة المسح بالكاميرا
                  </button>
                </div>
              )}

              {verifiedCard && !validatingQr ? (
                <div className="p-3 rounded-2xl bg-emerald-500/10 border border-emerald-500/35 space-y-2">
                  <div className="flex items-center gap-2 text-xs text-emerald-200 font-bold">
                    <i className="fa-solid fa-circle-check" />
                    <span>تم التحقق المركزي من البطاقة (لم تُفعّل بعد)</span>
                  </div>
                  <div
                    dir="ltr"
                    className="px-2.5 py-1.5 rounded-lg bg-obsidian/80 border border-emerald-500/25 text-[11px] text-gold-light font-mono break-all text-left select-all"
                  >
                    {verifiedCard.cardId}
                  </div>
                  <div className="text-[10px] text-neutral-300">
                    الخدمة: <strong className="text-gold-light">{verifiedCard.serviceCode}</strong> • الحالة الحالية: <strong>{verifiedCard.status}</strong>
                  </div>
                  {!isAtomicBindAvailable && (
                    <div className="p-2 rounded-xl bg-amber-500/10 border border-amber-500/35 text-[10px] text-amber-200">
                      لا يمكن تنفيذ الحفظ النهائي الآن لأن عملية الربط والتفعيل الذرية غير متاحة من الخادم.
                    </div>
                  )}
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setVerifiedCard(null);
                        setQrValidationError(null);
                        setScannerOpen(true);
                      }}
                      className="flex-1 py-1.5 rounded-xl bg-charcoal border border-gold/35 text-gold-light text-[11px] font-bold hover:border-gold"
                    >
                      <i className="fa-solid fa-camera ml-1" />
                      إعادة المسح بالكاميرا
                    </button>
                    {editingTable && (
                      <button
                        type="button"
                        onClick={() => setVerifiedCard(null)}
                        className="px-3 py-1.5 rounded-xl bg-charcoal border border-neutral-500/40 text-neutral-300 text-[11px] font-bold"
                      >
                        تجاهل المسح
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                !scannerOpen &&
                !validatingQr &&
                !qrValidationError && (
                  <button
                    type="button"
                    onClick={() => {
                      setFormError(null);
                      setQrValidationError(null);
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
                  onScan={(parsed) => void handleQrScanned(parsed)}
                  onCancel={() => setScannerOpen(false)}
                />
              )}

              <p className="text-[10px] text-neutral-400">
                لا يُمرَّر الرمز الخام إلى حقل UUID أبدًا؛ يُستخرج المعرّف الحقيقي فقط من نتيجة التحقق المركزي، ويُفعّل كـ active مع تسجيل activated_at داخل معاملة خادم ذرية واحدة.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3 items-center">
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-neutral-300">الترتيب</label>
                <input
                  type="number"
                  value={sortOrder}
                  onChange={(e) => setSortOrder(Number(e.target.value))}
                  className={inputClass}
                />
              </div>
              <label className="flex items-center gap-2 text-xs text-neutral-200 mt-4">
                <input
                  type="checkbox"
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
                disabled={
                  saving ||
                  validatingQr ||
                  ((!editingTable || Boolean(verifiedCard)) && !isAtomicBindAvailable)
                }
                className="flex-1 py-2 rounded-xl bg-gold text-obsidian text-xs font-bold disabled:opacity-50"
              >
                {saving
                  ? 'جاري التنفيذ...'
                  : editingTable && !verifiedCard
                    ? 'حفظ تعديل البيانات'
                    : 'ربط وتفعيل الطاولة'}
              </button>
              <button
                type="button"
                onClick={closeModal}
                className="px-4 py-2 rounded-xl bg-charcoal border border-gold/30 text-neutral-300 text-xs font-bold"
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
