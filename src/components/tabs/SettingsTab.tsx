import type {
  AfterBillPolicy,
  AppState,
  FeatureFlags,
  PricingSettings,
  PricingValueType,
} from '../../types/admin';

interface SettingsTabProps {
  state: AppState;
  onToggleFeature: (key: keyof FeatureFlags, value: boolean) => void;
  onUpdatePricing: <K extends keyof PricingSettings>(
    key: K,
    value: PricingSettings[K],
  ) => void;
  onToggleIsOpen: (isOpen: boolean) => void;
  onUpdateAfterBillPolicy: (policy: AfterBillPolicy) => void;
}

const FEATURE_LABELS: Array<[keyof FeatureFlags, string]> = [
  ['serviceFeeEnabled', 'رسوم الخدمة'],
  ['taxEnabled', 'ضريبة القيمة المضافة'],
  ['discountEnabled', 'الخصومات المباشرة'],
  ['couponsEnabled', 'كوبونات الخصم'],
  ['addonsEnabled', 'إضافات الأصناف'],
  ['sizesEnabled', 'أحجام الأصناف'],
  ['notesEnabled', 'ملاحظات الأصناف'],
  ['callWaiterEnabled', 'زر استدعاء النادل'],
  ['requestBillEnabled', 'زر طلب الفاتورة'],
  ['showOrderStatusToCustomer', 'إظهار حالة الطلب للعميل'],
  ['showPrepTime', 'إظهار وقت التحضير المتوقع'],
  ['showFeeBreakdownToCustomer', 'إظهار تفاصيل الرسوم للعميل'],
  ['minOrderEnabled', 'تحديد حد أدنى للطلب'],
  ['itemAvailabilityTimeEnabled', 'إظهار أوقات توفر الأصناف'],
];

export function SettingsTab({
  state,
  onToggleFeature,
  onUpdatePricing,
  onToggleIsOpen,
  onUpdateAfterBillPolicy,
}: SettingsTabProps) {
  const s = state.settings;
  const f = s.features;
  const p = s.pricing;

  return (
    <div className="grid lg:grid-cols-2 gap-6">
      <div className="p-4 rounded-2xl bg-obsidian/80 border border-gold/25 space-y-3">
        <h3 className="text-sm font-bold text-gold-light border-b border-gold/15 pb-2">
          الخدمات الاختيارية (تفعيل / تعطيل فوري)
        </h3>
        <div className="grid sm:grid-cols-2 gap-2.5">
          {FEATURE_LABELS.map(([key, label]) => (
            <label
              key={key}
              className="flex items-center justify-between p-2.5 rounded-xl bg-charcoal border border-gold/15 cursor-pointer text-xs"
            >
              <span className="text-neutral-200">{label}</span>
              <input
                type="checkbox"
                checked={f[key]}
                onChange={(e) => onToggleFeature(key, e.target.checked)}
                className="accent-amber-400 w-4 h-4"
              />
            </label>
          ))}
        </div>
      </div>

      <div className="p-4 rounded-2xl bg-obsidian/80 border border-gold/25 space-y-4 text-xs">
        <h3 className="text-sm font-bold text-gold-light border-b border-gold/15 pb-2">
          إعدادات المطعم والأسعار والضرائب
        </h3>

        <label className="flex items-center justify-between p-2.5 rounded-xl bg-charcoal border border-gold/20">
          <span className="font-bold text-white">
            حالة المطعم (مفتوح لاستقبال الطلبات)
          </span>
          <input
            type="checkbox"
            checked={s.isOpen}
            onChange={(e) => onToggleIsOpen(e.target.checked)}
            className="accent-emerald-400 w-4 h-4"
          />
        </label>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="text-neutral-400 block mb-1">نوع رسوم الخدمة</label>
            <select
              value={p.serviceFeeType}
              onChange={(e) =>
                onUpdatePricing('serviceFeeType', e.target.value as PricingValueType)
              }
              className="w-full bg-charcoal border border-gold/30 rounded-xl p-2 text-white"
            >
              <option value="percent">نسبة مئوية (%)</option>
              <option value="fixed">مبلغ ثابت (ج.م)</option>
            </select>
          </div>
          <div>
            <label className="text-neutral-400 block mb-1">قيمة رسوم الخدمة</label>
            <input
              type="number"
              value={p.serviceFeeValue}
              onChange={(e) => onUpdatePricing('serviceFeeValue', Number(e.target.value))}
              className="w-full bg-charcoal border border-gold/30 rounded-xl p-2 text-white"
            />
          </div>
          <div>
            <label className="text-neutral-400 block mb-1">نسبة الضريبة (%)</label>
            <input
              type="number"
              value={p.taxPercent}
              onChange={(e) => onUpdatePricing('taxPercent', Number(e.target.value))}
              className="w-full bg-charcoal border border-gold/30 rounded-xl p-2 text-white"
            />
          </div>
          <div>
            <label className="text-neutral-400 block mb-1">طريقة الضريبة</label>
            <select
              value={String(p.taxInclusive)}
              onChange={(e) => onUpdatePricing('taxInclusive', e.target.value === 'true')}
              className="w-full bg-charcoal border border-gold/30 rounded-xl p-2 text-white"
            >
              <option value="false">مضافة على الحساب</option>
              <option value="true">مضمنة داخل السعر</option>
            </select>
          </div>
          <div>
            <label className="text-neutral-400 block mb-1">خصم مباشر (%)</label>
            <input
              type="number"
              value={p.discountValue}
              onChange={(e) => onUpdatePricing('discountValue', Number(e.target.value))}
              className="w-full bg-charcoal border border-gold/30 rounded-xl p-2 text-white"
            />
          </div>
          <div>
            <label className="text-neutral-400 block mb-1">الحد الأدنى للطلب (ج.م)</label>
            <input
              type="number"
              value={p.minOrderAmount}
              onChange={(e) => onUpdatePricing('minOrderAmount', Number(e.target.value))}
              className="w-full bg-charcoal border border-gold/30 rounded-xl p-2 text-white"
            />
          </div>
        </div>

        <div>
          <label className="text-neutral-400 block mb-1">
            سلوك النظام بعد طلب الفاتورة
          </label>
          <select
            value={s.afterBillPolicy}
            onChange={(e) => onUpdateAfterBillPolicy(e.target.value as AfterBillPolicy)}
            className="w-full bg-charcoal border border-gold/30 rounded-xl p-2 text-white"
          >
            <option value="block">منع إضافة أصناف جديدة (افتراضي)</option>
            <option value="warn_allow">السماح بالإضافة مع تنبيه</option>
            <option value="reopen_required">يتطلب إعادة فتح من المطعم</option>
          </select>
        </div>
      </div>
    </div>
  );
}
