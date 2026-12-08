import React, { useState } from 'react';
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid,
} from 'recharts';
import { Download, Trash2, Plus } from 'lucide-react';
import api from '../../api';
import { useCurrency } from '../../context/CurrencyContext';
import { toMinor, fromMinor } from '../../utils/money';
import { dedupeCategories, DEFAULT_CATEGORIES } from '../../utils/categories';
import {
  Card, SectionLabel, Button, Input, Badge, IconButton, EmptyState, useToast,
} from '../ui/index.js';

const BudgetsAndReportsSection = ({
  houseId,
  month,
  onMonthChange,
  budgetsData,
  summaryData,
  canManage = true,
  onChanged,
}) => {
  const { formatMinor } = useCurrency();
  const toast = useToast();

  const [category, setCategory] = useState('__overall__');
  const [limitMajor, setLimitMajor] = useState('');
  const [newCategory, setNewCategory] = useState('');
  const [saving, setSaving] = useState(false);

  const baseCurrency = budgetsData?.baseCurrency || summaryData?.baseCurrency || 'INR';
  const categories = dedupeCategories(budgetsData?.expenseCategories || DEFAULT_CATEGORIES);
  const budgets = budgetsData?.budgets || [];

  const handleSaveBudget = async (e) => {
    e.preventDefault();
    const limitMinor = toMinor(Number(limitMajor), baseCurrency);
    if (limitMinor <= 0) return;
    setSaving(true);
    try {
      await api.put(`/houses/${houseId}/budgets`, { category, limitMinor });
      toast.push('Budget saved', 'success');
      setLimitMajor('');
      onChanged?.();
    } catch (err) {
      toast.push(err.response?.data?.message || 'Could not save budget', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteBudget = async (budgetId) => {
    try {
      await api.delete(`/houses/${houseId}/budgets/${budgetId}`);
      toast.push('Budget removed', 'info');
      onChanged?.();
    } catch {
      toast.push('Could not remove budget', 'error');
    }
  };

  const handleAddCategory = async (e) => {
    e.preventDefault();
    const clean = newCategory.trim().toLowerCase();
    if (!clean) return;
    try {
      await api.post(`/houses/${houseId}/categories`, { name: clean });
      setNewCategory('');
      toast.push(`Added category "${clean}"`, 'success');
      onChanged?.();
    } catch (err) {
      toast.push(err.response?.data?.message || 'Could not add category', 'error');
    }
  };

  const handleExport = async (format) => {
    try {
      const res = await api.get(`/houses/${houseId}/ledger/export`, {
        params: { format, month },
        responseType: 'blob',
      });
      const url = URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = `kin-ledger-${month}.${format}`;
      a.click();
      URL.revokeObjectURL(url);
      toast.push(`Exported ${format.toUpperCase()}`, 'success');
    } catch {
      toast.push('Export failed', 'error');
    }
  };

  const categoryChartData = (summaryData?.byCategory || []).map((c) => ({
    name: c.category,
    amount: fromMinor(c.amountMinor, baseCurrency),
  }));

  const trendChartData = (summaryData?.monthlyTrend || []).map((m) => ({
    month: m.month,
    amount: fromMinor(m.totalMinor, baseCurrency),
  }));

  return (
    <div className="flex flex-col gap-6">
      {/* Month picker + Exports */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="w-44">
          <Input
            label="Report month"
            type="month"
            value={month}
            onChange={(e) => onMonthChange?.(e.target.value)}
          />
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" size="sm" onClick={() => handleExport('csv')}>
            <Download className="w-4 h-4" aria-hidden="true" /> Export CSV
          </Button>
          <Button variant="secondary" size="sm" onClick={() => handleExport('pdf')}>
            <Download className="w-4 h-4" aria-hidden="true" /> Export PDF
          </Button>
        </div>
      </div>

      {/* Monthly Report Summary */}
      {summaryData && (
        <div className="grid sm:grid-cols-3 gap-4">
          <Card>
            <p className="text-xs text-[var(--text-muted)] font-inter">Month total ({baseCurrency})</p>
            <p className="text-xl font-bold font-space-mono text-[var(--text)] mt-1">
              {formatMinor(summaryData.totalMinor, baseCurrency)}
            </p>
          </Card>
          <Card>
            <p className="text-xs text-[var(--text-muted)] font-inter">Top category</p>
            <p className="text-base font-semibold font-inter text-[var(--text)] capitalize mt-1">
              {summaryData.topCategory?.category || '—'}
            </p>
            {summaryData.topCategory && (
              <p className="text-xs font-space-mono text-[var(--text-muted)]">
                {formatMinor(summaryData.topCategory.amountMinor, baseCurrency)}
              </p>
            )}
          </Card>
          <Card>
            <p className="text-xs text-[var(--text-muted)] font-inter">Who paid the most</p>
            <p className="text-base font-semibold font-inter text-[var(--text)] mt-1">
              {summaryData.topPayer?.name || '—'}
            </p>
            {summaryData.topPayer && (
              <p className="text-xs font-space-mono text-[var(--text-muted)]">
                {formatMinor(summaryData.topPayer.totalMinor, baseCurrency)}
              </p>
            )}
          </Card>
        </div>
      )}

      {/* Charts */}
      <div className="grid md:grid-cols-2 gap-4">
        <Card>
          <SectionLabel className="mb-3">Spending by Category ({baseCurrency})</SectionLabel>
          {categoryChartData.length === 0 ? (
            <EmptyState title="No expenses this month" description="Add expenses to see category charts." />
          ) : (
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={categoryChartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: 'var(--text-muted)' }} />
                  <YAxis tick={{ fontSize: 11, fill: 'var(--text-muted)' }} />
                  <Tooltip />
                  <Bar dataKey="amount" fill="var(--accent)" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>

        <Card>
          <SectionLabel className="mb-3">6-Month Trend ({baseCurrency})</SectionLabel>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={trendChartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis dataKey="month" tick={{ fontSize: 11, fill: 'var(--text-muted)' }} />
                <YAxis tick={{ fontSize: 11, fill: 'var(--text-muted)' }} />
                <Tooltip />
                <Bar dataKey="amount" fill="var(--success)" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      {/* Budgets */}
      <Card>
        <SectionLabel className="mb-3">Monthly Budgets</SectionLabel>
        {budgets.length === 0 ? (
          <p className="text-sm text-[var(--text-muted)] font-inter italic mb-4">No monthly budgets configured yet.</p>
        ) : (
          <div className="flex flex-col gap-3 mb-5">
            {budgets.map((b) => {
              const barColor = b.pct >= 100
                ? 'bg-[var(--danger)]'
                : b.pct >= 80
                  ? 'bg-[var(--warning)]'
                  : 'bg-[var(--success)]';
              return (
                <div key={b._id} className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-[var(--text)] font-inter capitalize">
                        {b.category === '__overall__' ? 'Overall House Budget' : b.category}
                      </span>
                      <Badge variant={b.pct >= 100 ? 'danger' : b.pct >= 80 ? 'warning' : 'neutral'}>
                        {b.pct}%
                      </Badge>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-space-mono text-[var(--text)]">
                        {formatMinor(b.spentMinor, baseCurrency)} / {formatMinor(b.limitMinor, baseCurrency)}
                      </span>
                      {canManage && (
                        <IconButton label="Delete budget" variant="danger" size="sm" onClick={() => handleDeleteBudget(b._id)}>
                          <Trash2 className="w-3.5 h-3.5" />
                        </IconButton>
                      )}
                    </div>
                  </div>
                  <div className="h-2 w-full rounded-full bg-[var(--surface-subtle)] overflow-hidden">
                    <div className={`h-full rounded-full ${barColor}`} style={{ width: `${Math.min(100, b.pct)}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {canManage && (
          <div className="pt-4 border-t border-[var(--border)] flex flex-col gap-4">
            <form onSubmit={handleSaveBudget} className="flex flex-wrap items-end gap-3">
              <div className="flex flex-col gap-1">
                <label htmlFor="budget-cat" className="text-xs font-semibold text-[var(--text-muted)] font-inter">Budget scope</label>
                <select
                  id="budget-cat"
                  value={category}
                  onChange={(e) => {
                    if (e.target.value === '__new__') {
                      document.getElementById('budget-new-cat-input')?.focus();
                    } else {
                      setCategory(e.target.value);
                    }
                  }}
                  className="min-h-[44px] rounded-[8px] border border-[var(--border)] px-3 py-2 text-sm font-inter bg-[var(--surface)] text-[var(--text)] capitalize"
                >
                  <option value="__overall__">Overall Monthly</option>
                  {categories.map((c) => <option key={c} value={c}>{c === 'other' ? 'Other' : c}</option>)}
                  <option value="__new__" className="font-semibold text-[var(--accent)]">+ New category</option>
                </select>
              </div>
              <div className="w-40">
                <Input
                  label={`Limit (${baseCurrency})`}
                  type="number"
                  step="0.01"
                  min="1"
                  value={limitMajor}
                  onChange={(e) => setLimitMajor(e.target.value)}
                  required
                />
              </div>
              <Button type="submit" variant="primary" size="md" loading={saving}>Save Budget</Button>
            </form>

            <form onSubmit={handleAddCategory} className="flex flex-wrap items-end gap-2">
              <div className="w-48">
                <Input
                  id="budget-new-cat-input"
                  label="Add custom category"
                  placeholder="e.g. pets"
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value)}
                />
              </div>
              <Button type="submit" variant="secondary" size="md">
                <Plus className="w-4 h-4" aria-hidden="true" /> Add Category
              </Button>
            </form>
          </div>
        )}
      </Card>
    </div>
  );
};

export default BudgetsAndReportsSection;
