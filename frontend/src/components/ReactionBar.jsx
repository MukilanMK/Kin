import React, { useState, useEffect, useCallback } from 'react';
import api from '../api';

const QUICK_EMOJIS = ['👍', '❤️', '🎉', '👀'];

/**
 * Reusable emoji reaction bar backed by /api/houses/:houseId/reactions.
 */
const ReactionBar = ({ houseId, entityType, entityId }) => {
  const [reactions, setReactions] = useState([]);

  const load = useCallback(async () => {
    if (!houseId || !entityType || !entityId) return;
    try {
      const res = await api.get(`/houses/${houseId}/reactions`, {
        params: { entityType, entityId },
      });
      setReactions(res.data?.reactions || []);
    } catch {
      // ignore
    }
  }, [houseId, entityType, entityId]);

  useEffect(() => {
    load();
  }, [load]);

  const toggle = async (emoji) => {
    try {
      const res = await api.post(`/houses/${houseId}/reactions/toggle`, {
        entityType,
        entityId,
        emoji,
      });
      setReactions(res.data?.reactions || []);
    } catch {
      // ignore
    }
  };

  const countMap = new Map(reactions.map((r) => [r.emoji, r]));

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {QUICK_EMOJIS.map((emoji) => {
        const entry = countMap.get(emoji);
        const active = Boolean(entry?.reactedByMe);
        const count = entry?.count || 0;
        return (
          <button
            key={emoji}
            type="button"
            onClick={() => toggle(emoji)}
            aria-pressed={active}
            aria-label={`React with ${emoji}`}
            className={[
              'inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-inter border transition-base',
              active
                ? 'border-[var(--accent)] bg-[color-mix(in_srgb,var(--accent)_14%,transparent)] text-[var(--accent)] font-semibold'
                : 'border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)] hover:text-[var(--text)]',
            ].join(' ')}
          >
            <span>{emoji}</span>
            {count > 0 && <span className="font-space-mono">{count}</span>}
          </button>
        );
      })}
    </div>
  );
};

export default ReactionBar;
