import React, { useState, useEffect, useCallback } from 'react';
import { Pin, Plus, Megaphone, Vote } from 'lucide-react';
import api from '../../api';
import {
  Card, SectionLabel, Button, Input, Badge, IconButton, EmptyState, useToast,
} from '../ui/index.js';

const ColonyBoardAndPollsSection = ({ communityId, myRole }) => {
  const toast = useToast();
  const [announcements, setAnnouncements] = useState([]);
  const [polls, setPolls] = useState([]);
  const [showAnn, setShowAnn] = useState(false);
  const [annTitle, setAnnTitle] = useState('');
  const [annMessage, setAnnMessage] = useState('');
  const [annPinned, setAnnPinned] = useState(false);

  const [showPoll, setShowPoll] = useState(false);
  const [question, setQuestion] = useState('');
  const [options, setOptions] = useState(['', '']);
  const [unitMode, setUnitMode] = useState('house');

  const isColonyAdmin = myRole === 'colony_admin';
  const canCreatePoll = isColonyAdmin || myRole === 'house_rep';

  const load = useCallback(async () => {
    if (!communityId) return;
    try {
      const [bRes, pRes] = await Promise.all([
        api.get(`/community/${communityId}/board`),
        api.get(`/community/${communityId}/polls`),
      ]);
      setAnnouncements(bRes.data?.announcements || []);
      setPolls(pRes.data?.polls || []);
    } catch {
      // ignore
    }
  }, [communityId]);

  useEffect(() => {
    load();
  }, [load]);

  const handlePostAnn = async (e) => {
    e.preventDefault();
    if (!annTitle.trim() || !annMessage.trim()) return;
    try {
      await api.post(`/community/${communityId}/board`, {
        title: annTitle.trim(),
        message: annMessage.trim(),
        pinned: annPinned,
      });
      toast.push('Announcement posted to all houses', 'success');
      setShowAnn(false);
      setAnnTitle('');
      setAnnMessage('');
      setAnnPinned(false);
      await load();
    } catch (err) {
      toast.push(err.response?.data?.message || 'Failed to post announcement', 'error');
    }
  };

  const handlePin = async (annId) => {
    try {
      await api.patch(`/community/${communityId}/board/${annId}/pin`);
      await load();
    } catch {
      toast.push('Could not toggle pin', 'error');
    }
  };

  const handleCreatePoll = async (e) => {
    e.preventDefault();
    const clean = options.map((o) => o.trim()).filter(Boolean);
    if (!question.trim() || clean.length < 2) return;
    try {
      await api.post(`/community/${communityId}/polls`, {
        question: question.trim(),
        options: clean,
        unitMode,
      });
      toast.push('Colony poll created', 'success');
      setShowPoll(false);
      setQuestion('');
      setOptions(['', '']);
      await load();
    } catch (err) {
      toast.push(err.response?.data?.message || 'Failed to create poll', 'error');
    }
  };

  const handleVote = async (pollId, idx) => {
    try {
      const res = await api.post(`/community/${communityId}/polls/${pollId}/vote`, {
        optionIndices: [idx],
      });
      setPolls((prev) => prev.map((p) => (p._id === pollId ? res.data : p)));
    } catch (err) {
      toast.push(err.response?.data?.message || 'Could not cast vote', 'error');
    }
  };

  return (
    <div className="flex flex-col gap-8">
      {/* Announcements */}
      <section className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <SectionLabel>Announcements</SectionLabel>
          {isColonyAdmin && (
            <Button variant={showAnn ? 'ghost' : 'primary'} size="sm" onClick={() => setShowAnn((v) => !v)}>
              {showAnn ? 'Cancel' : <><Plus className="w-4 h-4" aria-hidden="true" /> Announcement</>}
            </Button>
          )}
        </div>

        {showAnn && (
          <Card>
            <form onSubmit={handlePostAnn} className="flex flex-col gap-3">
              <Input label="Title" value={annTitle} onChange={(e) => setAnnTitle(e.target.value)} required />
              <Input label="Message" multiline value={annMessage} onChange={(e) => setAnnMessage(e.target.value)} required />
              <label className="flex items-center gap-2 text-sm font-inter text-[var(--text)] cursor-pointer">
                <input type="checkbox" checked={annPinned} onChange={(e) => setAnnPinned(e.target.checked)} className="w-4 h-4 accent-[var(--accent)]" />
                Pin announcement
              </label>
              <Button type="submit" variant="primary" size="sm" className="self-end">Post</Button>
            </form>
          </Card>
        )}

        {announcements.length === 0 ? (
          <Card><EmptyState icon={<Megaphone className="w-7 h-7" />} title="No colony announcements" description="Official notices from colony admins appear here." /></Card>
        ) : (
          <div className="flex flex-col gap-3">
            {announcements.map((a) => (
              <Card key={a._id}>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-base font-semibold text-[var(--text)] font-inter">{a.title}</h3>
                      {a.pinned && <Badge variant="accent">Pinned</Badge>}
                    </div>
                    <p className="text-sm text-[var(--text-muted)] font-inter mt-1">{a.message}</p>
                    <p className="text-xs font-space-mono text-[var(--text-muted)] mt-2">
                      {new Date(a.date).toLocaleDateString()}
                    </p>
                  </div>
                  {isColonyAdmin && (
                    <IconButton label={a.pinned ? 'Unpin' : 'Pin'} size="sm" onClick={() => handlePin(a._id)}>
                      <Pin className="w-4 h-4" />
                    </IconButton>
                  )}
                </div>
              </Card>
            ))}
          </div>
        )}
      </section>

      {/* Colony Polls */}
      <section className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <SectionLabel>Colony Polls</SectionLabel>
          {canCreatePoll && (
            <Button variant={showPoll ? 'ghost' : 'primary'} size="sm" onClick={() => setShowPoll((v) => !v)}>
              {showPoll ? 'Cancel' : <><Plus className="w-4 h-4" aria-hidden="true" /> New Poll</>}
            </Button>
          )}
        </div>

        {showPoll && (
          <Card>
            <form onSubmit={handleCreatePoll} className="flex flex-col gap-3">
              <Input label="Question" value={question} onChange={(e) => setQuestion(e.target.value)} required />
              {options.map((opt, idx) => (
                <Input
                  key={idx}
                  placeholder={`Option ${idx + 1}`}
                  value={opt}
                  onChange={(e) => setOptions((p) => p.map((v, i) => (i === idx ? e.target.value : v)))}
                  required
                />
              ))}
              {options.length < 8 && (
                <Button type="button" variant="ghost" size="sm" onClick={() => setOptions((p) => [...p, ''])} className="self-start">
                  + Add option
                </Button>
              )}
              <div className="flex flex-col gap-1">
                <label htmlFor="col-poll-unit" className="text-xs font-semibold text-[var(--text-muted)] font-inter">Voting unit</label>
                <select
                  id="col-poll-unit"
                  value={unitMode}
                  onChange={(e) => setUnitMode(e.target.value)}
                  className="min-h-[44px] rounded-[8px] border border-[var(--border)] px-3 py-2 text-sm font-inter bg-[var(--surface)] text-[var(--text)]"
                >
                  <option value="house">One vote per house (house reps)</option>
                  <option value="member">One vote per member</option>
                </select>
              </div>
              <Button type="submit" variant="primary" size="sm" className="self-end">Create Poll</Button>
            </form>
          </Card>
        )}

        {polls.length === 0 ? (
          <Card><EmptyState icon={<Vote className="w-7 h-7" />} title="No colony polls" description="Vote on shared colony decisions here." /></Card>
        ) : (
          <div className="flex flex-col gap-3">
            {polls.map((poll) => (
              <Card key={poll._id}>
                <div className="flex items-center justify-between gap-2 mb-3">
                  <h3 className="text-base font-semibold text-[var(--text)] font-inter">{poll.question}</h3>
                  <Badge variant={poll.unitMode === 'house' ? 'accent' : 'neutral'}>
                    {poll.unitMode === 'house' ? '1 vote / house' : '1 vote / member'}
                  </Badge>
                </div>
                <div className="flex flex-col gap-2">
                  {poll.options.map((opt, idx) => {
                    const pct = poll.totalVotes > 0 ? Math.round((opt.voteCount / poll.totalVotes) * 100) : 0;
                    const chosen = (poll.myOptionIndices || []).includes(idx);
                    return (
                      <button
                        key={opt._id || idx}
                        type="button"
                        onClick={() => handleVote(poll._id, idx)}
                        className={[
                          'relative w-full text-left rounded-[8px] border px-3 py-2 overflow-hidden transition-base',
                          chosen ? 'border-[var(--accent)]' : 'border-[var(--border)] hover:bg-[var(--surface-subtle)]',
                        ].join(' ')}
                      >
                        <div className="absolute inset-y-0 left-0 bg-[color-mix(in_srgb,var(--accent)_14%,transparent)]" style={{ width: `${pct}%` }} />
                        <div className="relative flex justify-between text-sm font-inter">
                          <span className={chosen ? 'font-semibold text-[var(--accent)]' : 'text-[var(--text)]'}>{opt.text}</span>
                          <span className="font-space-mono text-xs text-[var(--text-muted)]">{opt.voteCount} ({pct}%)</span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </Card>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};

export default ColonyBoardAndPollsSection;
