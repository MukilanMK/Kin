import React from 'react';
import { AlertCircle, CheckCircle2, Info } from 'lucide-react';

/**
 * FormMessage
 * Inline feedback beneath forms.
 * kind: error | success | info
 */
const FormMessage = ({ children, kind = 'error', className = '' }) => {
  if (!children) return null;

  const styles = {
    error:   { icon: AlertCircle,    bg: 'bg-[color-mix(in_srgb,var(--danger)_10%,transparent)]',  text: 'text-[var(--danger)]',  border: 'border-[color-mix(in_srgb,var(--danger)_30%,transparent)]' },
    success: { icon: CheckCircle2,   bg: 'bg-[color-mix(in_srgb,var(--success)_10%,transparent)]', text: 'text-[var(--success)]', border: 'border-[color-mix(in_srgb,var(--success)_30%,transparent)]' },
    info:    { icon: Info,           bg: 'bg-[color-mix(in_srgb,var(--accent)_10%,transparent)]',  text: 'text-[var(--accent)]',  border: 'border-[color-mix(in_srgb,var(--accent)_30%,transparent)]' },
  };

  const { icon: Icon, bg, text, border } = styles[kind];

  return (
    <div
      role={kind === 'error' ? 'alert' : 'status'}
      className={`flex items-start gap-2 rounded-[8px] border px-3 py-2.5 text-sm font-inter ${bg} ${text} ${border} ${className}`}
    >
      <Icon className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
      <span>{children}</span>
    </div>
  );
};

export default FormMessage;
