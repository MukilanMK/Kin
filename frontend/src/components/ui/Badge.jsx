import React from 'react';

/**
 * Badge
 * Small pill label — accent | success | warning | danger | neutral
 */
const Badge = ({ children, variant = 'neutral', className = '' }) => {
  const variants = {
    accent:  'bg-[color-mix(in_srgb,var(--accent)_15%,transparent)]  text-[var(--accent)]',
    success: 'bg-[color-mix(in_srgb,var(--success)_15%,transparent)] text-[var(--success)]',
    warning: 'bg-[color-mix(in_srgb,var(--warning)_18%,transparent)] text-[color-mix(in_srgb,var(--warning)_80%,var(--text))]',
    danger:  'bg-[color-mix(in_srgb,var(--danger)_12%,transparent)]  text-[var(--danger)]',
    neutral: 'bg-[var(--surface-subtle)] text-[var(--text-muted)]',
  };

  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold font-inter ${variants[variant]} ${className}`}
    >
      {children}
    </span>
  );
};

export default Badge;
