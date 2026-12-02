import React, { useState } from 'react';
import { Plus, Trash2, RefreshCw } from 'lucide-react';
import api from '../../api';
import {
  Card, SectionLabel, Button, Input, Badge, IconButton, EmptyState, FormMessage, useToast,
} from '../ui/index.js';

const ChoresSection = ({
  houseId,
  chores = [],
  members = [],
  canManage = true,
  onChanged,
}) => {
  const toast = useToast();
  const [showAdd, setShowAdd] = useState(false);
  const [name, setName] = useState('');
  const [frequency, setFrequency] = useState('weekly');
  const [intervalDays, setIntervalDays] = useState('7');
  const [rotationOrder, setRotationOrder] = useState(() => members.map((m) => String(m._id)));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const toggleRotationMember = (uid) => {
    setRotationOrder((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    );
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    setError('');
    if (!name.trim() || rotationOrder.length === 0) {
      return setError('Enter a chore name and select at least one member in rotation.');
    }
    setSaving(true);
    try {
      await api.post(`/houses/${houseId}/chores`, {
        name: name.trim(),
        frequency,
        intervalDays: Number(intervalDays) || 7,
        rotationOrder,
      });
      toast.push('Rotating chore added', 'success');
      setName('');
      setShowAdd(false);
      onChanged?.();
    } catch (err) {
      setError(err.response?.data?.message || 'Could not create chore.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (choreId) => {
    try {
      await api.delete(`/houses/${houseId}/chores/${choreId}`);
      toast.push('Chore deleted', 'info');
      onChanged?.();
    } catch {
      toast.push('Could not delete chore', 'error');
    }
  };

  return (
    <section aria-labelledby="chores-heading" className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <SectionLabel id="chores-heading">Auto-Rotating Chores</SectionLabel>
        {canManage && (
          <Button
            variant={showAdd ? 'ghost' : 'primary'}
            size="sm"
            onClick={() => {
              if (!showAdd && rotationOrder.length === 0) {
                setRotationOrder(members.map((m) => String(m._id)));
              }
              setShowAdd((v) => !v);
            }}
          >
            {showAdd ? 'Cancel' : <><Plus className="w-4 h-4" aria-hidden="true" /> Add Chore</>}
          </Button>
        )}
      </div>

      {showAdd && (
        <Card>
          <form onSubmit={handleCreate} className="flex flex-col gap-3" noValidate>
            {error && <FormMessage kind="error">{error}</FormMessage>}
            <Input label="Chore name" placeholder="e.g. Take out trash" value={name} onChange={(e) => setName(e.target.value)} required />

            <div className="grid sm:grid-cols-2 gap-3">
              <div className="flex flex-col gap-1">
                <label htmlFor="chore-freq" className="text-xs font-semibold text-[var(--text-muted)] font-inter">Frequency</label>
                <select
                  id="chore-freq"
                  value={frequency}
                  onChange={(e) => setFrequency(e.target.value)}
                  className="min-h-[44px] rounded-[8px] border border-[var(--border)] px-3 py-2 text-sm font-inter bg-[var(--surface)] text-[var(--text)]"
                >
                  <option value="daily">Daily</option>
                  <option value="weekly">Weekly</option>
                  <option value="custom">Custom days</option>
                </select>
              </div>
              {frequency === 'custom' && (
                <Input
                  label="Every N days"
                  type="number"
                  min="1"
                  max="365"
                  value={intervalDays}
                  onChange={(e) => setIntervalDays(e.target.value)}
                />
              )}
            </div>

            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-semibold text-[var(--text-muted)] font-inter">
                Rotation order (away members are skipped automatically)
              </span>
              <div className="flex flex-wrap gap-2">
                {members.map((m) => {
                  const uid = String(m._id);
                  const active = rotationOrder.includes(uid);
                  return (
                    <button
                      key={uid}
                      type="button"
                      onClick={() => toggleRotationMember(uid)}
                      className={[
                        'px-3 py-1.5 rounded-full text-xs font-inter border transition-base',
                        active
                          ? 'border-[var(--accent)] bg-[color-mix(in_srgb,var(--accent)_14%,transparent)] text-[var(--accent)] font-semibold'
                          : 'border-[var(--border)] bg-[var(--surface)] text-[var(--text)]',
                      ].join(' ')}
                    >
                      {m.name}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex justify-end">
              <Button type="submit" variant="primary" size="sm" loading={saving}>Save Chore</Button>
            </div>
          </form>
        </Card>
      )}

      {chores.length === 0 ? (
        <Card>
          <EmptyState
            icon={<RefreshCw className="w-7 h-7" />}
            title="No rotating chores yet"
            description="Create a recurring chore and Kin will rotate it fairly across non-away housemates."
          />
        </Card>
      ) : (
        <div className="flex flex-col gap-3">
          {chores.map((c) => {
            const nextPerson = c.rotationOrder?.[c.currentIndex % (c.rotationOrder.length || 1)];
            return (
              <Card key={c._id}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-base font-semibold text-[var(--text)] font-inter">{c.name}</h3>
                      <Badge variant="neutral">{c.frequency}</Badge>
                      {!c.active && <Badge variant="warning">paused</Badge>}
                    </div>
                    <p className="text-xs text-[var(--text-muted)] font-inter mt-1">
                      Next up: <span className="font-semibold text-[var(--text)]">{nextPerson?.name || 'Member'}</span>{' '}
                      · <span className="font-space-mono">{new Date(c.nextRunDate).toLocaleDateString()}</span>
                    </p>
                    <div className="flex flex-wrap gap-1.5 mt-2">
                      {(c.rotationOrder || []).map((m, idx) => (
                        <Badge
                          key={m._id}
                          variant={idx === (c.currentIndex % c.rotationOrder.length) ? 'accent' : 'neutral'}
                        >
                          {idx + 1}. {m.name}
                        </Badge>
                      ))}
                    </div>
                    {c.skipHistory?.length > 0 && (
                      <p className="text-[11px] text-[var(--text-muted)] font-inter mt-2">
                        Recent skip: {c.skipHistory[c.skipHistory.length - 1]?.skippedUserId?.name || 'Member'} (away)
                      </p>
                    )}
                  </div>

                  {canManage && (
                    <IconButton label={`Delete ${c.name}`} variant="danger" size="sm" onClick={() => handleDelete(c._id)}>
                      <Trash2 className="w-4 h-4" />
                    </IconButton>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </section>
  );
};

export default ChoresSection;
