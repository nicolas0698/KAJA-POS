import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState
} from 'react';
import type {
  ButtonHTMLAttributes,
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
  TextareaHTMLAttributes
} from 'react';

/** Une clases condicionales sin dependencias externas. */
export function cn(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ');
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('animate-pulse rounded-kaja bg-slate-800/60', className)} aria-hidden="true" />;
}

/* =========================================================================
   BOTON
   ========================================================================= */
type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'gold';
type ButtonSize = 'sm' | 'md' | 'lg';

const BUTTON_VARIANTS: Record<ButtonVariant, string> = {
  primary:
    'bg-kaja-blue-strong text-white hover:bg-kaja-blue hover:text-kaja-bg shadow-[0_10px_24px_rgba(37,99,235,0.35)]',
  gold: 'bg-kaja-yellow text-kaja-bg hover:bg-kaja-yellow-strong',
  secondary: 'border border-slate-600/70 bg-slate-900/50 text-slate-100 hover:border-kaja-blue/60',
  ghost: 'text-slate-300 hover:bg-white/5 hover:text-white',
  danger: 'bg-red-500/90 text-white hover:bg-red-400'
};

const BUTTON_SIZES: Record<ButtonSize, string> = {
  sm: 'h-9 px-3 text-xs',
  md: 'h-11 px-4 text-sm',
  lg: 'h-12 px-6 text-base'
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  fullWidth?: boolean;
}

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  fullWidth = false,
  className,
  children,
  disabled,
  ...props
}: ButtonProps) {
  return (
    <button
      {...props}
      disabled={disabled || loading}
      className={cn(
        'inline-flex items-center justify-center gap-2 rounded-kaja font-semibold transition',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-kaja-yellow/70',
        'disabled:cursor-not-allowed disabled:opacity-60',
        BUTTON_VARIANTS[variant],
        BUTTON_SIZES[size],
        fullWidth && 'w-full',
        className
      )}
    >
      {loading ? <Spinner className="h-4 w-4" /> : null}
      {children}
    </button>
  );
}

/* =========================================================================
   SPINNER
   ========================================================================= */
export function Spinner({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        'inline-block h-4 w-4 animate-spin rounded-full border-2 border-slate-600 border-t-kaja-yellow',
        className
      )}
      aria-hidden="true"
    />
  );
}

/* =========================================================================
   INPUT
   ========================================================================= */
export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  hint?: string;
  error?: string;
}

export function Input({ label, hint, error, className, id, ...props }: InputProps) {
  const autoId = useId();
  const inputId = id || autoId;
  return (
    <label className="block space-y-1.5" htmlFor={inputId}>
      {label ? <span className="block text-xs font-bold uppercase tracking-wide text-slate-400">{label}</span> : null}
      <input
        id={inputId}
        className={cn(
          'w-full rounded-kaja border border-slate-600/70 bg-slate-950/60 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-kaja-blue focus:outline-none',
          error && 'border-red-400/70 focus:border-red-400',
          className
        )}
        {...props}
      />
      {hint && !error ? <span className="block text-[11px] text-slate-500">{hint}</span> : null}
      {error ? <span className="block text-[11px] text-red-300">{error}</span> : null}
    </label>
  );
}

/* =========================================================================
   PASSWORD INPUT
   ========================================================================= */
export interface PasswordInputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  hint?: string;
}

export function PasswordInput({ label, hint, className, id, ...props }: PasswordInputProps) {
  const autoId = useId();
  const inputId = id || autoId;
  const [show, setShow] = useState(false);
  return (
    <label className="block space-y-1.5" htmlFor={inputId}>
      {label ? <span className="block text-xs font-bold uppercase tracking-wide text-slate-400">{label}</span> : null}
      <div className="relative">
        <input
          id={inputId}
          type={show ? 'text' : 'password'}
          className={cn(
            'w-full rounded-kaja border border-slate-600/70 bg-slate-950/60 px-3 py-2 pr-10 text-sm text-white placeholder:text-slate-500 focus:border-kaja-blue focus:outline-none',
            className
          )}
          {...props}
        />
        <button
          type="button"
          onClick={() => setShow((v) => !v)}
          className="absolute inset-y-0 right-2 flex items-center text-slate-400 hover:text-white"
          aria-label={show ? 'Ocultar contraseña' : 'Mostrar contraseña'}
        >
          <i className={show ? 'fa-solid fa-eye-slash' : 'fa-solid fa-eye'} aria-hidden="true" />
        </button>
      </div>
      {hint ? <span className="block text-[11px] text-slate-500">{hint}</span> : null}
    </label>
  );
}

