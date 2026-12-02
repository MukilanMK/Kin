import React, { useState, useEffect, useCallback } from 'react';
import { Plus, ArrowRight, HandCoins } from 'lucide-react';
import api from '../../api';
import { useCurrency } from '../../context/CurrencyContext';
import { toMinor, fromMinor } from '../../utils/money';
import CurrencySelector from '../CurrencySelector';
import {
  Card, SectionLabel, Button, Input, Badge, Modal, EmptyState, FormMessage, useToast,
} from '../ui/index.js';

const ColonyExpensesSection = ({ communityId, myRole, userHouseId }) => {
  const { formatMinor } = useCurrency();
  const toast = useToast();
  const [data, setData] = useState(null);
  const [showAdd, setShowAdd] = useState(false);
  const [title, setTitle] = useState('');
  const [amountMajor, setAmountMajor] = useState('');
  const [currency, setCurrency] = useState('INR');
  const [splitType, setSplitType] = useState('equal');
  const [paidByHouseId, setPaidByHouseId] = useState('');

  const [settleTarget, setSettleTarget] = useState(null);
  const [settleAmount, setSettleAmount] = useState('');
  const [settleNote, setSettleNote] = useState('');
  const [error, setError] = useState('');

  const canManage = myRole === 'colony_admin' || myRole === 'house_rep';

  const load = useCallback(async () => {
    if (!communityId) return;
    try {
      const res = await api.get(`/community/${communityId}/shared-expenses`);
      setData(res.data);
      setCurrency(res.data.baseCurrency || 'INR');
      if (!paidByHouseId) {
        setPaidByHouseId(String(userHouseId || res.data.houses?.[0]?._id || ''));
      }
    } catch {
      // ignore
    }
  }, [communityId, userHouseId, paidByHouseId]);

  useEffect(() => {
    load();
  }, [load]);

  const handleCreate = async (e) => {
    e.preventDefault();
    setError('');
    const minor = toMinor(Number(amountMajor), currency);
    if (!title.trim() || minor <= 0) return setError('Enter title and positive amount.');
    try {
      await api.post(`/community/${communityId}/shared-expenses`, {
        title: title.trim(),
        amountMinor: minor,
        currency,
        paidByHouseId: paidByHouseId || undefined,
        splitType,
      });
      toast.push('Colony expense added', 'success');
      setShowAdd(false);
      setTitle('');
      setAmountMajor('');
      await load();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to add colony expense');
    }
  };

  const handleSettle = async (e) => {
    e.preventDefault();
    if (!settleTarget || !data) return;
    const minor = toMinor(Number(settleAmount), data.baseCurrency);
    try {
      await api.post(`/community/${communityId}/settlements`, {
        payerHouseId: settleTarget.from,
        receiverHouseId: settleTarget.to,
        amountMinor: minor,
        note: settleNote.trim(),
      });
      toast.push('House settlement recorded', 'success');
      setSettleTarget(null);
      await load();
    } catch (err) {
      toast.push(err.response?.data?.message || 'Could not settle', 'error');
    }
  };

  if (!data) return null;
  const baseCurrency = data.baseCurrency || 'INR';
  const houseName = (id) => data.houses.find((h) => String(h._id) === String(id))?.houseName || 'House';

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between">
        <p className="text-xs text-[var(--text-muted)] font-inter">
          Colony base currency: <span className="font-space-mono font-bold">{baseCurrency}</span>
        </p>
        {canManage && (
          <Button variant={showAdd ? 'ghost' : 'primary'} size="sm" onClick={() => setShowAdd((v) => !v)}>
            {showAdd ? 'Cancel' : <><Plus className="w-4 h-4" aria-hidden="true" /> Shared Expense</>}
          </Button>
        )}
      </div>

      {showAdd && (
        <Card>
          <form onSubmit={handleCreate} className="flex flex-col gap-3" noValidate>
            {error && <FormMessage kind="error">{error}</FormMessage>}
            <Input label="Description" placeholder="e.g. Security guard salary" value={title} onChange={(e) => setTitle(e.target.value)} required />
            <div className="grid sm:grid-cols-2 gap-3">
              <Input label={`Amount (${currency})`} type="number" step="0.01" min="0.01" value={amountMajor} onChange={(e) => setAmountMajor(e.target.value)} required />
              <CurrencySelector label="Currency" value={currency} onChange={setCurrency} id="col-exp-cur" />
            </div>
            <div className="grid sm:grid-cols-2 gap-3">
              <div className="flex flex-col gap-1">
                <label htmlFor="col-payer-house" className="text-xs font-semibold text-[var(--text-muted)] font-inter">Paid by house</label>
                <select
                  id="col-payer-house"
                  value={paidByHouseId}
                  onChange={(e) => setPaidByHouseId(e.target.value)}
                  className="min-h-[44px] rounded-[8px] border border-[var(--border)] px-3 py-2 text-sm font-inter bg-[var(--surface)] text-[var(--text)]"
                >
                  {data.houses.map((h) => <option key={h._id} value={h._id}>{h.houseName}</option>)}
                </select>
              </div>
              <div className="flex flex-col gap-1">
                <label htmlFor="col-split" className="text-xs font-semibold text-[var(--text-muted)] font-inter">Split across houses</label>
                <select
                  id="col-split"
                  value={splitType}
                  onChange={(e) => setSplitType(e.target.value)}
                  className="min-h-[44px] rounded-[8px] border border-[var(--border)] px-3 py-2 text-sm font-inter bg-[var(--surface)] text-[var(--text)]"
                >
                  <option value="equal">Equal per house</option>
                  <option value="residents">By number of residents</option>
                </select>
              </div>
            </div>
            <Button type="submit" variant="primary" size="sm" className="self-end">Save</Button>
          </form>
        </Card>
      )}

      {/* House-level balances */}
      <div className="grid md:grid-cols-2 gap-4">
        <Card>
          <SectionLabel className="mb-3">House Balances</SectionLabel>
          <div className="divide-y divide-[var(--border)]">
            {data.houses.map((h) => {
              const bal = data.netBalances[String(h._id)] || 0;
              return (
                <div key={h._id} className="flex items-center justify-between py-2.5">
                  <span className="text-sm font-inter text-[var(--text)]">
                    {h.houseName} <span className="text-xs text-[var(--text-muted)]">({h.residentCount} res)</span>
                  </span>
                  <span className={`text-sm font-bold font-space-mono ${bal > 0 ? 'text-[var(--success)]' : bal < 0 ? 'text-[var(--danger)]' : 'text-[var(--text-muted)]'}`}>
                    {bal > 0 ? `+${formatMinor(bal, baseCurrency)}` : formatMinor(bal, baseCurrency)}
                  </span>
                </div>
              );
            })}
          </div>
        </Card>

        <Card>
          <SectionLabel className="mb-3">House Settle-Up</SectionLabel>
          {data.simplifiedDebts.length === 0 ? (
            <EmptyState title="All houses settled" description="No outstanding colony balances." />
          ) : (
            <div className="flex flex-col gap-2">
              {data.simplifiedDebts.map((t, i) => (
                <div key={i} className="flex items-center justify-between gap-2 p-2.5 rounded-[8px] bg-[var(--surface-subtle)]">
                  <div className="flex items-center gap-1.5 text-sm font-inter min-w-0">
                    <span className="font-semibold truncate">{houseName(t.from)}</span>
                    <ArrowRight className="w-3.5 h-3.5 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
                    <span className="font-semibold truncate">{houseName(t.to)}</span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-sm font-bold font-space-mono text-[var(--accent)]">
                      {formatMinor(t.amountMinor, baseCurrency)}
                    </span>
                    {canManage && (
                      <Button
                        size="sm"
                        variant="primary"
                        className="!min-h-[32px] text-xs"
                        onClick={() => {
                          setSettleTarget(t);
                          setSettleAmount(String(fromMinor(t.amountMinor, baseCurrency)));
                          setSettleNote('');
                        }}
                      >
                        <HandCoins className="w-3.5 h-3.5" aria-hidden="true" /> Settle
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      {/* Expense history */}
      <Card noPadding>
        {data.expenses.length === 0 ? (
          <EmptyState title="No shared colony expenses" description="Split guard salaries, repairs, or festival costs across houses." />
        ) : (
          <ul className="divide-y divide-[var(--border)]">
            {data.expenses.map((exp) => (
              <li key={exp._id} className="flex items-center justify-between gap-3 px-4 py-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold font-inter text-[var(--text)]">{exp.title}</span>
                    <Badge variant="neutral">{exp.splitType}</Badge>
                  </div>
                  <p className="text-xs text-[var(--text-muted)] font-space-mono mt-0.5">
                    {new Date(exp.date).toLocaleDateString()} · Paid by {exp.paidByHouseId?.houseName || 'House'}
                  </p>
                </div>
                <span className="text-sm font-bold font-space-mono text-[var(--text)]">
                  {formatMinor(exp.baseAmountMinor, baseCurrency)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {settleTarget && (
        <Modal title="Record House Settlement" onClose={() => setSettleTarget(null)} size="sm">
          <form onSubmit={handleSettle} className="flex flex-col gap-3">
            <p className="text-xs font-inter text-[var(--text-muted)]">
              {houseName(settleTarget.from)} → {houseName(settleTarget.to)}
            </p>
            <Input label={`Amount (${baseCurrency})`} type="number" step="0.01" min="0.01" value={settleAmount} onChange={(e) => setSettleAmount(e.target.value)} required />
            <Input label="Note" value={settleNote} onChange={(e) => setSettleNote(e.target.value)} />
            <Button type="submit" variant="primary" size="md">Record</Button>
          </form>
        </Modal>
      )}
    </div>
  );
};

export default ColonyExpensesSection;
