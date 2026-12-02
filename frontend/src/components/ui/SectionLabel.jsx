import React from 'react';

/**
 * SectionLabel
 * Small all-caps label used as section headings within pages.
 */
const SectionLabel = ({ children, className = '' }) => (
  <p
    className={`text-xs font-semibold uppercase tracking-widest text-[var(--text-muted)] font-inter ${className}`}
  >
    {children}
  </p>
);

export default SectionLabel;
