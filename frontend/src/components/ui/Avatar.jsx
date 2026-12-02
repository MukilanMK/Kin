import React from 'react';

// Fixed palette — deterministic color per initial
const PALETTE = [
  '#D2693F', '#5E9C76', '#E3A83B', '#7B6BA8',
  '#3E8FA6', '#C4473A', '#B87333', '#4A7C6F',
];

const colorFor = (name = '') => {
  const code = (name.charCodeAt(0) || 0) + (name.charCodeAt(1) || 0);
  return PALETTE[code % PALETTE.length];
};

/**
 * Avatar
 * Circular avatar showing the first letter of `name`.
 * sizes: sm (28px) | md (36px) | lg (44px) | xl (56px)
 */
const Avatar = ({ name = '?', size = 'md', className = '' }) => {
  const sizes = {
    sm: 'w-7 h-7 text-xs',
    md: 'w-9 h-9 text-sm',
    lg: 'w-11 h-11 text-base',
    xl: 'w-14 h-14 text-xl',
  };

  return (
    <div
      aria-label={name}
      className={`rounded-full flex items-center justify-center font-semibold text-white font-inter shrink-0 ${sizes[size]} ${className}`}
      style={{ backgroundColor: colorFor(name) }}
    >
      {name.charAt(0).toUpperCase()}
    </div>
  );
};

export default Avatar;
