import React from 'react';

/**
 * EmptyState
 * Friendly zero-data placeholder.
 * icon: a Lucide icon component OR pre-rendered ReactElement
 * title: short headline
 * body / description: optional explanatory sentence
 * action: optional ReactNode (e.g. a Button)
 */
const EmptyState = ({ icon: Icon, title, body, description, action, className = '' }) => {
  const message = body ?? description;
  return (
    <div
      className={`flex flex-col items-center justify-center gap-3 py-12 px-6 text-center ${className}`}
    >
      {Icon && (
        <div className="w-12 h-12 rounded-full bg-[var(--surface-subtle)] text-[var(--text-muted)] flex items-center justify-center">
          {React.isValidElement(Icon) ? (
            Icon
          ) : (
            <Icon className="w-6 h-6 text-[var(--text-muted)]" aria-hidden="true" />
          )}
        </div>
      )}
      <p className="text-base font-semibold text-[var(--text)] font-inter">{title}</p>
      {message && (
        <p className="text-sm text-[var(--text-muted)] font-inter max-w-xs">{message}</p>
      )}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
};

export default EmptyState;
