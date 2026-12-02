import React, { createContext, useContext, useState, useCallback } from 'react';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';

/* ─── Context ───────────────────────────────────────────────────────────────── */
const ToastContext = createContext(null);

let _toastId = 0;

export const ToastProvider = ({ children }) => {
  const [toasts, setToasts] = useState([]);

  const push = useCallback((message, kind = 'info', duration = 3500) => {
    const id = ++_toastId;
    setToasts((prev) => [...prev, { id, message, kind }]);
    if (duration > 0) {
      setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), duration);
    }
  }, []);

  const dismiss = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  return (
    <ToastContext.Provider value={{ push, dismiss }}>
      {children}
      <ToastStack toasts={toasts} dismiss={dismiss} />
    </ToastContext.Provider>
  );
};

/* ─── Hook ──────────────────────────────────────────────────────────────────── */
export const useToast = () => {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used inside <ToastProvider>');
  return ctx;
};

/* ─── Individual toast ──────────────────────────────────────────────────────── */
const ICONS = {
  success: CheckCircle2,
  error:   AlertCircle,
  info:    Info,
};

const STYLES = {
  success: 'bg-[var(--success)] text-white',
  error:   'bg-[var(--danger)]  text-white',
  info:    'bg-[var(--text)]    text-[var(--surface)]',
};

const ToastItem = ({ toast, dismiss }) => {
  const Icon = ICONS[toast.kind] || Info;

  return (
    <div
      role="status"
      aria-live="polite"
      className={[
        'flex items-start gap-3 w-full max-w-sm rounded-[10px] px-4 py-3',
        'shadow-[var(--shadow-lg)] pointer-events-auto',
        STYLES[toast.kind],
      ].join(' ')}
    >
      <Icon className="w-5 h-5 mt-0.5 shrink-0" aria-hidden="true" />
      <span className="text-sm font-inter font-medium flex-1">{toast.message}</span>
      <button
        onClick={() => dismiss(toast.id)}
        aria-label="Dismiss notification"
        className="shrink-0 opacity-70 hover:opacity-100 transition-opacity"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
};

/* ─── Stack ─────────────────────────────────────────────────────────────────── */
const ToastStack = ({ toasts, dismiss }) => {
  if (toasts.length === 0) return null;
  return (
    <div
      aria-label="Notifications"
      className="fixed bottom-20 left-1/2 -translate-x-1/2 md:bottom-6 md:left-auto md:translate-x-0 md:right-6 z-[200] flex flex-col gap-2 items-center md:items-end pointer-events-none w-full px-4 md:px-0 md:w-auto"
    >
      {toasts.map((t) => (
        <ToastItem key={t.id} toast={t} dismiss={dismiss} />
      ))}
    </div>
  );
};

export default ToastItem;
