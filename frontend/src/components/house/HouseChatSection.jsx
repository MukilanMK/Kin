import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Send, Reply, Trash2, X } from 'lucide-react';
import api from '../../api';
import {
  Card, Avatar, Button, Input, IconButton, EmptyState, useToast,
} from '../ui/index.js';

const HouseChatSection = ({ houseId, members = [], myRole = 'member', currentUserId }) => {
  const toast = useToast();
  const [messages, setMessages] = useState([]);
  const [nextCursor, setNextCursor] = useState(null);
  const [hasMore, setHasMore] = useState(false);
  const [body, setBody] = useState('');
  const [replyTo, setReplyTo] = useState(null);
  const [sending, setSending] = useState(false);
  const lastTimestampRef = useRef(null);

  const isGuest = myRole === 'guest';
  const isAdmin = myRole === 'admin';

  const loadInitial = useCallback(async () => {
    if (!houseId) return;
    try {
      const res = await api.get(`/houses/${houseId}/chat`, { params: { limit: 30 } });
      const chronological = [...(res.data?.items || [])].reverse();
      setMessages(chronological);
      setNextCursor(res.data?.nextCursor || null);
      setHasMore(Boolean(res.data?.hasMore));
      if (chronological.length > 0) {
        lastTimestampRef.current = chronological[chronological.length - 1].createdAt;
      }
    } catch {
      // ignore
    }
  }, [houseId]);

  useEffect(() => {
    loadInitial();
  }, [loadInitial]);

  // Visibility-aware polling (pauses when tab is hidden)
  useEffect(() => {
    if (!houseId) return;
    let timer = null;

    const poll = async () => {
      if (document.hidden || !lastTimestampRef.current) return;
      try {
        const res = await api.get(`/houses/${houseId}/chat`, {
          params: { after: lastTimestampRef.current },
        });
        const newer = res.data?.items || [];
        if (newer.length > 0) {
          setMessages((prev) => {
            const seen = new Set(prev.map((m) => m._id));
            const merged = [...prev, ...newer.filter((m) => !seen.has(m._id))];
            return merged;
          });
          lastTimestampRef.current = newer[newer.length - 1].createdAt;
        }
      } catch {
        // ignore transient poll errors
      }
    };

    const startTimer = () => {
      if (timer) clearInterval(timer);
      if (!document.hidden) {
        timer = setInterval(poll, 4000);
      }
    };

    const onVisibility = () => {
      if (document.hidden) {
        if (timer) clearInterval(timer);
      } else {
        poll();
        startTimer();
      }
    };

    startTimer();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      if (timer) clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [houseId]);

  const loadOlder = async () => {
    if (!nextCursor) return;
    try {
      const res = await api.get(`/houses/${houseId}/chat`, {
        params: { limit: 30, cursor: nextCursor },
      });
      const older = [...(res.data?.items || [])].reverse();
      setMessages((prev) => [...older, ...prev]);
      setNextCursor(res.data?.nextCursor || null);
      setHasMore(Boolean(res.data?.hasMore));
    } catch {
      toast.push('Could not load older messages', 'error');
    }
  };

  const extractMentions = (text) => {
    const mentionedIds = [];
    const lower = text.toLowerCase();
    for (const m of members) {
      if (m.username && lower.includes(`@${m.username.toLowerCase()}`)) {
        mentionedIds.push(m._id);
      }
    }
    return mentionedIds;
  };

  const handleSend = async (e) => {
    e.preventDefault();
    if (!body.trim() || isGuest) return;
    setSending(true);
    try {
      const res = await api.post(`/houses/${houseId}/chat`, {
        body: body.trim(),
        mentions: extractMentions(body),
        replyToId: replyTo?._id || null,
      });
      setMessages((prev) => [...prev, res.data]);
      lastTimestampRef.current = res.data.createdAt;
      setBody('');
      setReplyTo(null);
    } catch (err) {
      toast.push(err.response?.data?.message || 'Could not send message', 'error');
    } finally {
      setSending(false);
    }
  };

  const handleDelete = async (messageId) => {
    try {
      await api.delete(`/houses/${houseId}/chat/${messageId}`);
      setMessages((prev) => prev.filter((m) => m._id !== messageId));
    } catch {
      toast.push('Could not delete message', 'error');
    }
  };

  return (
    <Card noPadding className="flex flex-col">
      {hasMore && (
        <div className="p-2 border-b border-[var(--border)] flex justify-center">
          <Button variant="ghost" size="sm" onClick={loadOlder}>Load older messages</Button>
        </div>
      )}

      <div className="max-h-[420px] min-h-[240px] overflow-y-auto p-4 flex flex-col gap-3">
        {messages.length === 0 ? (
          <EmptyState title="No messages yet" description="Say hello or @mention a housemate!" />
        ) : (
          messages.map((m) => {
            const isMine = String(m.authorId?._id || m.authorId) === String(currentUserId);
            const canDel = isAdmin || (isMine && !isGuest);
            return (
              <div key={m._id} className="flex items-start gap-2.5 group">
                <Avatar name={m.authorId?.name || 'M'} size="sm" />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-[var(--text)] font-inter">
                      {m.authorId?.name || 'Member'}
                    </span>
                    <span className="text-[11px] font-space-mono text-[var(--text-muted)]">
                      {new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>

                  {m.replyToId && (
                    <div className="text-[11px] font-inter text-[var(--text-muted)] border-l-2 border-[var(--accent)] pl-2 my-1 truncate">
                      Replying to {m.replyToId.authorId?.name || 'Member'}: {m.replyToId.body}
                    </div>
                  )}

                  <p className="text-sm text-[var(--text)] font-inter break-words">{m.body}</p>
                </div>

                <div className="flex items-center gap-0.5 shrink-0">
                  {!isGuest && (
                    <IconButton label="Reply" size="sm" onClick={() => setReplyTo(m)}>
                      <Reply className="w-3.5 h-3.5" />
                    </IconButton>
                  )}
                  {canDel && (
                    <IconButton label="Delete message" variant="danger" size="sm" onClick={() => handleDelete(m._id)}>
                      <Trash2 className="w-3.5 h-3.5" />
                    </IconButton>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {!isGuest && (
        <form onSubmit={handleSend} className="p-3 border-t border-[var(--border)] bg-[var(--surface-subtle)] flex flex-col gap-2">
          {replyTo && (
            <div className="flex items-center justify-between gap-2 text-xs font-inter text-[var(--text-muted)] bg-[var(--surface)] px-2.5 py-1 rounded-[6px]">
              <span className="truncate">Replying to {replyTo.authorId?.name}: {replyTo.body}</span>
              <IconButton label="Cancel reply" size="sm" onClick={() => setReplyTo(null)} className="!w-6 !h-6 !min-h-0 !min-w-0">
                <X className="w-3.5 h-3.5" />
              </IconButton>
            </div>
          )}
          <div className="flex gap-2">
            <Input
              placeholder="Message housemates (use @username to mention)..."
              value={body}
              onChange={(e) => setBody(e.target.value)}
            />
            <Button type="submit" variant="primary" size="md" loading={sending}>
              <Send className="w-4 h-4" aria-hidden="true" />
            </Button>
          </div>
        </form>
      )}
    </Card>
  );
};

export default HouseChatSection;
