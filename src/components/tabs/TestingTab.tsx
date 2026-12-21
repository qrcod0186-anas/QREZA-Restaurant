import { useState } from 'react';
import {
  calculateTotals,
  flattenOrderItems,
  getActiveInvoiceForTable,
  getUnprocessedBatches,
} from '../../utils/invoiceEngine';
import type { AppState } from '../../types/admin';

interface TestingTabProps {
  state: AppState;
  lastIdempotencyKey: string | null;
  onSimSendBatch: (tableId: string, visitorLabel: string, preset: 'first' | 'second') => void;
  onSimDuplicateLastBatch: () => void;
  onSimReplacementBatch: (tableId: string) => void;
  onSimWaiterCall: () => void;
  onNotifyCustomerLinkUnavailable: (tableNumber: string) => void;
  onResetAllDemoData: () => void;
}

export function TestingTab({
  state,
  lastIdempotencyKey,
  onSimSendBatch,
  onSimDuplicateLastBatch,
  onSimReplacementBatch,
  onSimWaiterCall,
  onNotifyCustomerLinkUnavailable,
  onResetAllDemoData,
}: TestingTabProps) {
  const defaultTableId =
    state.tables.find((t) => t.number === '5')?.id || state.tables[0]?.id || 't_1';

  const [selectedTableId, setSelectedTableId] = useState<string>(defaultTableId);
  const [visitorLabel, setVisitorLabel] = useState<string>('زائر 1');

  const selectedTable = state.tables.find((t) => t.id === selectedTableId);
  const activeInvoice = selectedTable
    ? getActiveInvoiceForTable(state, selectedTable.id)
    : null;
  const pendingNotifications = selectedTable
    ? state.notifications.filter(
        (n) => n.tableId === selectedTable.id && !n.replacementBatchId,
      )
    : [];
  const invoiceTotals = activeInvoice
    ? calculateTotals(state, flattenOrderItems(activeInvoice), activeInvoice.couponCode)
    : null;

  return (
    <div className="max-w-3xl space-y-4">
      <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/40 text-xs text-amber-200 leading-relaxed">
        <strong>وضع الاختبار والمحاكاة:</strong> استخدم الأدوات التالية لاختبار دورة
        الفاتورة الواحدة لكل طاولة والدفعات المتعددة ومنع التكرار والأصناف البديلة وإعادة
        الضبط دون التأثير على أي طاولة أخرى.
      </div>

      {/* اختيار الطاولة والزائر */}
      <div className="p-4 rounded-2xl bg-obsidian/80 border border-gold/25 grid sm:grid-cols-2 gap-3 text-xs">
        <div>
          <label className="text-neutral-400 block mb-1">الطاولة المستهدفة للاختبار</label>
          <select
            value={selectedTableId}
            onChange={(e) => setSelectedTableId(e.target.value)}
            className="w-full bg-charcoal border border-gold/30 rounded-xl p-2 text-white"
          >
            {state.tables.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="text-neutral-400 block mb-1">مصدر الدفعة (محاكاة زائر)</label>
          <select
            value={visitorLabel}
            onChange={(e) => setVisitorLabel(e.target.value)}
            className="w-full bg-charcoal border border-gold/30 rounded-xl p-2 text-white"
          >
            <option value="زائر 1">زائر 1</option>
            <option value="زائر 2">زائر 2</option>
            <option value="زائر 3">زائر 3</option>
            <option value="زائر 4">زائر 4</option>
          </select>
        </div>
      </div>

      {/* أزرار المحاكاة */}
      <div className="grid sm:grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => onSimSendBatch(selectedTableId, visitorLabel, 'first')}
          className="p-3.5 rounded-2xl bg-charcoal border border-gold/35 text-gold-light text-xs font-bold hover:bg-gold/15"
        >
          <i className="fa-solid fa-plus ml-1" />
          إرسال دفعة أولى للطاولة {selectedTable?.number || ''} ({visitorLabel})
        </button>

        <button
          type="button"
          onClick={() => onSimSendBatch(selectedTableId, visitorLabel, 'second')}
          className="p-3.5 rounded-2xl bg-charcoal border border-gold/35 text-gold-light text-xs font-bold hover:bg-gold/15"
        >
          <i className="fa-solid fa-layer-group ml-1" />
          إرسال دفعة ثانية للطاولة {selectedTable?.number || ''} ({visitorLabel})
        </button>

        <button
          type="button"
          disabled={!lastIdempotencyKey}
          onClick={onSimDuplicateLastBatch}
          className="p-3.5 rounded-2xl bg-charcoal border border-blue-500/35 text-blue-300 text-xs font-bold hover:bg-blue-500/15 disabled:opacity-40"
        >
          <i className="fa-solid fa-shield-halved ml-1" />
          اختبار منع تكرار آخر دفعة (Idempotency)
        </button>

        <button
          type="button"
          disabled={pendingNotifications.length === 0}
          onClick={() => onSimReplacementBatch(selectedTableId)}
          className="p-3.5 rounded-2xl bg-charcoal border border-amber-500/40 text-amber-200 text-xs font-bold hover:bg-amber-500/15 disabled:opacity-40"
        >
          <i className="fa-solid fa-arrows-rotate ml-1" />
          محاكاة إرسال طلب بديل لصنف غير متوفر ({pendingNotifications.length})
        </button>

        <button
          type="button"
          onClick={onSimWaiterCall}
          className="p-3.5 rounded-2xl bg-charcoal border border-gold/35 text-gold-light text-xs font-bold hover:bg-gold/15"
        >
          <i className="fa-solid fa-bell-concierge ml-1" />
          محاكاة استدعاء نادل لطاولة 3
        </button>

        <button
          type="button"
          onClick={() => onNotifyCustomerLinkUnavailable(selectedTable?.number || '7')}
          className="p-3.5 rounded-2xl bg-charcoal border border-gold/35 text-gold-light text-xs font-bold hover:bg-gold/15"
        >
          <i className="fa-solid fa-users ml-1" />
          فتح جلسة عميل ثانية لطاولة {selectedTable?.number || '7'}
        </button>

        <button
          type="button"
          onClick={onResetAllDemoData}
          className="sm:col-span-2 p-3.5 rounded-2xl bg-red-600/20 border border-red-500/50 text-red-300 text-xs font-bold hover:bg-red-600/35"
        >
          <i className="fa-solid fa-rotate-left ml-1" />
          إعادة ضبط جميع البيانات التجريبية
        </button>
      </div>

      {/* ملخص حالة الطاولة المختارة والتخزين */}
      <div className="p-4 rounded-2xl bg-obsidian/70 border border-gold/20 text-[11px] space-y-2 text-neutral-300">
        <div className="font-bold text-gold-light">
          حالة الطاولة {selectedTable?.number || ''} الآن
        </div>
        <div className="grid sm:grid-cols-3 gap-2">
          <div>
            الفاتورة النشطة:{' '}
            <strong className="text-white">
              {activeInvoice
                ? `${activeInvoice.id} (دورة #${activeInvoice.cycleNumber})`
                : 'لا توجد'}
            </strong>
          </div>
          <div>
            الدفعات / الجديدة:{' '}
            <strong className="text-white">
              {activeInvoice
                ? `${activeInvoice.batches.length} / ${getUnprocessedBatches(activeInvoice).length}`
                : '0 / 0'}
            </strong>
          </div>
          <div>
            الإجمالي الحالي:{' '}
            <strong className="text-gold-light">
              {invoiceTotals ? `${invoiceTotals.grandTotal} ج.م` : '0 ج.م'}
            </strong>
          </div>
          <div>
            مفاتيح Idempotency:{' '}
            <strong className="text-white">{state.processedIdempotencyKeys.length}</strong>
          </div>
          <div>
            إشعارات النقص:{' '}
            <strong className="text-red-300">{state.notifications.length}</strong>
          </div>
          <div>
            الفواتير المؤرشفة:{' '}
            <strong className="text-emerald-300">{state.closedInvoices.length}</strong>
          </div>
        </div>
        {lastIdempotencyKey && (
          <div className="text-[10px] text-neutral-500 font-mono truncate">
            آخر مفتاح إرسال: {lastIdempotencyKey}
          </div>
        )}
      </div>
    </div>
  );
}