/* =========================================================================
   SELECT
   ========================================================================= */
export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  hint?: string;
}

export function Select({ label, hint, className, id, children, ...props }: SelectProps) {
  const autoId = useId();
  const selectId = id || autoId;
  return (
    <label className="block space-y-1.5" htmlFor={selectId}>
      {label ? <span className="block text-xs font-bold uppercase tracking-wide text-slate-400">{label}</span> : null}
      <select
        id={selectId}
        className={cn(
          'w-full rounded-kaja border border-slate-600/70 bg-slate-950/60 px-3 py-2 text-sm text-white focus:border-kaja-blue focus:outline-none',
          className
        )}
        {...props}
      >
        {children}
      </select>
      {hint ? <span className="block text-[11px] text-slate-500">{hint}</span> : null}
    </label>
  );
}

/* =========================================================================
   TEXTAREA
   ========================================================================= */
export interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  hint?: string;
}

export function Textarea({ label, hint, className, id, ...props }: TextareaProps) {
  const autoId = useId();
  const textareaId = id || autoId;
  return (
    <label className="block space-y-1.5" htmlFor={textareaId}>
      {label ? <span className="block text-xs font-bold uppercase tracking-wide text-slate-400">{label}</span> : null}
      <textarea
        id={textareaId}
        className={cn(
          'w-full rounded-kaja border border-slate-600/70 bg-slate-950/60 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-kaja-blue focus:outline-none',
          className
        )}
        {...props}
      />
      {hint ? <span className="block text-[11px] text-slate-500">{hint}</span> : null}
    </label>
  );
}

/* =========================================================================
   CARD / PANEL
   ========================================================================= */
export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('kaja-panel p-4', className)}>{children}</div>;
}

export function PanelBox({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('kaja-panel p-4', className)}>{children}</div>;
}

export function KpiCard({
  title,
  value,
  icon,
  tone = 'blue'
}: {
  title: string;
  value: string | number;
  icon?: string;
  tone?: 'blue' | 'gold' | 'red' | 'green';
}) {
  const tones: Record<string, string> = {
    blue: 'text-kaja-blue bg-kaja-blue/10',
    gold: 'text-kaja-yellow bg-kaja-yellow/10',
    red: 'text-red-300 bg-red-400/10',
    green: 'text-emerald-300 bg-emerald-400/10'
  };
  return (
    <div className="kaja-panel flex items-center gap-3 p-4">
      {icon ? (
        <span className={cn('grid h-10 w-10 place-items-center rounded-full', tones[tone])}>
          <i className={`fa-solid ${icon}`} aria-hidden="true" />
        </span>
      ) : null}
      <div>
        <span className="block text-[10px] font-bold uppercase tracking-wide text-slate-500">{title}</span>
        <strong className="text-xl text-white">{value}</strong>
      </div>
    </div>
  );
}

export function Badge({
  children,
  tone = 'slate',
  className
}: {
  children: ReactNode;
  tone?: 'slate' | 'blue' | 'gold' | 'green' | 'red';
  className?: string;
}) {
  const tones: Record<string, string> = {
    slate: 'border-slate-500/40 bg-slate-500/10 text-slate-300',
    blue: 'border-kaja-blue/40 bg-kaja-blue/10 text-kaja-blue',
    gold: 'border-kaja-yellow/40 bg-kaja-yellow/10 text-kaja-yellow',
    green: 'border-emerald-400/40 bg-emerald-400/10 text-emerald-300',
    red: 'border-red-400/40 bg-red-950/40 text-red-200'
  };
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide',
        tones[tone],
        className
      )}
    >
      {children}
    </span>
  );
}

export function Tag({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-1 rounded bg-slate-800 px-2 py-0.5 text-[11px] font-semibold text-slate-300', className)}>
      {children}
    </span>
  );
}

/* =========================================================================
   MODAL
   ========================================================================= */
