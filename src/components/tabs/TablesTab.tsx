import { useState } from 'react';
import type { FormEvent } from 'react';
import {
  calculateTotals,
  flattenOrderItems,
  getActiveInvoiceForTable,
  getUnprocessedBatches,
} from '../../utils/invoiceEngine';
import type { AppState, TableInfo, TableStatus } from '../../types/admin';
import type { TableFormInput } from '../../services/tablesService';
import type { DbSyncStatus } from './MenuTab';

interface TablesTabProps {
  state: AppState;
  dbSyncStatus?: DbSyncStatus;
  dbError?: string | null;
  onAddTable: () => void;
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
  const [qrCardId, setQrCardId] = useState('');
  const [sortOrder, setSortOrder] = useState(0);
  const [isActive, setIsActive] = useState(true);
  const [saving, setSaving] = useState(false);

  const openNewModal = () => {
    if (!onSaveTable) {
      onAddTable();
      return;
    }
    setEditingTable(null);
    setTableNumber('');
    setTableName('');
    setSeats(4);
    setQrCardId('');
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
    setQrCardId(t.qrCardId || '');
    setSortOrder(t.sortOrder ?? 0);
    setIsActive(t.isActive ?? true);
    setModalOpen(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!onSaveTable || !tableNumber.trim() || saving) return;
    setSaving(true);
    try {
      const ok = await onSaveTable(
        {
          tableNumber: tableNumber.trim(),
          tableName: tableName.trim() || `طاولة ${tableNumber.trim()}`,
          seats: Math.max(1, Number(seats) || 4),
          qrCardId: qrCardId.trim() || null,
          sortOrder: Number(sortOrder) || 0,
          isActive,
        },
        editingTable?.id,
      );
      if (ok) setModalOpen(false);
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
            إدارة الطاولات ومحاكاة QR ({state.tables.length})
          </h3>
          <p className="text-[11px] text-neutral-400">
            تعريف الطاولات وربط كروت QR منفصل عن بيانات الفواتير والدفعات التشغيلية المحلية.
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
              {/* قسم تعريف الطاولة وربط QR (من Supabase عند التفعيل) */}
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

              {/* القسم التشغيلي المحلي (محفوظ دون أي تغيير) */}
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
                    title="تعديل التعريف / ربط QR"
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

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleSubmit}
            className="w-full max-w-md bg-slatePanel border border-gold/40 rounded-3xl p-5 shadow-2xl space-y-3"
          >
            <h3 className="text-base font-bold text-gold-light">
              {editingTable ? 'تعديل تعريف الطاولة وربط QR' : 'إضافة طاولة جديدة'}
            </h3>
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
            <div className="space-y-1">
              <label className="text-[11px] font-bold text-neutral-300">
                معرّف كارت QR المسبق الإصدار (qr_card_id)
              </label>
              <input
                type="text"
                dir="ltr"
                placeholder="UUID لكارت QR خاص بخدمة restaurant"
                value={qrCardId}
                onChange={(e) => setQrCardId(e.target.value)}
                className={inputClass}
              />
              <p className="text-[10px] text-neutral-400">
                يتحقق خادم قاعدة البيانات تلقائيًا من صلاحية الكارت وتبعيته لخدمة restaurant.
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
                onClick={() => setModalOpen(false)}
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
