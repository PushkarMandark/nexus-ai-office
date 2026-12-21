import { useEffect } from 'react';
import { AlertTriangle, LoaderCircle, X } from 'lucide-react';

type ConfirmDialogProps = {
  open: boolean;
  title: string;
  body: React.ReactNode;
  confirmLabel?: string;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
};

export function ConfirmDialog({ open, title, body, confirmLabel = 'Confirm', busy = false, onCancel, onConfirm }: ConfirmDialogProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) {
        e.stopPropagation();
        onCancel();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open, busy, onCancel]);

  if (!open) return null;
  return (
    <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) onCancel(); }}>
      <div className="modal modal--confirm" role="alertdialog" aria-modal="true">
        <div className="confirm__icon">
          <AlertTriangle size={20} />
        </div>
        <button type="button" className="icon-btn modal__close" onClick={onCancel} disabled={busy} aria-label="Close">
          <X size={17} />
        </button>
        <h3>{title}</h3>
        <div className="confirm__body">{body}</div>
        <div className="modal__buttons modal__buttons--end">
          <button type="button" className="btn btn--ghost" onClick={onCancel} disabled={busy}>
            Cancel
          </button>
          <button type="button" className="btn btn--danger" onClick={onConfirm} disabled={busy}>
            {busy ? <LoaderCircle size={15} className="spin" /> : null}
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
