import type { ReactNode } from 'react';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  message: string;
  details?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  message,
  details,
  confirmLabel = 'تأكيد',
  cancelLabel = 'إلغاء',
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  if (!open) return null;

  return (
    <div
      id="confirmDialogModal"
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div className="w-full max-w-md bg-slatePanel border border-gold/40 rounded-3xl p-5 shadow-2xl space-y-4">
        <h3 id="confirmDialogTitle" className="text-base font-bold text-gold-light">
          {title}
        </h3>
        <p id="confirmDialogMsg" className="text-xs text-neutral-300 leading-relaxed">
          {message}
        </p>
        {details && <div className="text-xs">{details}</div>}
        <div className="flex items-center gap-2 pt-2">
          <button
            id="confirmDialogYesBtn"
            type="button"
            onClick={onConfirm}
            className="flex-1 py-2.5 rounded-xl bg-gold text-obsidian text-xs font-bold hover:bg-gold-light transition-colors"
          >
            {confirmLabel}
          </button>
          <button
            type="button"
            onClick={onCancel}
            className="flex-1 py-2.5 rounded-xl bg-charcoal border border-gold/30 text-neutral-300 text-xs font-bold hover:bg-white/5 transition-colors"
          >
            {cancelLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
