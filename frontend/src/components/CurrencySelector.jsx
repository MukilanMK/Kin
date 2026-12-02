import React, { useState, useRef, useEffect } from 'react';
import { ChevronDown, Search, Check } from 'lucide-react';
import { SUPPORTED_CURRENCIES, getCurrencyMeta } from '../utils/money';

/**
 * CurrencySelector — searchable dropdown showing code, symbol, and name.
 */
const CurrencySelector = ({
  value = 'INR',
  onChange,
  label = 'Currency',
  compact = false,
  id = 'currency-selector',
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const containerRef = useRef(null);
  const searchRef = useRef(null);

  const selected = getCurrencyMeta(value);

  const filtered = SUPPORTED_CURRENCIES.filter((c) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      c.code.toLowerCase().includes(q)
      || c.name.toLowerCase().includes(q)
      || c.symbol.toLowerCase().includes(q)
    );
  });

  useEffect(() => {
    if (!open) return;
    setTimeout(() => searchRef.current?.focus(), 0);

    const handleOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    const handleEsc = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [open]);

  const handleSelect = (code) => {
    onChange?.(code);
    setOpen(false);
    setQuery('');
  };

  return (
    <div ref={containerRef} className="relative flex flex-col gap-1.5">
      {label && !compact && (
        <label htmlFor={id} className="text-xs font-semibold text-[var(--text-muted)] font-inter">
          {label}
        </label>
      )}

      <button
        id={id}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={label || 'Select currency'}
        onClick={() => setOpen((o) => !o)}
        className={[
          'w-full flex items-center justify-between gap-2 rounded-[8px] border border-[var(--border)]',
          'bg-[var(--surface)] text-[var(--text)] font-inter transition-base touch-target',
          'hover:border-[var(--accent)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]',
          compact ? 'px-2.5 py-1.5 text-xs min-h-[36px]' : 'px-3 py-2 text-sm min-h-[44px]',
        ].join(' ')}
      >
        <span className="flex items-center gap-2 truncate">
          <span className="font-space-mono font-bold text-[var(--accent)]">{selected.symbol}</span>
          <span className="font-semibold">{selected.code}</span>
          {!compact && <span className="text-[var(--text-muted)] truncate">— {selected.name}</span>}
        </span>
        <ChevronDown className="w-4 h-4 text-[var(--text-muted)] shrink-0" aria-hidden="true" />
      </button>

      {open && (
        <div
          role="listbox"
          aria-label="Supported currencies"
          className="absolute left-0 right-0 top-full mt-1.5 z-50 bg-[var(--surface)] border border-[var(--border)] rounded-[12px] shadow-[var(--shadow-lg)] overflow-hidden min-w-[230px]"
        >
          <div className="flex items-center gap-2 px-3 py-2 border-b border-[var(--border)] bg-[var(--surface-subtle)]">
            <Search className="w-4 h-4 text-[var(--text-muted)] shrink-0" aria-hidden="true" />
            <input
              ref={searchRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search code or currency..."
              aria-label="Search currency"
              className="w-full bg-transparent text-sm text-[var(--text)] placeholder:text-[var(--text-muted)] focus:outline-none font-inter"
            />
          </div>

          <div className="max-h-56 overflow-y-auto py-1">
            {filtered.length === 0 ? (
              <p className="px-3 py-3 text-xs text-[var(--text-muted)] text-center font-inter">
                No matching currencies
              </p>
            ) : (
              filtered.map((item) => {
                const isSelected = item.code === selected.code;
                return (
                  <button
                    key={item.code}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => handleSelect(item.code)}
                    className={[
                      'w-full flex items-center justify-between gap-2 px-3 py-2 text-left text-sm font-inter transition-base',
                      isSelected
                        ? 'bg-[color-mix(in_srgb,var(--accent)_12%,transparent)] text-[var(--accent)] font-semibold'
                        : 'text-[var(--text)] hover:bg-[var(--surface-subtle)]',
                    ].join(' ')}
                  >
                    <span className="flex items-center gap-2 truncate">
                      <span className="font-space-mono w-6 text-center shrink-0">{item.symbol}</span>
                      <span className="font-semibold">{item.code}</span>
                      <span className="text-xs text-[var(--text-muted)] truncate">{item.name}</span>
                    </span>
                    {isSelected && <Check className="w-4 h-4 shrink-0" aria-hidden="true" />}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default CurrencySelector;
