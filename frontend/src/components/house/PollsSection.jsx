import React, { useState, useEffect, useCallback } from 'react';
import { Plus, Lock, Vote, X } from 'lucide-react';
import api from '../../api';
import {
  Card, Button, Input, Badge, IconButton, EmptyState, FormMessage, useToast,
} from '../ui/index.js';

const PollsSection = ({ houseId, myRole = 'member', currentUserId }) => {
  const toast = useToast();
  const [polls, setPolls] = useState([]);
  const [showAdd, setShowAdd] = useState(false);
  const [question, setQuestion] = useState('');
  const [options, setOptions] = useState(['', '']);
  const [allowMultiple, setAllowMultiple] = useState(false);
  const [anonymous, setAnonymous] = useState(false);
  const [deadline, setDeadline] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const isGuest = myRole === 'guest';
  const isAdmin = myRole === 'admin';

  const load = useCallback(async () => {
    if (!houseId) return;
    try {
      const res = await api.get(`/houses/${houseId}/polls`);
      setPolls(res.data?.polls || []);
    } catch {
      // ignore
    }
  }, [houseId]);

  useEffect(() => {
    load();
  }, [load]);

  const handleCreate = async (e) => {
    e.preventDefault();
    setError('');
    const cleanOpts = options.map((o) => o.trim()).filter(Boolean);
    if (!question.trim() || cleanOpts.length < 2) {
      return setError('Enter a question and at least 2 options.');
    }
    setSaving(true);
    try {
      await api.post(`/houses/${houseId}/polls`, {
        question: question.trim(),
        options: cleanOpts,
        allowMultiple,
        anonymous,
        deadline: deadline ? new Date(deadline).toISOString() : null,
      });
      toast.push('Poll created', 'success');
      setShowAdd(false);
      setQuestion('');
      setOptions(['', '']);
      setAllowMultiple(false);
      setAnonymous(false);
      setDeadline('');
      await load();
    } catch (err) {
      setError(err.response?.data?.message || 'Could not create poll');
    } finally {
      setSaving(false);
    }
  };

  const handleVote = async (poll, optionIdx) => {
    if (isGuest || poll.isClosed) return;
    let nextIndices;
    if (poll.allowMultiple) {
      const current = poll.myOptionIndices || [];
      nextIndices = current.includes(optionIdx)
        ? current.filter((i) => i !== optionIdx)
        : [...current, optionIdx];
      if (nextIndices.length === 0) return;
    } else {
      nextIndices = [optionIdx];
    }

    try {
      const res = await api.post(`/houses/${houseId}/polls/${poll._id}/vote`, {
        optionIndices: nextIndices,
      });
      setPolls((prev) => prev.map((p) => (p._id === poll._id ? res.data : p)));
    } catch (err) {
      toast.push(err.response?.data?.message || 'Vote failed', 'error');
    }
  };

  const handleClose = async (pollId) => {
    try {
      const res = await api.post(`/houses/${houseId}/polls/${pollId}/close`);
      setPolls((prev) => prev.map((p) => (p._id === pollId ? res.data : p)));
      toast.push('Poll closed', 'info');
    } catch (err) {
      toast.push(err.response?.data?.message || 'Could not close poll', 'error');
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center justify-between">
        <p className="text-sm text-[var(--text-muted)] font-inter">
          Vote on house decisions. Votes can be changed until the deadline.
        </p>
        {!isGuest && (
          <Button variant={showAdd ? 'ghost' : 'primary'} size="sm" onClick={() => setShowAdd((v) => !v)}>
            {showAdd ? 'Cancel' : <><Plus className="w-4 h-4" aria-hidden="true" /> New Poll</>}
          </Button>
        )}
      </div>

      {showAdd && (
        <Card>
          <form onSubmit={handleCreate} className="flex flex-col gap-3" noValidate>
            {error && <FormMessage kind="error">{error}</FormMessage>}
            <Input label="Question" placeholder="e.g. What day works for deep cleaning?" value={question} onChange={(e) => setQuestion(e.target.value)} required />

            <div className="flex flex-col gap-2">
              <span className="text-xs font-semibold text-[var(--text-muted)] font-inter">Options (2–8)</span>
              {options.map((opt, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <Input
                    placeholder={`Option ${idx + 1}`}
                    value={opt}
                    onChange={(e) => setOptions((prev) => prev.map((v, i) => (i === idx ? e.target.value : v)))}
                    required
                  />
                  {options.length > 2 && (
                    <IconButton label="Remove option" size="sm" onClick={() => setOptions((prev) => prev.filter((_, i) => i !== idx))}>
                      <X className="w-4 h-4" />
                    </IconButton>
                  )}
                </div>
              ))}
              {options.length < 8 && (
                <Button type="button" variant="ghost" size="sm" onClick={() => setOptions((p) => [...p, ''])} className="self-start">
                  + Add option
                </Button>
              )}
            </div>

            <div className="grid sm:grid-cols-2 gap-3">
              <Input label="Deadline (optional)" type="datetime-local" value={deadline} onChange={(e) => setDeadline(e.target.value)} />
              <div className="flex flex-col justify-center gap-2 pt-2">
                <label className="flex items-center gap-2 text-sm font-inter text-[var(--text)] cursor-pointer">
                  <input type="checkbox" checked={allowMultiple} onChange={(e) => setAllowMultiple(e.target.checked)} className="w-4 h-4 accent-[var(--accent)]" />
                  Allow multiple choices
                </label>
                <label className="flex items-center gap-2 text-sm font-inter text-[var(--text)] cursor-pointer">
                  <input type="checkbox" checked={anonymous} onChange={(e) => setAnonymous(e.target.checked)} className="w-4 h-4 accent-[var(--accent)]" />
                  Anonymous voting
                </label>
              </div>
            </div>

            <div className="flex justify-end">
              <Button type="submit" variant="primary" size="sm" loading={saving}>Create Poll</Button>
            </div>
          </form>
        </Card>
      )}

      {polls.length === 0 ? (
        <Card>
          <EmptyState icon={<Vote className="w-7 h-7" />} title="No polls yet" description="Start a quick poll to decide things together." />
        </Card>
      ) : (
        <div className="flex flex-col gap-4">
          {polls.map((poll) => {
            const canClose = !poll.isClosed && (isAdmin || String(poll.createdBy?._id || poll.createdBy) === String(currentUserId));
            return (
              <Card key={poll._id}>
                <div className="flex items-start justify-between gap-3 mb-3">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-base font-semibold text-[var(--text)] font-inter">{poll.question}</h3>
                      {poll.isClosed && <Badge variant="neutral">Closed</Badge>}
                      {poll.anonymous && <Badge variant="warning">Anonymous</Badge>}
                      {poll.allowMultiple && <Badge variant="accent">Multi-choice</Badge>}
                    </div>
                    <p className="text-xs text-[var(--text-muted)] font-inter mt-1">
                      {poll.totalVotes} vote{poll.totalVotes === 1 ? '' : 's'}
                      {poll.deadline && ` · Ends ${new Date(poll.deadline).toLocaleString()}`}
                    </p>
                  </div>
                  {canClose && (
                    <Button variant="secondary" size="sm" onClick={() => handleClose(poll._id)}>
                      <Lock className="w-3.5 h-3.5" aria-hidden="true" /> Close
                    </Button>
                  )}
                </div>

                <div className="flex flex-col gap-2">
                  {poll.options.map((opt, idx) => {
                    const pct = poll.totalVotes > 0 ? Math.round((opt.voteCount / poll.totalVotes) * 100) : 0;
                    const chosen = (poll.myOptionIndices || []).includes(idx);
                    return (
                      <button
                        key={opt._id || idx}
                        type="button"
                        disabled={isGuest || poll.isClosed}
                        onClick={() => handleVote(poll, idx)}
                        className={[
                          'relative w-full text-left rounded-[8px] border px-3 py-2.5 overflow-hidden transition-base',
                          chosen
                            ? 'border-[var(--accent)] bg-[color-mix(in_srgb,var(--accent)_8%,transparent)]'
                            : 'border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-subtle)]',
                          (isGuest || poll.isClosed) ? 'cursor-default' : 'cursor-pointer',
                        ].join(' ')}
                      >
                        <div
                          className="absolute inset-y-0 left-0 bg-[color-mix(in_srgb,var(--accent)_14%,transparent)] transition-all duration-300"
                          style={{ width: `${pct}%` }}
                          aria-hidden="true"
                        />
                        <div className="relative flex items-center justify-between gap-2">
                          <span className={`text-sm font-inter ${chosen ? 'font-semibold text-[var(--accent)]' : 'text-[var(--text)]'}`}>
                            {opt.text}
                          </span>
                          <span className="text-xs font-space-mono text-[var(--text-muted)] shrink-0">
                            {opt.voteCount} ({pct}%)
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default PollsSection;
