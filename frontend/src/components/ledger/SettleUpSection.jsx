import React, { useState } from 'react';
import { ArrowRight, CheckCircle2, HandCoins } from 'lucide-react';
import api from '../../api';
import { useCurrency } from '../../context/CurrencyContext';
import { fromMinor, toMinor } from '../../utils/money';
import {
  Card, SectionLabel, Button, Badge, Modal, Input, FormMessage, EmptyState, useToast,
} from '../ui/index.js';

const SettleUpSection = ({
  houseId,
  balancesData,
  currentUserId,
  canRecord = true,
  onSettled,
}) => {
  const { formatMinor } = useCurrency();
  const toast = useToast();
  const [showModal, setShowModal] = useState(false);
  const [payerId, setPayerId] = useState(String(currentUserId || ''));
  const [receiverId, setReceiverId] = useState('');
  const [amountMajor, setAmountMajor] = useState('');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  if (!balancesData) return null;

  const {
    baseCurrency = 'INR',
    members = [],
    netBalances = {},
    simplifiedDebts = [],
    pendingPayments = [],
    settlements = [],
  } = balancesData;

  const memberName = (id) =>
    members.find((m) => String(m._id) === String(id))?.name || 'Member';

  const openPrefilled = (fromId, toId, amountMinor) => {
    setPayerId(String(fromId));
    setReceiverId(String(toId));
    setAmountMajor(String(fromMinor(amountMinor, baseCurrency)));
    setNote('');
    setError('');
    setShowModal(true);
  };

  const handleRecord = async (e) => {
    e.preventDefault();
    setError('');
    const minor = toMinor(Number(amountMajor), baseCurrency);
    if (!payerId || !receiverId || payerId === receiverId || minor <= 0) {
      return setError('Choose two different members and a positive amount.');
    }
    setSaving(true);
    try {
      await api.post(`/houses/${houseId}/settlements`, {
        payerId,
        receiverId,
        amountMinor: minor,
        note: note.trim(),
      });
      toast.push('Settlement recorded', 'success');
      setShowModal(false);
      onSettled?.();
    } catch (err) {
      setError(err.response?.data?.message || 'Could not record settlement.');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirm = async (settlementId) => {
    try {
      await api.patch(`/houses/${houseId}/settlements/${settlementId}/confirm`);
      toast.push('Settlement confirmed', 'success');
      onSettled?.();
    } catch (err) {
      toast.push(err.response?.data?.message || 'Could not confirm settlement', 'error');
    }
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Net balances + simplified transfers */}
      <div className="grid md:grid-cols-2 gap-4">
        <Card>
          <div className="flex items-center justify-between mb-3">
            <SectionLabel>Member Balances</SectionLabel>
            {canRecord && members.length >= 2 && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  const other = members.find((m) => String(m._id) !== String(currentUserId));
                  setPayerId(String(currentUserId || members[0]?._id || ''));
                  setReceiverId(String(other?._id || ''));
                  setAmountMajor('');
                  setNote('');
                  setError('');
                  setShowModal(true);
                }}
              >
                <HandCoins className="w-4 h-4" aria-hidden="true" />
                Record Payment
              </Button>
            )}
          </div>

          <div className="divide-y divide-[var(--border)]">
            {members.map((m) => {
              const bal = netBalances[String(m._id)] || 0;
              return (
                <div key={m._id} className="flex items-center justify-between py-2.5">
                  <span className="text-sm font-medium text-[var(--text)] font-inter">{m.name}</span>
                  <span
                    className={[
                      'text-sm font-bold font-space-mono',
                      bal > 0
                        ? 'text-[var(--success)]'
                        : bal < 0
                          ? 'text-[var(--danger)]'
                          : 'text-[var(--text-muted)]',
                    ].join(' ')}
                  >
                    {bal > 0 ? `+${formatMinor(bal, baseCurrency)}` : formatMinor(bal, baseCurrency)}
                  </span>
                </div>
              );
            })}
          </div>
        </Card>

        <Card>
          <SectionLabel className="mb-3">Who Owes Whom (Simplified)</SectionLabel>
          {simplifiedDebts.length === 0 ? (
            <EmptyState
              title="All settled up"
              description="No pending balances between housemates."
            />
          ) : (
            <div className="flex flex-col gap-2.5">
              {simplifiedDebts.map((t, idx) => (
                <div
                  key={`${t.from}-${t.to}-${idx}`}
                  className="flex items-center justify-between gap-2 p-2.5 rounded-[8px] bg-[var(--surface-subtle)]"
                >
                  <div className="flex items-center gap-1.5 text-sm font-inter text-[var(--text)] min-w-0">
                    <span className="font-semibold truncate">{memberName(t.from)}</span>
                    <ArrowRight className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" aria-hidden="true" />
                    <span className="font-semibold truncate">{memberName(t.to)}</span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-sm font-bold font-space-mono text-[var(--accent)]">
                      {formatMinor(t.amountMinor, baseCurrency)}
                    </span>
                    {canRecord && (
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={() => openPrefilled(t.from, t.to, t.amountMinor)}
                        className="!min-h-[32px] !px-2.5 text-xs"
                      >
                        Settle
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      {pendingPayments.length > 0 && (
        <section aria-labelledby="pending-payments-heading">
          <SectionLabel id="pending-payments-heading" className="mb-3">Pending Payments</SectionLabel>
          <Card noPadding>
            <div className="px-4 py-3 border-b border-[var(--border)] bg-[color-mix(in_srgb,var(--warning)_8%,transparent)]">
              <p className="text-xs font-inter text-[var(--text-muted)]">
                These expenses are partially paid and excluded from balances until they are fully settled.
              </p>
            </div>
            <ul className="divide-y divide-[var(--border)]">
              {pendingPayments.map((pp) => (
                <li key={pp.expenseId} className="flex items-start justify-between gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-[var(--text)] font-inter">{pp.title}</p>
                    <div className="flex items-center gap-2 mt-1.5">
                      <div className="flex-1 h-1.5 rounded-full bg-[var(--surface-subtle)] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[var(--warning)] transition-all"
                          style={{ width: `${Math.min(100, Math.round((pp.paidMinor / pp.totalMinor) * 100))}%` }}
                        />
                      </div>
                      <span className="text-xs font-space-mono text-[var(--text-muted)] shrink-0">
                        {Math.round((pp.paidMinor / pp.totalMinor) * 100)}%
                      </span>
                    </div>
                    <p className="text-xs text-[var(--text-muted)] font-space-mono mt-1">
                      {formatMinor(pp.paidMinor, baseCurrency)} paid · {formatMinor(pp.remainingMinor, baseCurrency)} remaining
                    </p>
                  </div>
                  <Badge variant="warning">Partial</Badge>
                </li>
              ))}
            </ul>
          </Card>
        </section>
      )}

      {/* Settlement History */}
      {settlements.length > 0 && (
        <section aria-labelledby="settlements-history-heading">
          <SectionLabel id="settlements-history-heading" className="mb-3">Settlement History</SectionLabel>
          <Card noPadding>
            <ul className="divide-y divide-[var(--border)]">
              {settlements.map((s) => {
                const isReceiver = String(s.receiverId?._id || s.receiverId) === String(currentUserId);
                return (
                  <li key={s._id} className="flex items-center justify-between gap-3 px-4 py-3">
                    <div className="min-w-0">
                      <p className="text-sm font-inter text-[var(--text)]">
                        <span className="font-semibold">{s.payerId?.name || 'Member'}</span> paid{' '}
                        <span className="font-semibold">{s.receiverId?.name || 'Member'}</span>
                      </p>
                      <p className="text-xs text-[var(--text-muted)] font-space-mono mt-0.5">
                        {new Date(s.date).toLocaleDateString()}
                        {s.note && <span className="font-inter ml-2">· {s.note}</span>}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-sm font-bold font-space-mono text-[var(--text)]">
                        {formatMinor(s.amountMinor, s.currency || baseCurrency)}
                      </span>
                      {s.status === 'pending' ? (
                        isReceiver ? (
                          <Button size="sm" variant="secondary" onClick={() => handleConfirm(s._id)}>
                            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" /> Confirm
                          </Button>
                        ) : (
                          <Badge variant="warning">Pending</Badge>
                        )
                      ) : (
                        <Badge variant="success">Confirmed</Badge>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </Card>
        </section>
      )}

      {showModal && (
        <Modal title="Record Settlement" onClose={() => setShowModal(false)} size="sm">
          <form onSubmit={handleRecord} className="flex flex-col gap-4" noValidate>
            {error && <FormMessage kind="error">{error}</FormMessage>}
            <p className="text-xs text-[var(--text-muted)] font-inter">
              Kin only records settlements; no money is transferred.
            </p>
            <div className="flex flex-col gap-1">
              <label htmlFor="st-payer" className="text-xs font-semibold text-[var(--text-muted)] font-inter">Payer</label>
              <select
                id="st-payer"
                value={payerId}
                onChange={(e) => setPayerId(e.target.value)}
                className="min-h-[44px] rounded-[8px] border border-[var(--border)] px-3 py-2 text-sm font-inter bg-[var(--surface)] text-[var(--text)]"
              >
                {members.map((m) => <option key={m._id} value={m._id}>{m.name}</option>)}
              </select>
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="st-rec" className="text-xs font-semibold text-[var(--text-muted)] font-inter">Receiver</label>
              <select
                id="st-rec"
                value={receiverId}
                onChange={(e) => setReceiverId(e.target.value)}
                className="min-h-[44px] rounded-[8px] border border-[var(--border)] px-3 py-2 text-sm font-inter bg-[var(--surface)] text-[var(--text)]"
              >
                {members.map((m) => <option key={m._id} value={m._id}>{m.name}</option>)}
              </select>
            </div>
            <Input
              label={`Amount (${baseCurrency})`}
              type="number"
              step="0.01"
              min="0.01"
              value={amountMajor}
              onChange={(e) => setAmountMajor(e.target.value)}
              required
            />
            <Input
              label="Note (optional)"
              placeholder="e.g. Cash / Bank transfer"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={() => setShowModal(false)}>Cancel</Button>
              <Button type="submit" variant="primary" loading={saving}>Record</Button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
};

export default SettleUpSection;
