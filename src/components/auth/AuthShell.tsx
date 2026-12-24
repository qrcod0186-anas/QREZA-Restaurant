import type { ReactNode } from 'react';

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
    </div>
  );
}
