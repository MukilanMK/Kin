import React, { useState, useEffect, useCallback } from 'react';
import { CalendarOff, Home, Trash2, ChevronDown, ChevronUp } from 'lucide-react';
import api from '../api';
import {
  Card, Button, Input, Badge, IconButton, FormMessage, useToast,
} from './ui/index.js';

const AwayManager = () => {
  const toast = useToast();
  const [periods, setPeriods]       = useState([]);
  const [isAway, setIsAway]         = useState(false);
  const [toggling, setToggling]     = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);

  // Scheduled away-period form state
  const [from, setFrom]   = useState('');
  const [to, setTo]       = useState('');
  const [note, setNote]   = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError]   = useState('');

  const loadAway = useCallback(async () => {
    try {
      const res = await api.get('/away');
      setPeriods(res.data?.awayPeriods || []);
      setIsAway(Boolean(res.data?.isAway));
    } catch {
      // non-fatal
    }
  }, []);

  useEffect(() => { loadAway(); }, [loadAway]);

  // ── One-tap toggle ─────────────────────────────────────────────────────────
  const handleToggle = async () => {
    setToggling(true);
    try {
      const res = await api.post('/away/toggle');
      setPeriods(res.data.awayPeriods || []);
      setIsAway(Boolean(res.data.isAway));
      toast.push(res.data.isAway ? "You're marked as away" : "Welcome back! You're home", 'success');
    } catch (err) {
      toast.push(err.response?.data?.message || 'Could not update status', 'error');
    } finally {
      setToggling(false);
    }
  };

  // ── Scheduled away period ─────────────────────────────────────────────────
  const handleAdd = async (e) => {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      await api.post('/away', { from, to, note });
      setFrom(''); setTo(''); setNote('');
      toast.push('Away dates saved', 'success');
      await loadAway();
    } catch (err) {
      setError(err.response?.data?.message || 'Could not save away dates.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (periodId) => {
    try {
      await api.delete(`/away/${periodId}`);
      toast.push('Away period removed', 'info');
      await loadAway();
    } catch {
      toast.push('Failed to remove away period', 'error');
    }
  };

  return (
    <Card className="max-w-md">
      {/* ── Header ─────────────────────────────────────────────────────── */}
      <div className="flex items-center justify-between gap-2 mb-4">
        <div className="flex items-center gap-2">
          {isAway
            ? <CalendarOff className="w-4 h-4 text-[var(--warning)]" aria-hidden="true" />
            : <Home        className="w-4 h-4 text-[var(--success)]" aria-hidden="true" />}
          <h3 className="text-sm font-semibold text-[var(--text)] font-inter">Presence</h3>
        </div>
        <Badge variant={isAway ? 'warning' : 'success'}>
          {isAway ? 'Away' : 'Home'}
        </Badge>
      </div>

      {/* ── Big toggle button ───────────────────────────────────────────── */}
      <button
        type="button"
        onClick={handleToggle}
        disabled={toggling}
        aria-pressed={isAway}
        className={[
          'w-full rounded-[10px] border-2 py-4 flex flex-col items-center gap-1.5 transition-base',
          'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]',
          'disabled:opacity-50 disabled:pointer-events-none',
          isAway
            ? 'border-[var(--warning)] bg-[color-mix(in_srgb,var(--warning)_8%,transparent)] hover:bg-[color-mix(in_srgb,var(--warning)_14%,transparent)]'
            : 'border-[var(--success)] bg-[color-mix(in_srgb,var(--success)_8%,transparent)] hover:bg-[color-mix(in_srgb,var(--success)_14%,transparent)]',
        ].join(' ')}
      >
        {isAway ? (
          <>
            <Home className="w-7 h-7 text-[var(--success)]" aria-hidden="true" />
            <span className="text-sm font-bold font-inter text-[var(--success)]">
              {toggling ? 'Updating…' : "I'm Home"}
            </span>
            <span className="text-xs text-[var(--text-muted)] font-inter">Tap to mark yourself as back</span>
          </>
        ) : (
          <>
            <CalendarOff className="w-7 h-7 text-[var(--warning)]" aria-hidden="true" />
            <span className="text-sm font-bold font-inter text-[var(--warning)]">
              {toggling ? 'Updating…' : "I'm Away"}
            </span>
            <span className="text-xs text-[var(--text-muted)] font-inter">Tap to mark yourself as away</span>
          </>
        )}
      </button>

      {isAway && (
        <p className="mt-3 text-xs text-[var(--warning)] font-inter text-center">
          While away you can view expenses but not add, edit, or settle.
        </p>
      )}

      {!isAway && (
        <p className="mt-3 text-xs text-[var(--text-muted)] font-inter text-center">
          While away, you're skipped in chore rotations, expense splits, and task reminders.
        </p>
      )}

      {/* ── Existing away periods list ──────────────────────────────────── */}
      {periods.length > 0 && (
        <div className="mt-4 pt-3 border-t border-[var(--border)] flex flex-col gap-2">
          <p className="text-xs font-semibold text-[var(--text-muted)] font-inter uppercase tracking-wider mb-1">
            Scheduled periods
          </p>
          {periods.map((p) => (
            <div
              key={p._id}
              className="flex items-center justify-between gap-2 px-3 py-2 rounded-[8px] bg-[var(--surface-subtle)]"
            >
              <div className="min-w-0">
                <p className="text-xs font-space-mono text-[var(--text)]">
                  {new Date(p.from).toLocaleDateString()} → {new Date(p.to).toLocaleDateString()}
                </p>
                {p.note && p.note !== 'Away (via toggle)' && (
                  <p className="text-xs text-[var(--text-muted)] font-inter truncate">{p.note}</p>
                )}
              </div>
              <IconButton label="Remove away period" variant="danger" size="sm" onClick={() => handleDelete(p._id)}>
                <Trash2 className="w-3.5 h-3.5" />
              </IconButton>
            </div>
          ))}
        </div>
      )}

      {/* ── Advanced: schedule a dated away period ──────────────────────── */}
      <div className="mt-4 pt-3 border-t border-[var(--border)]">
        <button
          type="button"
          onClick={() => setShowAdvanced((v) => !v)}
          className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-muted)] hover:text-[var(--text)] font-inter transition-base"
        >
          {showAdvanced
            ? <ChevronUp   className="w-3.5 h-3.5" aria-hidden="true" />
            : <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />}
          Schedule a date range
        </button>

        {showAdvanced && (
          <div className="mt-3">
            {error && <FormMessage kind="error" className="mb-3">{error}</FormMessage>}
            <form onSubmit={handleAdd} className="flex flex-col gap-3">
              <div className="grid grid-cols-2 gap-3">
                <Input label="From" type="date" value={from} onChange={(e) => setFrom(e.target.value)}  required />
                <Input label="To"   type="date" value={to}   onChange={(e) => setTo(e.target.value)}    required />
              </div>
              <Input
                label="Note (optional)"
                placeholder="e.g. Travelling home"
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
              <Button type="submit" variant="secondary" size="sm" loading={saving} className="self-start">
                Save dates
              </Button>
            </form>
          </div>
        )}
      </div>
    </Card>
  );
};

export default AwayManager;
