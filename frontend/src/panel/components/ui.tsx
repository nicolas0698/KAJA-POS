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
import { createPortal } from 'react-dom';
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

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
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
interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  hint?: string;
  error?: string;
}

export function Input({ label, hint, error, className, id, ...props }: InputProps) {
  const autoId = useId();
  const inputId = id || autoId;
  return (
    <label className="block space-y-1.5" htmlFor={inputId}>
      {label ? <span className="block text-xs font-bold uppercase tracking-[0.12em] text-kaja-yellow/80">{label}</span> : null}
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
interface PasswordInputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  hint?: string;
}

export function PasswordInput({ label, hint, className, id, ...props }: PasswordInputProps) {
  const autoId = useId();
  const inputId = id || autoId;
  const [show, setShow] = useState(false);
  return (
    <label className="block space-y-1.5" htmlFor={inputId}>
      {label ? <span className="block text-xs font-bold uppercase tracking-[0.12em] text-kaja-yellow/80">{label}</span> : null}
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
interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  hint?: string;
}

export function Select({ label, hint, className, id, children, ...props }: SelectProps) {
  const autoId = useId();
  const selectId = id || autoId;
  return (
    <label className="block space-y-1.5" htmlFor={selectId}>
      {label ? <span className="block text-xs font-bold uppercase tracking-[0.12em] text-kaja-yellow/80">{label}</span> : null}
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
interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  hint?: string;
}

export function Textarea({ label, hint, className, id, ...props }: TextareaProps) {
  const autoId = useId();
  const textareaId = id || autoId;
  return (
    <label className="block space-y-1.5" htmlFor={textareaId}>
      {label ? <span className="block text-xs font-bold uppercase tracking-[0.12em] text-kaja-yellow/80">{label}</span> : null}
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

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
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
    </div>,
    document.body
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
  const ultimoMsg = useRef<{ clave: string; t: number } | null>(null);

  const quitar = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const push = useCallback((message: string, tone: 'ok' | 'error' | 'warn' | 'info' = 'info') => {
    const texto = String(message || '').trim();
    if (!texto) return;
    // Evita avisos duplicados seguidos (mismo texto + tono en < 3 s).
    const clave = `${tone}::${texto}`;
    const ahora = Date.now();
    if (ultimoMsg.current && ultimoMsg.current.clave === clave && ahora - ultimoMsg.current.t < 3000) {
      return;
    }
    ultimoMsg.current = { clave, t: ahora };
    const id = ++toastSeq;
    setToasts((prev) => [...prev.slice(-2), { id, message: texto, tone }]);
    const timer = window.setTimeout(() => quitar(id), 4500);
    timers.current.push(timer);
  }, [quitar]);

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
      {createPortal(
      <div className="pointer-events-none fixed bottom-24 right-5 z-[140] flex w-[min(92vw,360px)] flex-col gap-2" aria-live="polite">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            role="status"
            className={cn(
              'pointer-events-auto flex items-start gap-2 rounded-kaja border px-4 py-3 text-sm font-medium shadow-kaja-soft',
              TOAST_TONES[toast.tone]
            )}
          >
            <span className="min-w-0 flex-1 break-words">{toast.message}</span>
            <button
              type="button"
              aria-label="Cerrar aviso"
              onClick={() => quitar(toast.id)}
              className="-mr-1 shrink-0 rounded p-0.5 opacity-70 transition hover:opacity-100"
            >
              <i className="fa-solid fa-xmark" aria-hidden="true" />
            </button>
          </div>
        ))}
      </div>,
      document.body
      )}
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
