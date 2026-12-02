import React, { useState, useEffect, useCallback } from 'react';
import { CalendarOff, Trash2 } from 'lucide-react';
import api from '../api';
import {
  Card, Button, Input, Badge, IconButton, FormMessage, useToast,
} from './ui/index.js';

const AwayManager = () => {
  const toast = useToast();
  const [periods, setPeriods] = useState([]);
  const [isAway, setIsAway] = useState(false);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const loadAway = useCallback(async () => {
    try {
      const res = await api.get('/away');
      setPeriods(res.data?.awayPeriods || []);
      setIsAway(Boolean(res.data?.isAway));
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    loadAway();
  }, [loadAway]);

  const handleAdd = async (e) => {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      await api.post('/away', { from, to, note });
      setFrom('');
      setTo('');
      setNote('');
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
      <div className="flex items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2">
          <CalendarOff className="w-4 h-4 text-[var(--accent)]" aria-hidden="true" />
          <h3 className="text-sm font-semibold text-[var(--text)] font-inter">Away Mode</h3>
        </div>
        {isAway && <Badge variant="warning">Away now</Badge>}
      </div>

      <p className="text-xs text-[var(--text-muted)] font-inter mb-4">
        While away, you are skipped in chore rotations, default expense splits, and task reminders.
      </p>

      {error && <FormMessage kind="error" className="mb-3">{error}</FormMessage>}

      <form onSubmit={handleAdd} className="flex flex-col gap-3">
        <div className="grid grid-cols-2 gap-3">
          <Input label="From" type="date" value={from} onChange={(e) => setFrom(e.target.value)} required />
          <Input label="To" type="date" value={to} onChange={(e) => setTo(e.target.value)} required />
        </div>
        <Input
          label="Note (optional)"
          placeholder="e.g. Travelling home"
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
        <Button type="submit" variant="secondary" size="sm" loading={saving} className="self-start">
          Set Away Period
        </Button>
      </form>

      {periods.length > 0 && (
        <div className="mt-4 pt-3 border-t border-[var(--border)] flex flex-col gap-2">
          {periods.map((p) => (
            <div
              key={p._id}
              className="flex items-center justify-between gap-2 px-3 py-2 rounded-[8px] bg-[var(--surface-subtle)]"
            >
              <div className="min-w-0">
                <p className="text-xs font-space-mono text-[var(--text)]">
                  {new Date(p.from).toLocaleDateString()} → {new Date(p.to).toLocaleDateString()}
                </p>
                {p.note && <p className="text-xs text-[var(--text-muted)] font-inter truncate">{p.note}</p>}
              </div>
              <IconButton label="Remove away period" variant="danger" size="sm" onClick={() => handleDelete(p._id)}>
                <Trash2 className="w-3.5 h-3.5" />
              </IconButton>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
};

export default AwayManager;
