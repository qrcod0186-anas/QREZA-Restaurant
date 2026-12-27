import type { ReactNode } from 'react';
import { APP_LOGO_URL } from '../../utils/sessionBootstrap';
import { PWAInstallButton } from '../PWAInstallButton';

interface AuthShellProps {
  title: string;
  subtitle: string;
  icon: string;
  children: ReactNode;
}

export function AuthShell({ title, subtitle, icon, children }: AuthShellProps) {
  return (
    <div className="w-full max-w-2xl px-3 sm:px-6 py-8 flex-grow flex flex-col justify-center">
      <div className="bg-slatePanel/95 border border-gold/30 rounded-3xl shadow-2xl overflow-hidden">
        {/* رأس البطاقة بالأيقونة الرسمية للتطبيق */}
        <div className="bg-obsidian/90 border-b border-gold/25 px-5 py-5 text-center space-y-2">
          <div className="inline-flex items-center justify-center relative mb-1">
            <img
              src={APP_LOGO_URL}
              alt="QREZA Restaurant"
              className="w-16 h-16 rounded-2xl object-cover border border-gold/40 shadow-lg"
            />
            <span
              className="absolute -bottom-1.5 -left-1.5 w-6 h-6 rounded-lg bg-slatePanel border border-gold/40 text-gold text-[10px] flex items-center justify-center shadow"
              aria-hidden="true"
            >
              <i className={`fa-solid ${icon}`} />
            </span>
          </div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-gold-gradient">
            QREZA Restaurant
          </h1>
          <h2 className="text-sm font-bold text-white">{title}</h2>
          <p className="text-xs text-neutral-400 leading-relaxed">{subtitle}</p>
          <div className="flex justify-center pt-1">
            <PWAInstallButton />
          </div>
        </div>

        {/* محتوى الواجهة */}
        <div className="p-5 sm:p-6">{children}</div>
      </div>
    </div>
  );
}
