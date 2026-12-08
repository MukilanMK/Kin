import React, { useState } from 'react';
import { Plus, Trash2, CheckCircle2 } from 'lucide-react';
import api from '../../api';
import { useCurrency } from '../../context/CurrencyContext';
import { fromMinor, toMinor } from '../../utils/money';
import { dedupeCategories, DEFAULT_CATEGORIES } from '../../utils/categories';
import {
  Card, SectionLabel, Button, Input, Badge, IconButton, Modal, EmptyState, FormMessage, useToast,
} from '../ui/index.js';

const RecurringBillsSection = ({
  houseId,
  baseCurrency = 'INR',
  bills = [],
  categories: categoriesProp = DEFAULT_CATEGORIES,
  canManage = true,
  onChanged,
}) => {
  const { formatMinor } = useCurrency();
  const toast = useToast();

  const [showAdd, setShowAdd] = useState(false);
  const [name, setName] = useState('');
  const [amountMajor, setAmountMajor] = useState('');
  const [isVariable, setIsVariable] = useState(false);
  const [frequency, setFrequency] = useState('monthly');
  const [category, setCategory] = useState('utilities');
  const [showCustomCat, setShowCustomCat] = useState(false);
  const [customCatInput, setCustomCatInput] = useState('');
  const [nextDueDate, setNextDueDate] = useState(new Date().toISOString().slice(0, 10));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const dedupedCats = dedupeCategories(categoriesProp);

  // Pay modal state
  const [payTarget, setPayTarget] = useState(null); // { bill, instance }
  const [payAmountMajor, setPayAmountMajor] = useState('');
  const [createExpense, setCreateExpense] = useState(true);

  const handleCreate = async (e) => {
    e.preventDefault();
    setError('');
    setSaving(true);
    const finalCategory = (showCustomCat && customCatInput.trim())
      ? customCatInput.trim().toLowerCase()
      : category;
    try {
      await api.post(`/houses/${houseId}/bills`, {
        name: name.trim(),
        isVariable,
        amountMinor: isVariable ? 0 : toMinor(Number(amountMajor || 0), baseCurrency),
        currency: baseCurrency,
        category: finalCategory,
        frequency,
        nextDueDate,
      });
      toast.push('Recurring bill added', 'success');
      setShowAdd(false);
      setName('');
      setAmountMajor('');
      setShowCustomCat(false);
      setCustomCatInput('');
      setCategory('utilities');
      onChanged?.();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to add recurring bill');
    } finally {
      setSaving(false);
    }
  };

  const handlePaySubmit = async (e) => {
    e.preventDefault();
    if (!payTarget) return;
    setSaving(true);
    try {
      const { bill, instance } = payTarget;
      await api.post(`/houses/${houseId}/bills/${bill._id}/instances/${instance._id}/pay`, {
        amountMinor: toMinor(Number(payAmountMajor), bill.currency || baseCurrency),
        createExpense,
      });
      toast.push(createExpense ? 'Bill paid & added to expenses' : 'Bill marked as paid', 'success');
      setPayTarget(null);
      onChanged?.();
    } catch (err) {
      toast.push(err.response?.data?.message || 'Could not mark bill paid', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (billId) => {
    try {
      await api.delete(`/houses/${houseId}/bills/${billId}`);
      toast.push('Recurring bill removed', 'info');
      onChanged?.();
    } catch (err) {
      toast.push(err.response?.data?.message || 'Could not remove bill', 'error');
    }
  };

  return (
    <section aria-labelledby="recurring-bills-heading" className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <SectionLabel id="recurring-bills-heading">Recurring Bills</SectionLabel>
        {canManage && (
          <Button variant={showAdd ? 'ghost' : 'primary'} size="sm" onClick={() => setShowAdd((v) => !v)}>
            {showAdd ? 'Cancel' : <><Plus className="w-4 h-4" aria-hidden="true" /> Add Bill</>}
          </Button>
        )}
      </div>

      {showAdd && (
        <Card>
          <form onSubmit={handleCreate} className="flex flex-col gap-3" noValidate>
            {error && <FormMessage kind="error">{error}</FormMessage>}
            <Input label="Bill name" placeholder="e.g. Internet / Rent" value={name} onChange={(e) => setName(e.target.value)} required />
            <div className="grid sm:grid-cols-3 gap-3">
              <Input
                label={`Amount (${baseCurrency})`}
                type="number"
                step="0.01"
                min="0"
                disabled={isVariable}
                value={amountMajor}
                onChange={(e) => setAmountMajor(e.target.value)}
                required={!isVariable}
              />
              <div className="flex flex-col gap-1">
                <label htmlFor="bill-freq" className="text-xs font-semibold text-[var(--text-muted)] font-inter">Frequency</label>
                <select
                  id="bill-freq"
                  value={frequency}
                  onChange={(e) => setFrequency(e.target.value)}
                  className="min-h-[44px] rounded-[8px] border border-[var(--border)] px-3 py-2 text-sm font-inter bg-[var(--surface)] text-[var(--text)]"
                >
                  <option value="weekly">Weekly</option>
                  <option value="monthly">Monthly</option>
                  <option value="yearly">Yearly</option>
                </select>
              </div>
              <Input label="Next due date" type="date" value={nextDueDate} onChange={(e) => setNextDueDate(e.target.value)} required />
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="bill-cat" className="text-xs font-semibold text-[var(--text-muted)] font-inter">Category</label>
              <select
                id="bill-cat"
                value={showCustomCat ? '__new__' : category}
                onChange={(e) => {
                  if (e.target.value === '__new__') {
                    setShowCustomCat(true);
                    setCustomCatInput('');
                  } else {
                    setShowCustomCat(false);
                    setCategory(e.target.value);
                  }
                }}
                className="min-h-[44px] rounded-[8px] border border-[var(--border)] px-3 py-2 text-sm font-inter bg-[var(--surface)] text-[var(--text)] capitalize"
              >
                {dedupedCats.map((cat) => (
                  <option key={cat} value={cat}>{cat === 'other' ? 'Other' : cat}</option>
                ))}
                <option value="__new__" className="font-semibold text-[var(--accent)]">+ New category</option>
              </select>
              {showCustomCat && (
                <input
                  type="text"
                  autoFocus
                  placeholder="New category name"
                  value={customCatInput}
                  onChange={(e) => setCustomCatInput(e.target.value)}
                  onBlur={() => {
                    if (!customCatInput.trim()) {
                      setShowCustomCat(false);
                      setCategory('utilities');
                    }
                  }}
                  className="mt-1 rounded-[8px] border border-[var(--accent)] px-3 py-2 text-sm font-inter bg-[var(--surface)] text-[var(--text)] focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
                />
              )}
            </div>
            <label className="flex items-center gap-2 text-sm font-inter text-[var(--text)] cursor-pointer">
              <input
                type="checkbox"
                checked={isVariable}
                onChange={(e) => setIsVariable(e.target.checked)}
                className="w-4 h-4 accent-[var(--accent)]"
              />
              Variable amount (enter amount when paying)
            </label>
            <div className="flex justify-end">
              <Button type="submit" variant="primary" size="sm" loading={saving}>Save Bill</Button>
            </div>
          </form>
        </Card>
      )}

      {bills.length === 0 ? (
        <Card>
          <EmptyState title="No recurring bills yet" description="Add rent, utilities, or internet to get reminders before they are due." />
        </Card>
      ) : (
        <div className="flex flex-col gap-3">
          {bills.map((bill) => {
            const upcoming = (bill.instances || []).filter((i) => i.status === 'upcoming');
            return (
              <Card key={bill._id}>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-base font-semibold text-[var(--text)] font-inter">{bill.name}</h3>
                      <Badge variant="neutral">{bill.frequency}</Badge>
                      {bill.isVariable ? (
                        <Badge variant="warning">variable</Badge>
                      ) : (
                        <span className="text-sm font-bold font-space-mono text-[var(--accent)]">
                          {formatMinor(bill.amountMinor, bill.currency || baseCurrency)}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[var(--text-muted)] font-space-mono mt-1">
                      Next cycle: {new Date(bill.nextDueDate).toLocaleDateString()}
                    </p>
                  </div>
                  {canManage && (
                    <IconButton label={`Delete ${bill.name}`} variant="danger" size="sm" onClick={() => handleDelete(bill._id)}>
                      <Trash2 className="w-4 h-4" />
                    </IconButton>
                  )}
                </div>

                {upcoming.length > 0 && (
                  <div className="mt-3 pt-3 border-t border-[var(--border)] flex flex-col gap-2">
                    {upcoming.map((inst) => (
                      <div key={inst._id} className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-space-mono text-[var(--text)]">
                          Due {new Date(inst.dueDate).toLocaleDateString()}
                        </span>
                        {canManage && (
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => {
                              setPayTarget({ bill, instance: inst });
                              setPayAmountMajor(
                                inst.amountMinor
                                  ? String(fromMinor(inst.amountMinor, bill.currency || baseCurrency))
                                  : ''
                              );
                            }}
                            className="!min-h-[32px] text-xs"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" /> Mark Paid
                          </Button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}

      {payTarget && (
        <Modal title={`Pay ${payTarget.bill.name}`} onClose={() => setPayTarget(null)} size="sm">
          <form onSubmit={handlePaySubmit} className="flex flex-col gap-4">
            <Input
              label={`Amount (${payTarget.bill.currency || baseCurrency})`}
              type="number"
              step="0.01"
              min="0.01"
              value={payAmountMajor}
              onChange={(e) => setPayAmountMajor(e.target.value)}
              required
            />
            <label className="flex items-center gap-2 text-sm font-inter text-[var(--text)] cursor-pointer">
              <input
                type="checkbox"
                checked={createExpense}
                onChange={(e) => setCreateExpense(e.target.checked)}
                className="w-4 h-4 accent-[var(--accent)]"
              />
              Also add matching expense to ledger
            </label>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={() => setPayTarget(null)}>Cancel</Button>
              <Button type="submit" variant="primary" loading={saving}>Confirm Payment</Button>
            </div>
          </form>
        </Modal>
      )}
    </section>
  );
};

export default RecurringBillsSection;
