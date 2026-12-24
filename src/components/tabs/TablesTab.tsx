import { useState } from 'react';
import type { FormEvent } from 'react';
import {
  calculateTotals,
  flattenOrderItems,
  getActiveInvoiceForTable,
  getUnprocessedBatches,
} from '../../utils/invoiceEngine';
import { QrCameraScanner } from '../QrCameraScanner';
import type { AppState, TableInfo, TableStatus } from '../../types/admin';
import type { TableFormInput } from '../../services/tablesService';
import type { DbSyncStatus } from './MenuTab';

interface TablesTabProps {
  state: AppState;
  dbSyncStatus?: DbSyncStatus;
  dbError?: string | null;
  onAddTable?: () => void;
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

export function TablesTab({
  state,
  dbSyncStatus = 'unconfigured',
  dbError = null,
  onAddTable,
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
  const [qrCardId, setQrCardId] = useState<string | null>(null);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [sortOrder, setSortOrder] = useState(0);
  const [isActive, setIsActive] = useState(true);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const openNewModal = () => {
    if (!onSaveTable) {
      if (onAddTable) onAddTable();
      return;
    }
    setEditingTable(null);
    setTableNumber('');
    setTableName('');
    setSeats(4);
    setQrCardId(null);
    setScannerOpen(false);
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
    setQrCardId(t.qrCardId || null);
    setScannerOpen(false);
    setFormError(null);
    setSortOrder(t.sortOrder ?? 0);
    setIsActive(t.isActive ?? true);
    setModalOpen(true);
  };

  const closeModal = () => {
    setScannerOpen(false);
    setModalOpen(false);
    setFormError(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!onSaveTable || saving) return;

    if (!tableNumber.trim()) {
      setFormError('يرجى إدخال رقم الطاولة.');
      return;
    }

    if (!editingTable && !qrCardId) {
      setFormError('يرجى مسح كارت QR بالكاميرا للتعرف على معرّف الكارت (qr_card_id) قبل حفظ الطاولة.');
      return;
    }

    setSaving(true);
    try {
      const ok = await onSaveTable(
        {
          tableNumber: tableNumber.trim(),
          tableName: tableName.trim() || `طاولة ${tableNumber.trim()}`,
          seats: Math.max(1, Number(seats) || 4),
          qrCardId: qrCardId || null,
          sortOrder: Number(sortOrder) || 0,
          isActive,
        },
        editingTable?.id,
      );
      if (ok) closeModal();
    } finally {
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

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-gold-light">
            إدارة الطاولات وربط كروت QR ({state.tables.length})
          </h3>
          <p className="text-[11px] text-neutral-400">
            يتم التعرف على معرّف كارت QR المسبق الإصدار عبر مسح الكاميرا فقط وحفظه في قاعدة البيانات.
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
                      title="تعديل التعريف / إعادة مسح كارت QR"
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
              {editingTable ? 'تعديل تعريف الطاولة وربط QR' : 'إضافة طاولة جديدة'}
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

            {/* التعرف على كارت QR المسبق الإصدار عبر الكاميرا فقط (بدون إدخال يدوي) */}
            <div className="space-y-2 pt-1">
              <div className="flex items-center justify-between gap-2">
                <label className="text-[11px] font-bold text-neutral-300">
                  كارت QR المسبق الإصدار (qr_card_id) {!editingTable && '*'}
                </label>
                <span className="text-[10px] text-gold-light">مسح بالكاميرا فقط</span>
              </div>

              {qrCardId ? (
                <div className="p-3 rounded-2xl bg-emerald-500/10 border border-emerald-500/35 space-y-2">
                  <div className="flex items-center gap-2 text-xs text-emerald-200 font-bold">
                    <i className="fa-solid fa-circle-check" />
                    <span>تم التعرف على كارت QR بنجاح</span>
                  </div>
                  <div
                    dir="ltr"
                    className="px-2.5 py-1.5 rounded-lg bg-obsidian/80 border border-emerald-500/25 text-[11px] text-gold-light font-mono break-all text-left select-all"
                  >
                    {qrCardId}
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setFormError(null);
                        setScannerOpen(true);
                      }}
                      className="flex-1 py-1.5 rounded-xl bg-charcoal border border-gold/35 text-gold-light text-[11px] font-bold hover:border-gold"
                    >
                      <i className="fa-solid fa-camera ml-1" />
                      إعادة المسح بالكاميرا
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setQrCardId(null);
                        setScannerOpen(false);
                      }}
                      className="px-3 py-1.5 rounded-xl bg-red-500/15 border border-red-500/35 text-red-300 text-[11px] font-bold"
                    >
                      إزالة الربط
                    </button>
                  </div>
                </div>
              ) : (
                !scannerOpen && (
                  <button
                    type="button"
                    onClick={() => {
                      setFormError(null);
                      setScannerOpen(true);
                    }}
                    className="w-full py-3 rounded-2xl bg-gold/15 border border-dashed border-gold/50 text-gold-light text-xs font-bold hover:bg-gold/25 transition-colors flex items-center justify-center gap-2"
                  >
                    <i className="fa-solid fa-qrcode text-base" />
                    <span>مسح كارت QR بالكاميرا</span>
                  </button>
                )
              )}

              {scannerOpen && (
                <QrCameraScanner
                  onScan={(scannedId) => {
                    setQrCardId(scannedId);
                    setScannerOpen(false);
                    setFormError(null);
                  }}
                  onCancel={() => setScannerOpen(false)}
                />
              )}

              <p className="text-[10px] text-neutral-400">
                يُحفظ معرّف الكارت كما تم مسحه من الكاميرا، ويتحقق خادم قاعدة البيانات تلقائيًا من صلاحيته وتبعيته لخدمة restaurant.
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
                disabled={saving}
                className="flex-1 py-2 rounded-xl bg-gold text-obsidian text-xs font-bold disabled:opacity-50"
              >
                {saving ? 'جاري الحفظ...' : 'حفظ الطاولة'}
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
