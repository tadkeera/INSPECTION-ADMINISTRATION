import type { ReactNode } from 'react';
import { AlertTriangle, CheckCircle2, Info, LoaderCircle, X } from 'lucide-react';

export type SaveState = 'idle' | 'saving' | 'saved' | 'error' | 'unavailable';

export function Button({
  children,
  variant = 'primary',
  size = 'md',
  className = '',
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'quiet' | 'danger' | 'success'; size?: 'sm' | 'md' }) {
  return <button {...props} className={`btn btn-${variant} btn-${size} ${className}`} />;
}

export function SectionCard({ title, description, actions, children, className = '' }: {
  title?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`section-card ${className}`}>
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
  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className={`modal-panel ${wide ? 'modal-wide' : ''}`} role="dialog" aria-modal="true" aria-label={typeof title === 'string' ? title : 'نافذة'}>
        <header className="modal-header">
          <div>
            <h2>{title}</h2>
            {subtitle && <p>{subtitle}</p>}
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
    <span className={`save-indicator save-${state}`} title={error ?? label}>
      {state === 'saving' ? <LoaderCircle size={14} className="spin" /> : state === 'saved' ? <CheckCircle2 size={14} /> : state === 'error' || state === 'unavailable' ? <AlertTriangle size={14} /> : <span className="save-dot" />}
      {label}
    </span>
  );
}

export function ErrorList({ errors, title = 'يلزم استكمال ما يلي' }: { errors: string[]; title?: string }) {
  if (!errors.length) return null;
  return (
    <div className="validation-panel" role="alert">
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
