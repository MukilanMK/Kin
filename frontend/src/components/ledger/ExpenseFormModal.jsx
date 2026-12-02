import React, { useState, useEffect } from 'react';
import { UploadCloud, X, Paperclip } from 'lucide-react';
import api from '../../api';
import { useCurrency } from '../../context/CurrencyContext';
import { getRateBetween, toMinor, fromMinor, convertMinor, formatMoney } from '../../utils/money';
import CurrencySelector from '../CurrencySelector';
import {
  Modal, Button, Input, Badge, FormMessage, IconButton, useToast,
} from '../ui/index.js';

const ExpenseFormModal = ({
  houseId,
  baseCurrency = 'INR',
  members = [],
  categories = ['rent', 'groceries', 'utilities', 'maintenance', 'other'],
  currentUserId,
  initialExpense = null,
  onSaved,
  onClose,
}) => {
  const toast = useToast();
  const { rates } = useCurrency();
  const isEdit = Boolean(initialExpense);

  const [title, setTitle] = useState(initialExpense?.title || '');
  const [currency, setCurrency] = useState(initialExpense?.currency || baseCurrency);
  const [amountMajor, setAmountMajor] = useState(() => {
    if (!initialExpense) return '';
    const cur = initialExpense.currency || baseCurrency;
    const min = initialExpense.amountMinor ?? toMinor(initialExpense.amount || 0, cur);
    return String(fromMinor(min, cur));
  });
  const [fxRate, setFxRate] = useState(() => String(initialExpense?.fxRate || 1));
  const [paidBy, setPaidBy] = useState(
    String(initialExpense?.paidBy?._id || initialExpense?.paidBy || currentUserId || members[0]?._id || '')
  );
  const [category, setCategory] = useState(initialExpense?.category || categories[0] || 'other');
  const [date, setDate] = useState(() => {
    if (initialExpense?.date) return new Date(initialExpense.date).toISOString().slice(0, 10);
    return new Date().toISOString().slice(0, 10);
  });
  const [splitType, setSplitType] = useState(initialExpense?.splitType || 'equal');

  // Participant state keyed by userId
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

  const [receipts, setReceipts] = useState(initialExpense?.receipts || []);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  // Auto-update FX rate when currency changes (unless editing same currency)
  useEffect(() => {
    if (currency === baseCurrency) {
      setFxRate('1');
      return;
    }
    if (isEdit && currency === initialExpense?.currency && initialExpense?.fxRate) {
      return;
    }
    const autoRate = getRateBetween(rates, currency, baseCurrency);
    if (autoRate) {
      setFxRate(autoRate.toFixed(4));
    }
  }, [currency, baseCurrency, rates, isEdit, initialExpense]);

  const enteredMinor = Number(amountMajor) > 0 ? toMinor(Number(amountMajor), currency) : 0;
  const parsedRate = Number(fxRate) > 0 ? Number(fxRate) : 1;
  const convertedBaseMinor = currency === baseCurrency
    ? enteredMinor
    : convertMinor(enteredMinor, currency, baseCurrency, parsedRate);

  const toggleParticipant = (uid) => {
    setSelectedIds((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    );
  };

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

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!title.trim() || enteredMinor <= 0) {
      return setError('Enter a description and a positive amount.');
    }
    if (selectedIds.length === 0) {
      return setError('Select at least one participant.');
    }

    const participants = selectedIds.map((uid) => {
      const rawVal = Number(splitInputs[uid] ?? (splitType === 'shares' ? 1 : 0));
      if (splitType === 'percentage') return { userId: uid, percentage: rawVal };
      if (splitType === 'shares') return { userId: uid, shares: rawVal || 1 };
      if (splitType === 'custom') return { userId: uid, amountMinor: toMinor(rawVal, baseCurrency) };
      return { userId: uid };
    });

    const payload = {
      title: title.trim(),
      amountMinor: enteredMinor,
      currency,
      fxRate: parsedRate,
      paidBy,
      category,
      date,
      splitType,
      participants,
      receipts: receipts.map((r) => r._id),
    };

    setSaving(true);
    try {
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

  return (
    <Modal title={isEdit ? 'Edit Expense' : 'Add Expense'} onClose={onClose} size="lg">
      <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
        {error && <FormMessage kind="error">{error}</FormMessage>}

        <Input
          label="Description"
          placeholder="e.g. Electricity bill"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          required
        />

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
          <CurrencySelector
            label="Currency"
            value={currency}
            onChange={setCurrency}
            id="expense-currency"
          />
        </div>

        {/* Live multi-currency conversion & optional FX override */}
        {currency !== baseCurrency && (
          <div className="p-3 rounded-[8px] bg-[var(--surface-subtle)] border border-[var(--border)] flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div>
              <p className="text-xs text-[var(--text-muted)] font-inter">
                Converted to house base ({baseCurrency})
              </p>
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

        <div className="grid sm:grid-cols-3 gap-3">
          <div className="flex flex-col gap-1">
            <label htmlFor="exp-payer" className="text-xs font-semibold text-[var(--text-muted)] font-inter">
              Paid by
            </label>
            <select
              id="exp-payer"
              value={paidBy}
              onChange={(e) => setPaidBy(e.target.value)}
              className="min-h-[44px] rounded-[8px] border border-[var(--border)] px-3 py-2 text-sm font-inter bg-[var(--surface)] text-[var(--text)]"
            >
              {members.map((m) => (
                <option key={m._id} value={m._id}>{m.name}</option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="exp-cat" className="text-xs font-semibold text-[var(--text-muted)] font-inter">
              Category
            </label>
            <select
              id="exp-cat"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="min-h-[44px] rounded-[8px] border border-[var(--border)] px-3 py-2 text-sm font-inter bg-[var(--surface)] text-[var(--text)] capitalize"
            >
              {categories.map((cat) => (
                <option key={cat} value={cat}>{cat}</option>
              ))}
            </select>
          </div>

          <Input label="Date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </div>

        {/* Split builder */}
        <div className="p-3 rounded-[10px] border border-[var(--border)] bg-[var(--surface)] flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[var(--text-muted)] uppercase tracking-wider font-inter">
              Split
            </span>
            <div className="flex flex-wrap gap-1">
              {['equal', 'percentage', 'custom', 'shares'].map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setSplitType(mode)}
                  className={[
                    'px-2.5 py-1 rounded-[6px] text-xs font-medium font-inter capitalize transition-base',
                    splitType === mode
                      ? 'bg-[var(--accent)] text-white'
                      : 'bg-[var(--surface-subtle)] text-[var(--text-muted)] hover:text-[var(--text)]',
                  ].join(' ')}
                >
                  {mode}
                </button>
              ))}
            </div>
          </div>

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
        </div>

        {/* Receipt attachments */}
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[var(--text-muted)] font-inter">
              Receipts (images or PDF, max 5 MB)
            </span>
            <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent)] cursor-pointer hover:underline">
              <UploadCloud className="w-4 h-4" aria-hidden="true" />
              {uploading ? 'Uploading...' : 'Attach receipt'}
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
