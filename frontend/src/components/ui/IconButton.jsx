import React from 'react';

/**
 * IconButton
 * A square button for icon-only actions (edit, delete, close, etc.)
 * Guarantees 44px touch target on mobile.
 * variants: ghost | subtle | danger
 * sizes:    sm | md
 */
const IconButton = ({
  children,
  variant = 'ghost',
  size = 'md',
  label, // required for a11y — becomes aria-label
  className = '',
  ...props
}) => {
  const base = [
    'inline-flex items-center justify-center rounded-[8px] border',
    'transition-base touch-target',
    'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]',
    'disabled:opacity-50 disabled:pointer-events-none',
    'active:scale-95',
  ].join(' ');

  const variants = {
    ghost:
      'bg-transparent border-transparent text-[var(--text-muted)] hover:bg-[var(--surface-subtle)] hover:text-[var(--text)]',
    subtle:
      'bg-[var(--surface-subtle)] border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--text)]',
    danger:
      'bg-transparent border-transparent text-[var(--danger)] hover:bg-[color-mix(in_srgb,var(--danger)_10%,transparent)]',
  };

  const sizes = {
    sm: 'w-8 h-8 min-h-[32px]',
    md: 'w-10 h-10 min-h-[44px]',
  };

  return (
    <button
      aria-label={label}
      className={`${base} ${variants[variant]} ${sizes[size]} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
};

export default IconButton;
