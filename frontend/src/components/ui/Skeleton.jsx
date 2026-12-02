import React from 'react';

/**
 * Skeleton
 * Loading placeholder.
 * Pass className with w-* and h-* to size it.
 * rounded prop shortcuts: 'sm' | 'md' | 'full'
 */
const Skeleton = ({ className = '', rounded = 'md' }) => {
  const radii = { sm: 'rounded', md: 'rounded-[8px]', full: 'rounded-full' };
  return (
    <div
      aria-hidden="true"
      className={`skeleton ${radii[rounded]} ${className}`}
    />
  );
};

export default Skeleton;
