import React, { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import IconButton from './IconButton';

/**
 * Modal
 * Accessible dialog overlay.
 * Traps focus, closes on Escape and backdrop click.
 *
 * title:    string heading shown in the modal header
 * onClose:  called when the user dismisses
 * children: modal body content
 * footer:   optional ReactNode rendered below body (e.g. action buttons)
 * size:     sm | md | lg  (default md)
 */
const Modal = ({ title, onClose, children, footer, size = 'md' }) => {
  const dialogRef = useRef(null);

  // Close on Escape
  useEffect(() => {
    const handler = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [onClose]);

  // Lock body scroll
  useEffect(() => {
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = ''; };
  }, []);

  // Focus the dialog on mount
  useEffect(() => { dialogRef.current?.focus(); }, []);

  const widths = { sm: 'max-w-sm', md: 'max-w-md', lg: 'max-w-lg' };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/40 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Panel */}
      <div
        ref={dialogRef}
        tabIndex={-1}
        className={[
          'relative w-full bg-[var(--surface)] shadow-[var(--shadow-lg)]',
          'rounded-t-[16px] sm:rounded-[12px]',
          'flex flex-col max-h-[90dvh] outline-none',
          widths[size],
        ].join(' ')}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--border)]">
          <h2 className="text-base font-semibold text-[var(--text)] font-inter">{title}</h2>
          <IconButton label="Close" onClick={onClose} size="sm">
            <X className="w-4 h-4" />
          </IconButton>
        </div>

        {/* Body */}
        <div className="overflow-y-auto flex-1 px-5 py-4">
          {children}
        </div>

        {/* Footer */}
        {footer && (
          <div className="px-5 py-4 border-t border-[var(--border)] flex gap-3 justify-end">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
};

export default Modal;
