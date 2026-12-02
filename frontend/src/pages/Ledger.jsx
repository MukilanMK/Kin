import React, { useState, useEffect, useContext } from 'react';
import { Plus, Trash2, TrendingUp, TrendingDown, Minus } from 'lucide-react';
import api from '../api';
import { AuthContext } from '../context/AuthContext';
import {
  PageContainer, Card, SectionLabel, Button, Input,
  EmptyState, Skeleton, IconButton,
} from '../components/ui/index.js';

const DEFAULT_CATEGORIES = ['rent', 'groceries', 'utilities', 'maintenance', 'other'];

const Ledger = () => {
  const { user }  = useContext(AuthContext);
  const [house, setHouse]       = useState(null);
  const [showForm, setShowForm] = useState(false);
  const [formData, setFormData] = useState({
    title: '', amount: '', category: 'other', customCategory: '', date: '',
  });
  const [billForm, setBillForm] = useState({ title: '', dueDate: '' });
  const [showBillForm, setShowBillForm] = useState(false);

  useEffect(() => {
    if (user?.houseId) {
      api.get(`/house/${user.houseId}`).then((res) => setHouse(res.data)).catch(console.error);
    }
  }, [user]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      const payload = { ...formData };
      if (payload.category === 'custom') {
        payload.category = payload.customCategory.trim().toLowerCase() || 'other';
      }
      delete payload.customCategory;
      const res = await api.post(`/house/${user.houseId}/expenses`, payload);
      setHouse((h) => ({ ...h, expenses: [...h.expenses, res.data] }));
      setShowForm(false);
      setFormData({ title: '', amount: '', category: 'other', customCategory: '', date: '' });
    } catch (err) { console.error(err); }
  };

  const handleAddBill = async (e) => {
    e.preventDefault();
    try {
      const res = await api.post(`/house/${user.houseId}/recurring-bills`, billForm);
      setHouse(res.data); setBillForm({ title: '', dueDate: '' }); setShowBillForm(false);
    } catch (err) { console.error(err); }
  };

  const handleDeleteBill = async (billId) => {
    try {
      const res = await api.delete(`/house/${user.houseId}/recurring-bills/${billId}`);
      setHouse(res.data);
    } catch (err) { console.error(err); }
  };

  if (!house) {
    return (
      <PageContainer>
        <div className="flex flex-col gap-4">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-64 w-full" />
        </div>
      </PageContainer>
    );
  }

  /* ── Stats ────────────────────────────────────────────────────────────── */
  const now          = new Date();
  const thisMonth    = now.getMonth();
  const thisYear     = now.getFullYear();
  const lastMonth    = thisMonth === 0 ? 11 : thisMonth - 1;
  const lastMonthYear = thisMonth === 0 ? thisYear - 1 : thisYear;

  const thisMonthExp = house.expenses.filter((e) => {
    const d = new Date(e.date || e.createdAt);
    return d.getMonth() === thisMonth && d.getFullYear() === thisYear;
  });
  const lastMonthExp = house.expenses.filter((e) => {
    const d = new Date(e.date || e.createdAt);
    return d.getMonth() === lastMonth && d.getFullYear() === lastMonthYear;
  });

  const thisTotal = thisMonthExp.reduce((s, e) => s + e.amount, 0);
  const lastTotal = lastMonthExp.reduce((s, e) => s + e.amount, 0);

  let deltaPct = 0;
  if (lastTotal > 0) deltaPct = ((thisTotal - lastTotal) / lastTotal) * 100;
  else if (lastTotal === 0 && thisTotal > 0) deltaPct = 100;

  const totalExpenses = house.expenses.reduce((s, e) => s + e.amount, 0);

  /* ── Category breakdown ────────────────────────────────────────────── */
  const catTotals = {};
  thisMonthExp.forEach((e) => {
    const cat = e.category || 'other';
    catTotals[cat] = (catTotals[cat] || 0) + e.amount;
  });
  const maxCat = Math.max(0, ...Object.values(catTotals));
  const sortedCats = Object.keys(catTotals).sort((a, b) => catTotals[b] - catTotals[a]);

  /* ── Dynamic categories for dropdown ──────────────────────────────── */
  const uniqueCats = Array.from(new Set(house.expenses.map((e) => (e.category || 'other').toLowerCase())));
  const allCats    = Array.from(new Set([...DEFAULT_CATEGORIES, ...uniqueCats]));

  const TrendIcon = deltaPct > 0 ? TrendingUp : deltaPct < 0 ? TrendingDown : Minus;
  const trendColor = deltaPct > 0 ? 'text-[var(--danger)]' : deltaPct < 0 ? 'text-[var(--success)]' : 'text-[var(--text-muted)]';

  return (
    <PageContainer>
      <div className="flex flex-col gap-8">

        {/* ── Header ───────────────────────────────────────────────────── */}
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-semibold text-[var(--text)] font-inter">Ledger</h1>
          <Button
            variant={showForm ? 'ghost' : 'primary'}
            size="sm"
            onClick={() => setShowForm((v) => !v)}
          >
            {showForm ? 'Cancel' : <><Plus className="w-4 h-4" /> Add Expense</>}
          </Button>
        </div>

        {/* ── This month summary ───────────────────────────────────────── */}
        <div className="grid grid-cols-2 gap-4">
          <Card>
            <p className="text-xs text-[var(--text-muted)] font-inter mb-1">This month</p>
            <p className="text-2xl font-bold text-[var(--text)] font-space-mono">
              ₹{thisTotal.toLocaleString()}
            </p>
            {deltaPct !== 0 && (
              <div className={`flex items-center gap-1 mt-1 text-xs font-inter ${trendColor}`}>
                <TrendIcon className="w-3.5 h-3.5" />
                {Math.abs(deltaPct).toFixed(0)}% vs last month
              </div>
            )}
          </Card>
          <Card>
            <p className="text-xs text-[var(--text-muted)] font-inter mb-1">All time</p>
            <p className="text-2xl font-bold text-[var(--text)] font-space-mono">
              ₹{totalExpenses.toLocaleString()}
            </p>
            <p className="text-xs text-[var(--text-muted)] font-inter mt-1">
              {house.expenses.length} expense{house.expenses.length !== 1 ? 's' : ''}
            </p>
          </Card>
        </div>

        {/* ── Add expense form ─────────────────────────────────────────── */}
        {showForm && (
          <Card>
            <p className="text-sm font-semibold text-[var(--text)] font-inter mb-4">New Expense</p>
            <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
              <Input label="Description" type="text" placeholder="e.g. Electricity bill" value={formData.title} onChange={(e) => setFormData({ ...formData, title: e.target.value })} required />
              <div className="grid grid-cols-2 gap-4">
                <Input label="Amount (₹)" type="number" step="0.01" min="0" placeholder="0.00" value={formData.amount} onChange={(e) => setFormData({ ...formData, amount: e.target.value })} required />
                <Input label="Date" type="date" value={formData.date} onChange={(e) => setFormData({ ...formData, date: e.target.value })} />
              </div>
              <div className="flex flex-col gap-1">
                <label className="text-sm font-semibold text-[var(--text)] font-inter">Category</label>
                <select
                  value={formData.category}
                  onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                  className="rounded-[8px] border border-[var(--border)] px-3 py-2 text-sm font-inter bg-[var(--surface)] text-[var(--text)] focus-visible:outline-2 focus-visible:outline-[var(--accent)] transition-base"
                >
                  {allCats.map((cat) => <option key={cat} value={cat}>{cat}</option>)}
                  <option value="custom">+ Add custom category</option>
                </select>
              </div>
              {formData.category === 'custom' && (
                <Input label="Custom category" type="text" placeholder="Category name" value={formData.customCategory} onChange={(e) => setFormData({ ...formData, customCategory: e.target.value })} required />
              )}
              <div className="flex justify-end gap-2 pt-1">
                <Button type="button" variant="ghost" size="sm" onClick={() => setShowForm(false)}>Cancel</Button>
                <Button type="submit" variant="primary" size="sm">Save</Button>
              </div>
            </form>
          </Card>
        )}

        {/* ── Expense history ──────────────────────────────────────────── */}
        <section aria-labelledby="history-heading">
          <SectionLabel id="history-heading" className="mb-3">Expense History</SectionLabel>
          <Card noPadding>
            {house.expenses.length === 0 ? (
              <EmptyState title="No expenses yet" body="Add your first expense to start tracking." />
            ) : (
              <>
                {/* Table header */}
                <div className="grid grid-cols-[1fr_auto] px-4 py-2 border-b border-[var(--border)] text-xs font-semibold text-[var(--text-muted)] font-inter uppercase tracking-wider">
                  <span>Description</span>
                  <span>Amount</span>
                </div>
                <ul className="divide-y divide-[var(--border)]">
                  {[...house.expenses].reverse().map((exp) => (
                    <li key={exp._id} className="grid grid-cols-[1fr_auto] items-center px-4 py-3 hover:bg-[var(--surface-subtle)] transition-base">
                      <div>
                        <p className="text-sm font-inter text-[var(--text)]">{exp.title}</p>
                        <p className="text-xs text-[var(--text-muted)] font-space-mono mt-0.5">
                          {new Date(exp.date || exp.createdAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}
                          {exp.category && <span className="ml-2 opacity-70">{exp.category}</span>}
                        </p>
                      </div>
                      <span className="text-sm font-bold text-[var(--text)] font-space-mono">
                        ₹{exp.amount.toFixed(2)}
                      </span>
                    </li>
                  ))}
                </ul>
                {/* Total row */}
                <div className="flex justify-between items-center px-4 py-3 border-t border-[var(--border)] bg-[var(--surface-subtle)]">
                  <span className="text-sm font-semibold text-[var(--text)] font-inter">Total</span>
                  <span className="text-base font-bold text-[var(--text)] font-space-mono">
                    ₹{totalExpenses.toFixed(2)}
                  </span>
                </div>
              </>
            )}
          </Card>
        </section>

        {/* ── Category breakdown ───────────────────────────────────────── */}
        {sortedCats.length > 0 && (
          <section aria-labelledby="cats-heading">
            <SectionLabel id="cats-heading" className="mb-3">This month by category</SectionLabel>
            <Card>
              <div className="flex flex-col gap-3">
                {sortedCats.map((cat) => {
                  const amount   = catTotals[cat];
                  const widthPct = maxCat > 0 ? (amount / maxCat) * 100 : 0;
                  return (
                    <div key={cat} className="flex items-center gap-3">
                      <span className="text-sm font-inter text-[var(--text)] w-24 shrink-0 capitalize">{cat}</span>
                      <div className="flex-1 h-2 rounded-full bg-[var(--surface-subtle)] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[var(--accent)] transition-all duration-500"
                          style={{ width: `${widthPct}%` }}
                        />
                      </div>
                      <span className="text-sm font-bold text-[var(--text)] font-space-mono w-20 text-right shrink-0">
                        ₹{amount.toLocaleString()}
                      </span>
                    </div>
                  );
                })}
              </div>
            </Card>
          </section>
        )}

        {/* ── Recurring bills ──────────────────────────────────────────── */}
        <section aria-labelledby="bills-heading">
          <div className="flex items-center justify-between mb-3">
            <SectionLabel id="bills-heading">Recurring Bills</SectionLabel>
            <Button variant={showBillForm ? 'ghost' : 'primary'} size="sm" onClick={() => setShowBillForm((v) => !v)}>
              {showBillForm ? 'Cancel' : <><Plus className="w-4 h-4" /> Add Bill</>}
            </Button>
          </div>

          {/* Add bill form */}
          {showBillForm && (
            <Card className="mb-4 max-w-sm">
              <form onSubmit={handleAddBill} className="flex flex-col gap-4" noValidate>
                <Input
                  label="Bill name"
                  type="text"
                  placeholder="e.g. WiFi"
                  value={billForm.title}
                  onChange={(e) => setBillForm({ ...billForm, title: e.target.value })}
                  required
                />
                <Input
                  label="Due date"
                  type="text"
                  placeholder="e.g. 5th of month"
                  value={billForm.dueDate}
                  onChange={(e) => setBillForm({ ...billForm, dueDate: e.target.value })}
                  required
                />
                <div className="flex justify-end gap-2">
                  <Button type="button" variant="ghost" size="sm" onClick={() => setShowBillForm(false)}>Cancel</Button>
                  <Button type="submit" variant="primary" size="sm">Save</Button>
                </div>
              </form>
            </Card>
          )}

          <Card noPadding>
            {!house.recurringBills?.length ? (
              <EmptyState title="No recurring bills yet" body="Add bills to track what's due each month." />
            ) : (
              <>
                <div className="grid grid-cols-[1fr_auto_auto] px-4 py-2 border-b border-[var(--border)] text-xs font-semibold text-[var(--text-muted)] font-inter uppercase tracking-wider">
                  <span>Bill</span>
                  <span className="pr-10">Due</span>
                  <span />
                </div>
                <ul className="divide-y divide-[var(--border)]">
                  {house.recurringBills.map((b) => (
                    <li key={b._id} className="grid grid-cols-[1fr_auto_auto] items-center px-4 py-3 hover:bg-[var(--surface-subtle)] transition-base gap-3">
                      <span className="text-sm font-semibold text-[var(--text)] font-inter">{b.title}</span>
                      <span className="text-sm text-[var(--text-muted)] font-space-mono">{b.dueDate}</span>
                      <IconButton
                        label={`Delete ${b.title}`}
                        variant="danger"
                        size="sm"
                        onClick={() => handleDeleteBill(b._id)}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </IconButton>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </Card>
        </section>

      </div>
    </PageContainer>
  );
};

export default Ledger;