export function Modal({
  open,
  title,
  onClose,
  children,
  footer,
  size = 'md'
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  size?: 'sm' | 'md' | 'lg';
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const width = size === 'sm' ? 'max-w-md' : size === 'lg' ? 'max-w-4xl' : 'max-w-xl';

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className={cn('kaja-panel w-full overflow-hidden p-0 shadow-kaja-soft', width)}>
        <div className="flex items-center justify-between gap-4 border-b border-slate-700/60 px-5 py-4">
          <h2 className="text-lg font-semibold text-white">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="rounded-md p-1.5 text-slate-400 hover:bg-white/5 hover:text-white"
          >
            <i className="fa-solid fa-xmark" aria-hidden="true" />
          </button>
        </div>
        <div className="max-h-[70vh] overflow-y-auto px-5 py-4">{children}</div>
        {footer ? (
          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-700/60 px-5 py-3">
            {footer}
          </div>
        ) : null}
      </div>
    </div>
  );
}

/* =========================================================================
   TOAST
   ========================================================================= */
interface ToastItem {
  id: number;
  message: string;
  tone: 'ok' | 'error' | 'warn' | 'info';
}

interface ToastContextValue {
  push: (message: string, tone?: 'ok' | 'error' | 'warn' | 'info') => void;
  ok: (message: string) => void;
  error: (message: string) => void;
  warn: (message: string) => void;
  info: (message: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

const TOAST_TONES: Record<string, string> = {
  ok: 'border-emerald-400/50 bg-emerald-950/90 text-emerald-200',
  error: 'border-red-400/50 bg-red-950/90 text-red-200',
  warn: 'border-kaja-yellow/50 bg-amber-950/90 text-amber-100',
  info: 'border-kaja-blue/50 bg-slate-900/95 text-kaja-blue'
};

let toastSeq = 0;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const timers = useRef<number[]>([]);

  const push = useCallback((message: string, tone: 'ok' | 'error' | 'warn' | 'info' = 'info') => {
    const id = ++toastSeq;
    setToasts((prev) => [...prev.slice(-3), { id, message, tone }]);
    const timer = window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3200);
    timers.current.push(timer);
  }, []);

  useEffect(() => {
    const list = timers.current;
    return () => {
      list.forEach((timer) => window.clearTimeout(timer));
    };
  }, []);

