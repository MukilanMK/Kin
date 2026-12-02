import React from 'react';

/**
 * Card
 * A surface container with the standard border, radius, and shadow.
 * Pass noPadding=true to manage padding yourself.
 */
const Card = ({ children, noPadding = false, className = '', ...props }) => (
  <div
    className={`card-surface ${noPadding ? '' : 'p-5'} ${className}`}
    {...props}
  >
    {children}
  </div>
);

export default Card;
