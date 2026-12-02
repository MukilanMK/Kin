import React, { useId } from 'react';

/**
 * Input
 * Renders a labelled input or textarea with optional error and helper text.
 * Pass multiline=true for a textarea.
 */
const Input = ({
  label,
  error,
  helper,
  multiline = false,
  className = '',
  id: idProp,
  ...props
}) => {
  const generatedId = useId();
  const id = idProp || generatedId;

  const fieldBase = [
    'w-full rounded-[8px] border px-3 py-2 text-sm font-inter',
    'bg-[var(--surface)] text-[var(--text)]',
    'placeholder:text-[var(--text-muted)]',
    'transition-base',
    'focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-[var(--accent)]',
    error
      ? 'border-[var(--danger)]'
      : 'border-[var(--border)] hover:border-[var(--text-muted)]',
  ].join(' ');

  return (
    <div className="flex flex-col gap-1 w-full">
      {label && (
        <label
          htmlFor={id}
          className="text-sm font-semibold text-[var(--text)] font-inter"
        >
          {label}
        </label>
      )}

      {multiline ? (
        <textarea
          id={id}
          className={`${fieldBase} min-h-[100px] resize-y ${className}`}
          {...props}
        />
      ) : (
        <input
          id={id}
          className={`${fieldBase} ${className}`}
          {...props}
        />
      )}

      {error && (
        <p className="text-xs text-[var(--danger)] font-inter mt-0.5" role="alert">
          {error}
        </p>
      )}
      {helper && !error && (
        <p className="text-xs text-[var(--text-muted)] font-inter mt-0.5">
          {helper}
        </p>
      )}
    </div>
  );
};

export default Input;
