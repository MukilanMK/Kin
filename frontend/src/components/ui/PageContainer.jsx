import React from 'react';

/**
 * PageContainer
 * Wraps every page — consistent max-width, padding, and bottom-bar clearance.
 */
const PageContainer = ({ children, className = '' }) => (
  <div className={`page-container has-bottom-bar ${className}`}>
    {children}
  </div>
);

export default PageContainer;