  const value = useMemo<ToastContextValue>(
    () => ({
      push,
      ok: (m) => push(m, 'ok'),
      error: (m) => push(m, 'error'),
      warn: (m) => push(m, 'warn'),
      info: (m) => push(m, 'info')
    }),
    [push]
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="pointer-events-none fixed bottom-5 right-5 z-[80] flex w-[min(92vw,360px)] flex-col gap-2">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            role="status"
            className={cn(
              'pointer-events-auto rounded-kaja border px-4 py-3 text-sm font-medium shadow-kaja-soft',
              TOAST_TONES[toast.tone]
            )}
          >
            {toast.message}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast debe usarse dentro de <ToastProvider>');
  return ctx;
}

/* =========================================================================
   EMPTY STATE
   ========================================================================= */
export function EmptyState({
  icon = 'fa-inbox',
  title,
  description
}: {
  icon?: string;
  title: string;
  description?: string;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 py-10 text-center text-slate-400">
      <i className={`fa-solid ${icon} text-3xl`} aria-hidden="true" />
      <h3 className="text-base font-semibold text-white">{title}</h3>
      {description ? <p className="text-sm">{description}</p> : null}
    </div>
  );
}

/* =========================================================================
   CONFIRM DIALOG
   ========================================================================= */
export function ConfirmDialog({
  open,
  title = 'Confirmar acción',
  message,
  confirmText = 'Confirmar',
  cancelText = 'Cancelar',
  variant = 'danger',
  onConfirm,
  onCancel
}: {
  open: boolean;
  title?: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  variant?: 'danger' | 'primary' | 'gold';
  onConfirm: () => void;
  onCancel: () => void;
}) {
  if (!open) return null;

  return (
    <Modal
      open={open}
      title={title}
      onClose={onCancel}
      size="sm"
      footer={
        <>
          <Button variant="secondary" size="sm" onClick={onCancel}>
            {cancelText}
          </Button>
          <Button variant={variant === 'danger' ? 'danger' : variant} size="sm" onClick={onConfirm}>
            {confirmText}
          </Button>
        </>
      }
    >
      <p className="text-sm text-slate-300">{message}</p>
    </Modal>
  );
}

/* =========================================================================
   PROMPT DIALOG
   ========================================================================= */
export function PromptDialog({
  open,
  title = 'Ingrese un valor',
  label,
  placeholder,
  defaultValue = '',
  confirmText = 'Aceptar',
  cancelText = 'Cancelar',
  onConfirm,
  onCancel
}: {
  open: boolean;
  title?: string;
  label?: string;
  placeholder?: string;
  defaultValue?: string;
  confirmText?: string;
  cancelText?: string;
  onConfirm: (value: string) => void;
  onCancel: () => void;
}) {
  const [value, setValue] = useState(defaultValue);

  useEffect(() => {
    if (open) setValue(defaultValue);
  }, [open, defaultValue]);

  if (!open) return null;

  return (
    <Modal
      open={open}
      title={title}
      onClose={onCancel}
      size="sm"
      footer={
        <>
          <Button variant="secondary" size="sm" onClick={onCancel}>
            {cancelText}
          </Button>
          <Button size="sm" onClick={() => onConfirm(value)}>
            {confirmText}
          </Button>
        </>
      }
    >
      <Input label={label} placeholder={placeholder} value={value} onChange={(e) => setValue(e.target.value)} />
    </Modal>
  );
}

/* =========================================================================
   TABLE
   ========================================================================= */
export function Table({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className="overflow-x-auto rounded-kaja border border-kaja-yellow/20">
      <table className={cn('w-full border-collapse text-sm', className)}>{children}</table>
    </div>
  );
}

export function TableHead({ children }: { children: ReactNode }) {
  return <thead className="bg-slate-900">{children}</thead>;
}

export function TableRow({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <tr className={cn('border-t border-slate-800/80 odd:bg-slate-950/40 hover:bg-slate-900/60', className)}>
      {children}
    </tr>
  );
}

export function TableCell({
  children,
  className,
  header = false
}: {
  children: ReactNode;
  className?: string;
  header?: boolean;
}) {
  const Tag = header ? 'th' : 'td';
  return (
    <Tag
      className={cn(
        header
          ? 'border border-kaja-yellow/20 px-3 py-2 text-left text-[11px] font-bold uppercase tracking-wide text-slate-200'
          : 'px-3 py-2',
        className
      )}
    >
      {children}
    </Tag>
  );
}

/* =========================================================================
   PAGINATION
   ========================================================================= */
export function Pagination({
  page,
  pageCount,
  onPageChange
}: {
  page: number;
  pageCount: number;
  onPageChange: (page: number) => void;
}) {
  if (pageCount <= 1) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <span className="text-xs text-slate-400">
        Página {page} de {pageCount}
      </span>
      <div className="flex items-center gap-2">
        <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => onPageChange(page - 1)}>
          Anterior
        </Button>
        <Button variant="secondary" size="sm" disabled={page >= pageCount} onClick={() => onPageChange(page + 1)}>
          Siguiente
        </Button>
      </div>
    </div>
  );
}

/* =========================================================================
   SKELETON
   ========================================================================= */
/* =========================================================================
   SKELETON (placeholder de carga)
   ========================================================================= */

/* =========================================================================
   TABS
   ========================================================================= */
export function Tabs({
  tabs,
  active,
  onChange
}: {
  tabs: Array<{ id: string; label: string; icon?: string }>;
  active: string;
  onChange: (id: string) => void;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {tabs.map((tab) => (
        <button
          key={tab.id}
          type="button"
          onClick={() => onChange(tab.id)}
          className={cn(
            'inline-flex items-center gap-2 rounded-kaja px-3 py-1.5 text-sm font-semibold transition',
            active === tab.id ? 'bg-kaja-blue/20 text-kaja-blue' : 'text-slate-400 hover:bg-white/5 hover:text-white'
          )}
        >
          {tab.icon ? <i className={`fa-solid ${tab.icon}`} aria-hidden="true" /> : null}
          {tab.label}
        </button>
      ))}
    </div>
  );
}

/* =========================================================================
   PAGE HEADER
   ========================================================================= */
export function PageHeader({
  title,
  subtitle,
  actions
}: {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-semibold text-white">{title}</h1>
        {subtitle ? <p className="text-sm text-slate-400">{subtitle}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

/* =========================================================================
   TOOLTIP (simple)
   ========================================================================= */
export function Tooltip({ content, children }: { content: string; children: ReactNode }) {
  return (
    <div className="group relative inline-flex">
      {children}
      <span className="pointer-events-none absolute -top-8 left-1/2 -translate-x-1/2 whitespace-nowrap rounded bg-slate-900 px-2 py-1 text-[10px] text-white opacity-0 transition group-hover:opacity-100">
        {content}
      </span>
    </div>
  );
}
