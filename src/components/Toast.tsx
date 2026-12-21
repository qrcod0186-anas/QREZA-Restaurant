interface ToastProps {
  visible: boolean;
  message: string;
  icon: string;
}

export function Toast({ visible, message, icon }: ToastProps) {
  if (!visible) return null;

  return (
    <div
      id="toastBox"
      className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 bg-obsidian/95 border border-gold/50 rounded-2xl px-4 py-3 shadow-2xl flex items-center gap-2.5 max-w-[90vw]"
    >
      <i id="toastIcon" className={`fa-solid ${icon} text-gold text-base shrink-0`} />
      <span id="toastMsg" className="text-xs font-bold text-white">
        {message}
      </span>
    </div>
  );
}
