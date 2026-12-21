interface TestingTabProps {
  onSimCreateOrder: (tableId: string) => void;
  onSimWaiterCall: () => void;
  onNotifyCustomerLinkUnavailable: (tableNumber: string) => void;
  onResetAllDemoData: () => void;
}

export function TestingTab({
  onSimCreateOrder,
  onSimWaiterCall,
  onNotifyCustomerLinkUnavailable,
  onResetAllDemoData,
}: TestingTabProps) {
  return (
    <div className="max-w-2xl space-y-4">
      <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/40 text-xs text-amber-200">
        <strong>وضع الاختبار والمحاكاة:</strong> استخدم الأزرار التالية لإنشاء طلبات
        واستدعاءات تجريبية أو إعادة ضبط النموذج بالكامل إلى البيانات الافتراضية.
      </div>
      <div className="grid sm:grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => onSimCreateOrder('t_1')}
          className="p-3.5 rounded-2xl bg-charcoal border border-gold/35 text-gold-light text-xs font-bold hover:bg-gold/15"
        >
          <i className="fa-solid fa-plus ml-1" />
          محاكاة طلب جديد على طاولة 1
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
          onClick={() => onNotifyCustomerLinkUnavailable('7')}
          className="p-3.5 rounded-2xl bg-charcoal border border-gold/35 text-gold-light text-xs font-bold hover:bg-gold/15"
        >
          <i className="fa-solid fa-users ml-1" />
          فتح جلسة عميل ثانية لطاولة 7
        </button>
        <button
          type="button"
          onClick={onResetAllDemoData}
          className="p-3.5 rounded-2xl bg-red-600/20 border border-red-500/50 text-red-300 text-xs font-bold hover:bg-red-600/35"
        >
          <i className="fa-solid fa-rotate-left ml-1" />
          إعادة ضبط جميع البيانات التجريبية
        </button>
      </div>
    </div>
  );
}
