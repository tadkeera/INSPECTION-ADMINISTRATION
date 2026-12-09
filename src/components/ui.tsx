import { useEffect, useId, useRef, type ReactNode } from 'react';
import { AlertTriangle, CheckCircle2, Info, LoaderCircle, X } from 'lucide-react';
import { formatNumber } from '../utils/format';

export type SaveState = 'idle' | 'saving' | 'saved' | 'error' | 'unavailable';
export type StatusTone = 'neutral' | 'info' | 'success' | 'warning' | 'danger';

export function StatusBadge({ label, tone = 'neutral', icon, compact = false, className = '' }: {
  label: string;
  tone?: StatusTone;
  icon?: ReactNode;
  compact?: boolean;
  className?: string;
}) {
  return (
    <span className={`status-badge status-badge-${tone} ${compact ? 'status-badge-compact' : ''} ${className}`}>
      {icon && <span className="status-badge-icon" aria-hidden="true">{icon}</span>}
      <span>{label}</span>
    </span>
  );
}

export function EmptyState({ icon, title, description, actions, className = '' }: {
  icon?: ReactNode;
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <div className={`empty-state ${className}`}>
      {icon && <div className="empty-icon" aria-hidden="true">{icon}</div>}
      <h3>{title}</h3>
      {description && <p>{description}</p>}
      {actions && <div className="empty-actions">{actions}</div>}
    </div>
  );
}

export function WesternNumber({ value, options, className = '' }: {
  value: number;
  options?: Intl.NumberFormatOptions;
  className?: string;
}) {
  return <bdi className={`western-number ${className}`} dir="ltr">{formatNumber(value, options)}</bdi>;
}

export function Button({
  children,
  variant = 'primary',
  size = 'md',
  className = '',
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'quiet' | 'danger' | 'success'; size?: 'sm' | 'md' }) {
  return <button {...props} className={`btn btn-${variant} btn-${size} ${className}`}>{children}</button>;
}

export function SectionCard({ id, title, description, actions, children, className = '' }: {
  id?: string;
  title?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section id={id} className={`section-card ${className}`}>
      {(title || description || actions) && (
        <div className="section-header">
          <div>
            {title && <h2 className="section-title">{title}</h2>}
            {description && <p className="section-description">{description}</p>}
          </div>
          {actions && <div className="section-actions">{actions}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

export function Field({ label, required, hint, error, children, className = '' }: {
  label: string;
  required?: boolean;
  hint?: string;
  error?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <label className={`field ${className}`}>
      <span className="field-label">{label}{required && <span className="required-mark"> *</span>}</span>
      {children}
      {hint && <span className="field-hint">{hint}</span>}
      {error && <span className="field-error">{error}</span>}
    </label>
  );
}

export function TextInput(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={`control ${props.className ?? ''}`} />;
}

export function TextArea(props: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...props} className={`control control-textarea ${props.className ?? ''}`} />;
}

export function SelectInput(props: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...props} className={`control ${props.className ?? ''}`} />;
}

export function Modal({ title, subtitle, onClose, children, wide = false, footer }: {
  title: ReactNode;
  subtitle?: ReactNode;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
  footer?: ReactNode;
}) {
  const dialogRef = useRef<HTMLElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const closeRef = useRef(onClose);
  const titleId = useId();
  const subtitleId = useId();
  closeRef.current = onClose;

  useEffect(() => {
    previousFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const dialog = dialogRef.current;
    const focusableSelector = 'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';
    const firstFocusable = dialog?.querySelector<HTMLElement>(focusableSelector);
    (firstFocusable ?? dialog)?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        closeRef.current();
        return;
      }
      if (event.key !== 'Tab' || !dialog) return;
      const focusable = Array.from(dialog.querySelectorAll<HTMLElement>(focusableSelector))
        .filter((element) => element.getAttribute('aria-hidden') !== 'true');
      if (!focusable.length) {
        event.preventDefault();
        dialog.focus();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      previousFocusRef.current?.focus();
    };
  }, []);

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section
        ref={dialogRef}
        className={`modal-panel ${wide ? 'modal-wide' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={subtitle ? subtitleId : undefined}
        tabIndex={-1}
      >
        <header className="modal-header">
          <div>
            <h2 id={titleId}>{title}</h2>
            {subtitle && <p id={subtitleId}>{subtitle}</p>}
          </div>
          <button className="icon-button" type="button" onClick={onClose} aria-label="إغلاق"><X size={18} /></button>
        </header>
        <div className="modal-body">{children}</div>
        {footer && <footer className="modal-footer">{footer}</footer>}
      </section>
    </div>
  );
}

export function Notice({ tone = 'info', title, children }: {
  tone?: 'info' | 'warning' | 'danger' | 'success';
  title?: string;
  children: ReactNode;
}) {
  const Icon = tone === 'success' ? CheckCircle2 : tone === 'warning' || tone === 'danger' ? AlertTriangle : Info;
  return (
    <div className={`notice notice-${tone}`} role={tone === 'danger' ? 'alert' : 'status'}>
      <Icon size={18} aria-hidden="true" />
      <div>{title && <strong>{title}</strong>}<div>{children}</div></div>
    </div>
  );
}

export function SaveIndicator({ state, error }: { state: SaveState; error?: string }) {
  const label = state === 'saving' ? 'جارٍ الحفظ محلياً…'
    : state === 'saved' ? 'محفوظ محلياً'
      : state === 'error' ? 'تعذر الحفظ'
        : state === 'unavailable' ? 'التخزين المحلي غير متاح' : 'مسودة غير محفوظة';
  return (
    <span className={`save-indicator save-${state}`} title={error ?? label} role="status" aria-live="polite" aria-atomic="true">
      {state === 'saving' ? <LoaderCircle size={14} className="spin" /> : state === 'saved' ? <CheckCircle2 size={14} /> : state === 'error' || state === 'unavailable' ? <AlertTriangle size={14} /> : <span className="save-dot" />}
      {label}
    </span>
  );
}

export function ErrorList({ errors, title = 'يلزم استكمال ما يلي', id }: { errors: string[]; title?: string; id?: string }) {
  if (!errors.length) return null;
  return (
    <div id={id} className="validation-panel" role="alert" tabIndex={-1}>
      <strong>{title}</strong>
      <ul>{errors.map((error, index) => <li key={`${index}-${error}`}>{error}</li>)}</ul>
    </div>
  );
}

export function ConfirmAction({ children, onConfirm, label = 'تأكيد' }: {
  children: ReactNode;
  onConfirm: () => void;
  label?: string;
}) {
  return <button type="button" className="text-action" onClick={() => { if (window.confirm(label)) onConfirm(); }}>{children}</button>;
}
