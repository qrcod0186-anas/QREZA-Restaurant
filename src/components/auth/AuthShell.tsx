import type { ReactNode } from 'react';
import type { RestaurantAccountStatus } from '../../types/auth';

interface AuthShellProps {
  title: string;
  subtitle: string;
  icon: string;
  children: ReactNode;
  activePreviewStatus?: RestaurantAccountStatus | null;
  onPreviewStatus: (status: RestaurantAccountStatus) => void;
}

const PREVIEW_BUTTONS: Array<{
  status: RestaurantAccountStatus;
  label: string;
  icon: string;
  activeClass: string;
}> = [
  {
    status: 'pending',
    label: 'قيد المراجعة (Pending)',
    icon: 'fa-hourglass-half',
    activeClass: 'bg-amber-500/20 border-amber-500/50 text-amber-200',
  },
  {
    status: 'approved',
    label: 'معتمد (Approved)',
    icon: 'fa-circle-check',
    activeClass: 'bg-emerald-500/20 border-emerald-500/50 text-emerald-200',
  },
  {
    status: 'rejected',
    label: 'مرفوض (Rejected)',
    icon: 'fa-circle-xmark',
    activeClass: 'bg-red-500/20 border-red-500/50 text-red-200',
  },
  {
    status: 'suspended',
    label: 'معطل (Suspended)',
    icon: 'fa-ban',
    activeClass: 'bg-neutral-500/25 border-neutral-400/50 text-neutral-100',
  },
];

export function AuthShell({
  title,
  subtitle,
  icon,
  children,
  activePreviewStatus,
  onPreviewStatus,
}: AuthShellProps) {
  return (
    <div className="w-full max-w-2xl px-3 sm:px-6 py-8 flex-grow flex flex-col justify-center">
      <div className="bg-slatePanel/95 border border-gold/30 rounded-3xl shadow-2xl overflow-hidden">
        {/* رأس البطاقة بنفس هوية لوحة المطعم */}
        <div className="bg-obsidian/90 border-b border-gold/25 px-5 py-5 text-center space-y-1.5">
          <div className="inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-gold/10 border border-gold/35 text-gold text-xl mb-1">
            <i className={`fa-solid ${icon}`} />
          </div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-gold-gradient">
            QREZA Restaurant
          </h1>
          <h2 className="text-sm font-bold text-white">{title}</h2>
          <p className="text-xs text-neutral-400 leading-relaxed">{subtitle}</p>
        </div>

        {/* محتوى الواجهة */}
        <div className="p-5 sm:p-6">{children}</div>
      </div>

      {/* شريط معاينة حالات الحساب — عرض واجهة فقط وليست مصادقة حقيقية */}
      <div className="mt-4 p-4 rounded-2xl bg-obsidian/80 border border-gold/20 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <span className="font-bold text-gold-light flex items-center gap-1.5">
            <i className="fa-solid fa-eye text-gold" />
            معاينة واجهات حالات الحساب
          </span>
          <span className="text-neutral-400 text-[10px]">
            للاختبار البصري فقط — ليست مصادقة حقيقية ولا تتصل بـ Supabase
          </span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {PREVIEW_BUTTONS.map((btn) => {
            const isAct = activePreviewStatus === btn.status;
            return (
              <button
                key={btn.status}
                type="button"
                onClick={() => onPreviewStatus(btn.status)}
                className={`px-2.5 py-2 rounded-xl border text-[11px] font-bold transition-colors flex items-center justify-center gap-1.5 ${
                  isAct
                    ? btn.activeClass
                    : 'bg-charcoal border-gold/20 text-neutral-300 hover:border-gold/50'
                }`}
              >
                <i className={`fa-solid ${btn.icon} shrink-0`} />
                <span className="truncate">{btn.label}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
