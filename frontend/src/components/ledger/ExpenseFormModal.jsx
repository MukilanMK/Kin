import React, { useState, useEffect } from 'react';
import { UploadCloud, X, Paperclip, Plus, Trash2 } from 'lucide-react';
import api from '../../api';
import { useCurrency } from '../../context/CurrencyContext';
import { getRateBetween, toMinor, fromMinor, convertMinor, formatMoney } from '../../utils/money';
import { dedupeCategories } from '../../utils/categories';
import CurrencySelector from '../CurrencySelector';
import {
  Modal, Button, Input, Badge, FormMessage, IconButton, useToast,
} from '../ui/index.js';
// Split chips ordered per spec: "No split" first
const SPLIT_CHIPS = [
  { id: 'none',       label: 'No split',   helper: 'Counts toward spending, but nobody owes anyone.' },
  { id: 'equal',      label: 'Equal',      helper: 'Divided evenly among participants.' },
  { id: 'percentage', label: 'By %',       helper: 'Each person pays their set percentage.' },
  { id: 'shares',     label: 'By shares',  helper: 'Proportional to weight (e.g. 2:1:1).' },
  { id: 'custom',     label: 'Custom',     helper: 'Enter exact amounts for each person.' },
];

const ExpenseFormModal = ({
  houseId,
  baseCurrency = 'INR',
  members = [],
  categories: categoriesProp = ['rent', 'groceries', 'utilities', 'maintenance', 'other'],
  currentUserId,
  defaultSplitType = 'equal',
  initialExpense = null,
  onSaved,
  onClose,
}) => {
  const toast = useToast();
  const { rates } = useCurrency();
  const isEdit = Boolean(initialExpense);

  // ── Dynamic categories from server ─────────────────────────────────────────
  const [categories, setCategories] = useState(() => dedupeCategories(categoriesProp));
  const [customCatInput, setCustomCatInput] = useState('');
  const [showCustomInput, setShowCustomInput] = useState(false);

  useEffect(() => {
    if (!houseId) return;
    api.get(`/houses/${houseId}/categories`)
      .then((res) => { if (res.data?.categories?.length) setCategories(dedupeCategories(res.data.categories)); })
      .catch(() => {}); // fall back to prop
  }, [houseId]);

  const [title, setTitle] = useState(initialExpense?.title || '');
  const [currency, setCurrency] = useState(initialExpense?.currency || baseCurrency);
  const [amountMajor, setAmountMajor] = useState(() => {
    if (!initialExpense) return '';
    const cur = initialExpense.currency || baseCurrency;
    const min = initialExpense.amountMinor ?? toMinor(initialExpense.amount || 0, cur);
    return String(fromMinor(min, cur));
  });
  const [fxRate, setFxRate] = useState(() => String(initialExpense?.fxRate || 1));
  const [category, setCategory] = useState(initialExpense?.category || categories[0] || 'other');
  const [date, setDate] = useState(() => {
    if (initialExpense?.date) return new Date(initialExpense.date).toISOString().slice(0, 10);
    return new Date().toISOString().slice(0, 10);
  });
  const [splitType, setSplitType] = useState(initialExpense?.splitType || defaultSplitType || 'equal');

  // Participant / split state
  const [selectedIds, setSelectedIds] = useState(() => {
    if (initialExpense?.splits?.length > 0) {
      return initialExpense.splits.map((s) => String(s.userId?._id || s.userId));
    }
    const nonAway = members.filter((m) => !m.isAway).map((m) => String(m._id));
    return nonAway.length > 0 ? nonAway : members.map((m) => String(m._id));
  });

  const [splitInputs, setSplitInputs] = useState(() => {
    const map = {};
    if (initialExpense?.splits?.length > 0) {
      for (const s of initialExpense.splits) {
        const uid = String(s.userId?._id || s.userId);
        map[uid] = initialExpense.splitType === 'custom'
          ? String(fromMinor(s.amountMinor, baseCurrency))
          : String(s.shareValue ?? 1);
      }
    }
    return map;
  });

  // ── Multi-payer state ───────────────────────────────────────────────────────
  const [multiPayer, setMultiPayer] = useState(() => {
    // Start in multi-payer mode if editing an expense that already has >1 payments
    return Boolean(initialExpense?.payments?.length > 1);
  });

  const defaultPayerId = String(
    initialExpense?.paidBy?._id || initialExpense?.paidBy || currentUserId || members[0]?._id || ''
  );
  const [singlePayerId, setSinglePayerId] = useState(defaultPayerId);

  const [payerRows, setPayerRows] = useState(() => {
    if (initialExpense?.payments?.length > 0) {
      return initialExpense.payments.map((p) => ({
        userId: String(p.userId?._id || p.userId),
        amountMajor: String(fromMinor(p.amountMinor, baseCurrency)),
        note: p.note || '',
      }));
    }
    return [{ userId: defaultPayerId, amountMajor: '', note: '' }];
  });

  // ── Receipts ────────────────────────────────────────────────────────────────
  const [receipts, setReceipts] = useState(initialExpense?.receipts || []);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  // Auto-update FX rate when currency changes
  useEffect(() => {
    if (currency === baseCurrency) { setFxRate('1'); return; }
    if (isEdit && currency === initialExpense?.currency && initialExpense?.fxRate) return;
    const autoRate = getRateBetween(rates, currency, baseCurrency);
    if (autoRate) setFxRate(autoRate.toFixed(4));
  }, [currency, baseCurrency, rates, isEdit, initialExpense]);

  const enteredMinor = Number(amountMajor) > 0 ? toMinor(Number(amountMajor), currency) : 0;
  const parsedRate = Number(fxRate) > 0 ? Number(fxRate) : 1;
  const convertedBaseMinor = currency === baseCurrency
    ? enteredMinor
    : convertMinor(enteredMinor, currency, baseCurrency, parsedRate);

  const toggleParticipant = (uid) => {
    setSelectedIds((prev) => prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]);
  };

  // ── Multi-payer helpers ─────────────────────────────────────────────────────
  const payerRowsTotal = payerRows.reduce((s, r) => s + (Number(r.amountMajor) || 0), 0);
  const payerRowsTotalMinor = toMinor(payerRowsTotal, baseCurrency);
  const remaining = convertedBaseMinor - payerRowsTotalMinor;

  const addPayerRow = () => setPayerRows((prev) => [...prev, { userId: defaultPayerId, amountMajor: '', note: '' }]);
  const removePayerRow = (idx) => setPayerRows((prev) => prev.filter((_, i) => i !== idx));
  const updatePayerRow = (idx, field, val) => setPayerRows((prev) => {
    const next = [...prev];
    next[idx] = { ...next[idx], [field]: val };
    return next;
  });

  const handleSplitEquallyAmongPayers = () => {
    if (payerRows.length === 0 || convertedBaseMinor <= 0) return;
    const perPerson = fromMinor(Math.round(convertedBaseMinor / payerRows.length), baseCurrency);
    setPayerRows((prev) => prev.map((r) => ({ ...r, amountMajor: String(perPerson) })));
  };

  const handleFillRemaining = () => {
    // Fill the last payer row with the remaining amount
    if (payerRows.length === 0 || remaining <= 0) return;
    setPayerRows((prev) => {
      const next = [...prev];
      const last = { ...next[next.length - 1] };
      const prevTotal = prev.slice(0, -1).reduce((s, r) => s + (Number(r.amountMajor) || 0), 0);
      last.amountMajor = String(fromMinor(convertedBaseMinor - toMinor(prevTotal, baseCurrency), baseCurrency));
      next[next.length - 1] = last;
      return next;
    });
  };

  // ── File upload ─────────────────────────────────────────────────────────────
  const handleFileUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setError('');
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await api.post(`/houses/${houseId}/uploads`, fd);
      setReceipts((prev) => [...prev, res.data]);
      toast.push('Receipt attached', 'success');
    } catch (err) {
      setError(err.response?.data?.message || 'Receipt upload failed');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  // ── Submit ──────────────────────────────────────────────────────────────────
  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!title.trim() || enteredMinor <= 0) {
      return setError('Enter a description and a positive amount.');
    }
    if (splitType !== 'none' && selectedIds.length === 0) {
      return setError('Select at least one participant.');
    }

    // Build payments array
    let payments;
    if (splitType !== 'none') {
      if (!multiPayer) {
        // Single payer: full amount
        payments = [{
          userId: singlePayerId,
          amountMinor: convertedBaseMinor,
        }];
      } else {
        // Validate payer rows
        if (payerRows.some((r) => !r.userId || !(Number(r.amountMajor) > 0))) {
          return setError('Each payer row needs a member and a positive amount.');
        }
        if (payerRowsTotalMinor > convertedBaseMinor) {
          return setError('Total payments exceed the expense amount.');
        }
        payments = payerRows.map((r) => ({
          userId: r.userId,
          amountMinor: toMinor(Number(r.amountMajor), baseCurrency),
          note: r.note || '',
        }));
      }
    }

    const participants = splitType !== 'none'
      ? selectedIds.map((uid) => {
        const rawVal = Number(splitInputs[uid] ?? (splitType === 'shares' ? 1 : 0));
        if (splitType === 'percentage') return { userId: uid, percentage: rawVal };
        if (splitType === 'shares')     return { userId: uid, shares: rawVal || 1 };
        if (splitType === 'custom')     return { userId: uid, amountMinor: toMinor(rawVal, baseCurrency) };
        return { userId: uid };
      })
      : undefined;

    const payload = {
      title: title.trim(),
      amountMinor: enteredMinor,
      currency,
      fxRate: parsedRate,
      category,
      date,
      splitType,
      ...(participants ? { participants } : {}),
      ...(payments ? { payments } : {}),
      receipts: receipts.map((r) => r._id),
    };

    setSaving(true);
    try {
      // If a custom category was typed, register it first (server dedupes)
      if (showCustomInput && customCatInput.trim()) {
        try {
          await api.post(`/houses/${houseId}/categories`, { name: customCatInput.trim() });
          // Refresh local category list
          const catRes = await api.get(`/houses/${houseId}/categories`);
          if (catRes.data?.categories) setCategories(catRes.data.categories);
        } catch {
          // Non-fatal: expense will still be saved with the custom name
        }
      }
      const res = isEdit
        ? await api.patch(`/houses/${houseId}/expenses/${initialExpense._id}`, payload)
        : await api.post(`/houses/${houseId}/expenses`, payload);
      toast.push(isEdit ? 'Expense updated' : 'Expense added', 'success');
      onSaved?.(res.data);
      onClose();
    } catch (err) {
      setError(err.response?.data?.message || 'Could not save expense.');
    } finally {
      setSaving(false);
    }
  };

  const selectedChip = SPLIT_CHIPS.find((c) => c.id === splitType) || SPLIT_CHIPS[1];

  return (
    <Modal title={isEdit ? 'Edit Expense' : 'Add Expense'} onClose={onClose} size="lg">
      <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
        {error && <FormMessage kind="error">{error}</FormMessage>}

        {/* Description */}
        <Input
          label="Description"
          placeholder="e.g. Electricity bill"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          required
        />

        {/* Amount + currency */}
        <div className="grid sm:grid-cols-2 gap-3">
          <Input
            label={`Amount (${currency})`}
            type="number"
            step="0.01"
            min="0.01"
            placeholder="0.00"
            value={amountMajor}
            onChange={(e) => setAmountMajor(e.target.value)}
            required
          />
          <CurrencySelector label="Currency" value={currency} onChange={setCurrency} id="expense-currency" />
        </div>

        {/* FX conversion */}
        {currency !== baseCurrency && (
          <div className="p-3 rounded-[8px] bg-[var(--surface-subtle)] border border-[var(--border)] flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div>
              <p className="text-xs text-[var(--text-muted)] font-inter">Converted to house base ({baseCurrency})</p>
              <p className="text-sm font-bold font-space-mono text-[var(--text)] mt-0.5">
                {formatMoney(convertedBaseMinor, baseCurrency)}
              </p>
            </div>
            <div className="w-full sm:w-40">
              <Input
                label={`Rate (1 ${currency} → ${baseCurrency})`}
                type="number"
                step="0.0001"
                min="0.0001"
                value={fxRate}
                onChange={(e) => setFxRate(e.target.value)}
              />
            </div>
          </div>
        )}

        {/* Category + date */}
        <div className="grid sm:grid-cols-2 gap-3">
          <div className="flex flex-col gap-1">
            <label htmlFor="exp-cat" className="text-xs font-semibold text-[var(--text-muted)] font-inter">
              Category
            </label>
            <select
              id="exp-cat"
              value={showCustomInput ? '__new__' : category}
              onChange={(e) => {
                if (e.target.value === '__new__') {
                  setShowCustomInput(true);
                  setCustomCatInput('');
                } else {
                  setShowCustomInput(false);
                  setCategory(e.target.value);
                }
              }}
              className="min-h-[44px] rounded-[8px] border border-[var(--border)] px-3 py-2 text-sm font-inter bg-[var(--surface)] text-[var(--text)] capitalize"
            >
              {dedupeCategories(categories).map((cat) => (
                <option key={cat} value={cat}>{cat === 'other' ? 'Other' : cat}</option>
              ))}
              <option value="__new__" className="font-semibold text-[var(--accent)]">+ New category</option>
            </select>
            {showCustomInput && (
              <input
                type="text"
                autoFocus
                placeholder="New category name"
                value={customCatInput}
                onChange={(e) => {
                  setCustomCatInput(e.target.value);
                  setCategory(e.target.value.trim().toLowerCase() || 'other');
                }}
                onBlur={() => {
                  if (!customCatInput.trim()) {
                    setShowCustomInput(false);
                    setCategory(categories[0] || 'other');
                  }
                }}
                className="mt-1 rounded-[8px] border border-[var(--accent)] px-3 py-2 text-sm font-inter bg-[var(--surface)] text-[var(--text)] focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
              />
            )}
          </div>
          <Input label="Date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </div>

        {/* ── Split type chips ──────────────────────────────────────────────── */}
        <div className="p-3 rounded-[10px] border border-[var(--border)] bg-[var(--surface)] flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[var(--text-muted)] uppercase tracking-wider font-inter">Split</span>
            <div className="flex flex-wrap gap-1">
              {SPLIT_CHIPS.map((chip) => (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => setSplitType(chip.id)}
                  className={[
                    'px-2.5 py-1 rounded-[6px] text-xs font-medium font-inter capitalize transition-base',
                    splitType === chip.id
                      ? 'bg-[var(--accent)] text-white'
                      : 'bg-[var(--surface-subtle)] text-[var(--text-muted)] hover:text-[var(--text)]',
                  ].join(' ')}
                >
                  {chip.label}
                </button>
              ))}
            </div>
          </div>

          {/* Helper text for current split mode */}
          <p className="text-xs text-[var(--text-muted)] font-inter">{selectedChip.helper}</p>

          {/* Participant checkboxes — hidden for 'none' */}
          {splitType !== 'none' && (
            <div className="flex flex-col gap-2">
              {members.map((m) => {
                const uid = String(m._id);
                const checked = selectedIds.includes(uid);
                return (
                  <div key={uid} className="flex items-center justify-between gap-2">
                    <label className="flex items-center gap-2 text-sm font-inter text-[var(--text)] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleParticipant(uid)}
                        className="w-4 h-4 accent-[var(--accent)]"
                      />
                      <span>{m.name}</span>
                      {m.isAway && <Badge variant="warning">Away</Badge>}
                    </label>

                    {checked && splitType !== 'equal' && (
                      <input
                        type="number"
                        step={splitType === 'custom' ? '0.01' : '1'}
                        min="0"
                        aria-label={`${m.name} split value`}
                        placeholder={splitType === 'percentage' ? '%' : splitType === 'shares' ? '1' : '0.00'}
                        value={splitInputs[uid] ?? ''}
                        onChange={(e) => setSplitInputs((p) => ({ ...p, [uid]: e.target.value }))}
                        className="w-24 rounded-[8px] border border-[var(--border)] px-2.5 py-1 text-xs font-space-mono bg-[var(--surface)] text-[var(--text)]"
                      />
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* ── Who paid ─────────────────────────────────────────────────────── */}
        {splitType !== 'none' && (
          <div className="p-3 rounded-[10px] border border-[var(--border)] bg-[var(--surface)] flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[var(--text-muted)] uppercase tracking-wider font-inter">Who paid?</span>
              <div className="flex gap-1">
                {[{ id: false, label: 'One person' }, { id: true, label: 'Several / partial' }].map((opt) => (
                  <button
                    key={String(opt.id)}
                    type="button"
                    onClick={() => setMultiPayer(opt.id)}
                    className={[
                      'px-2.5 py-1 rounded-[6px] text-xs font-medium font-inter transition-base',
                      multiPayer === opt.id
                        ? 'bg-[var(--accent)] text-white'
                        : 'bg-[var(--surface-subtle)] text-[var(--text-muted)] hover:text-[var(--text)]',
                    ].join(' ')}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {!multiPayer ? (
              <div className="flex flex-col gap-1">
                <label htmlFor="exp-payer" className="text-xs font-semibold text-[var(--text-muted)] font-inter">
                  Paid by
                </label>
                <select
                  id="exp-payer"
                  value={singlePayerId}
                  onChange={(e) => setSinglePayerId(e.target.value)}
                  className="min-h-[44px] rounded-[8px] border border-[var(--border)] px-3 py-2 text-sm font-inter bg-[var(--surface)] text-[var(--text)]"
                >
                  {members.map((m) => (
                    <option key={m._id} value={m._id}>{m.name}</option>
                  ))}
                </select>
              </div>
            ) : (
              <div className="flex flex-col gap-2">
                {/* Payer rows */}
                {payerRows.map((row, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <select
                      aria-label={`Payer ${idx + 1}`}
                      value={row.userId}
                      onChange={(e) => updatePayerRow(idx, 'userId', e.target.value)}
                      className="flex-1 min-h-[36px] rounded-[8px] border border-[var(--border)] px-2 py-1 text-sm font-inter bg-[var(--surface)] text-[var(--text)]"
                    >
                      {members.map((m) => (
                        <option key={m._id} value={m._id}>{m.name}</option>
                      ))}
                    </select>
                    <input
                      type="number"
                      min="0.01"
                      step="0.01"
                      aria-label={`Amount for payer ${idx + 1}`}
                      placeholder="0.00"
                      value={row.amountMajor}
                      onChange={(e) => updatePayerRow(idx, 'amountMajor', e.target.value)}
                      className="w-28 rounded-[8px] border border-[var(--border)] px-2.5 py-1.5 text-sm font-space-mono bg-[var(--surface)] text-[var(--text)]"
                    />
                    {payerRows.length > 1 && (
                      <IconButton label={`Remove payer ${idx + 1}`} size="sm" variant="danger" onClick={() => removePayerRow(idx)}>
                        <Trash2 className="w-3.5 h-3.5" />
                      </IconButton>
                    )}
                  </div>
                ))}

                {/* Live summary */}
                <div className="flex items-center justify-between pt-1 text-xs font-space-mono">
                  <span className="text-[var(--text-muted)]">
                    Paid {formatMoney(payerRowsTotalMinor, baseCurrency)} of {formatMoney(convertedBaseMinor, baseCurrency)}
                    {remaining > 0 && (
                      <span className="text-[var(--warning)] ml-2">· {formatMoney(remaining, baseCurrency)} remaining</span>
                    )}
                    {remaining < 0 && (
                      <span className="text-[var(--danger)] ml-2">· {formatMoney(-remaining, baseCurrency)} over</span>
                    )}
                  </span>
                </div>

                {/* Quick actions */}
                <div className="flex flex-wrap gap-2 pt-1">
                  <Button type="button" variant="ghost" size="sm" onClick={addPayerRow}>
                    <Plus className="w-3.5 h-3.5" /> Add payer
                  </Button>
                  <Button type="button" variant="ghost" size="sm" onClick={handleSplitEquallyAmongPayers}>
                    Split equally
                  </Button>
                  {remaining > 0 && (
                    <Button type="button" variant="ghost" size="sm" onClick={handleFillRemaining}>
                      Fill remaining
                    </Button>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* ── Receipts ─────────────────────────────────────────────────────── */}
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[var(--text-muted)] font-inter">
              Receipts (images or PDF, max 5 MB)
            </span>
            <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent)] cursor-pointer hover:underline">
              <UploadCloud className="w-4 h-4" aria-hidden="true" />
              {uploading ? 'Uploading…' : 'Attach receipt'}
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif,application/pdf"
                onChange={handleFileUpload}
                disabled={uploading}
                className="sr-only"
              />
            </label>
          </div>
          {receipts.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {receipts.map((r) => (
                <span
                  key={r._id}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-inter bg-[var(--surface-subtle)] border border-[var(--border)] text-[var(--text)]"
                >
                  <Paperclip className="w-3 h-3" aria-hidden="true" />
                  <span className="truncate max-w-[140px]">{r.originalName}</span>
                  <IconButton
                    label="Remove attachment"
                    size="sm"
                    onClick={() => setReceipts((prev) => prev.filter((x) => x._id !== r._id))}
                    className="!w-5 !h-5 !min-h-0 !min-w-0"
                  >
                    <X className="w-3 h-3" />
                  </IconButton>
                </span>
              ))}
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2 pt-2 border-t border-[var(--border)]">
          <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" loading={saving}>
            {isEdit ? 'Save changes' : 'Save expense'}
          </Button>
        </div>
      </form>
    </Modal>
  );
};

export default ExpenseFormModal;
