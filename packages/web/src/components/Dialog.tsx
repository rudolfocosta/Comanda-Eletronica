import { useEffect, useRef } from 'react';

interface DialogProps {
  open: boolean;
  title: string;
  description?: string;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
}

export function Dialog({ open, title, description, onClose, children, footer }: DialogProps) {
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') return;
      if (event.key === 'Tab' && panel.current) {
        const focusable = panel.current.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])');
        if (focusable.length === 0) return;
        const first = focusable[0]!;
        const last = focusable[focusable.length - 1]!;
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener('keydown', onKeyDown);
    const firstInput = panel.current?.querySelector<HTMLElement>('input:not([type="hidden"]), textarea, select');
    firstInput?.focus();
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = '';
      previous?.focus();
    };
  }, [open]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/45 p-0 sm:items-center sm:p-6">
      <div aria-hidden="true" className="absolute inset-0" onClick={onClose} />
      <div aria-describedby={description ? 'dialog-desc' : undefined} aria-labelledby="dialog-title" aria-modal="true" className="relative flex max-h-[92dvh] w-full max-w-lg flex-col rounded-t-md border border-line bg-surface shadow-2xl sm:rounded-sm" ref={panel} role="dialog">
        <header className="flex items-start justify-between gap-4 border-b border-line px-5 py-4">
          <div>
            <h2 className="text-base font-semibold tracking-tight" id="dialog-title">{title}</h2>
            {description && <p className="mt-1 text-sm leading-5 text-ink-soft" id="dialog-desc">{description}</p>}
          </div>
          <button aria-label="Fechar" className="-mr-1 grid h-9 w-9 place-items-center rounded-sm text-muted transition hover:bg-paper hover:text-ink" onClick={onClose} type="button" tabIndex={-1}>
            <svg aria-hidden="true" fill="none" height="16" viewBox="0 0 16 16" width="16"><path d="M3.5 3.5l9 9m0-9l-9 9" stroke="currentColor" strokeLinecap="round" strokeWidth="1.5" /></svg>
          </button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4" onKeyDown={(e) => e.stopPropagation()}>{children}</div>
        {footer && <footer className="flex justify-end gap-2 border-t border-line bg-paper px-5 py-3.5">{footer}</footer>}
      </div>
    </div>
  );
}
