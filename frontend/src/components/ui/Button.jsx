import React from 'react';
import { Loader2 } from 'lucide-react';

/**
 * Button
 * variants: primary | secondary | ghost | danger
 * sizes:    sm | md | lg
 * loading:  shows spinner and disables interaction
 */
const Button = ({
  children,
  variant = 'primary',
  size = 'md',
  loading = false,
  className = '',
  ...props
}) => {
  const base = [
    'inline-flex items-center justify-center gap-2 font-inter font-semibold',
    'rounded-[8px] border transition-base touch-target',
    'focus-visible:outline-2 focus-visible:outline-offset-2',
    'disabled:opacity-50 disabled:pointer-events-none',
    'active:scale-[0.97]',
  ].join(' ');

  const variants = {
    primary:
      'bg-[var(--accent)] text-white border-transparent hover:bg-[var(--accent-hover)] focus-visible:outline-[var(--accent)]',
    secondary:
      'bg-[var(--surface)] text-[var(--text)] border-[var(--border)] hover:bg-[var(--surface-subtle)] focus-visible:outline-[var(--accent)]',
    ghost:
      'bg-transparent text-[var(--text-muted)] border-transparent hover:bg-[var(--surface-subtle)] hover:text-[var(--text)] focus-visible:outline-[var(--accent)]',
    danger:
      'bg-[var(--danger)] text-white border-transparent hover:opacity-90 focus-visible:outline-[var(--danger)]',
  };

  const sizes = {
    sm: 'px-3 py-1.5 text-sm min-h-[36px]',
    md: 'px-4 py-2 text-sm min-h-[44px]',
    lg: 'px-6 py-3 text-base min-h-[52px]',
  };

  return (
    <button
      className={`${base} ${variants[variant]} ${sizes[size]} ${className}`}
      disabled={loading || props.disabled}
      {...props}
    >
      {loading ? (
        <>
          <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
          <span>{children}</span>
        </>
      ) : (
        children
      )}
    </button>
  );
};

export default Button;
