import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Activity as ActivityIcon, CheckSquare, IndianRupee, Megaphone,
  Calendar, Users, Vote, MessageSquare,
} from 'lucide-react';
import api from '../../api';
import { Card, Button, EmptyState, Skeleton } from '../ui/index.js';

function getIcon(type = '') {
  if (type.startsWith('task') || type.startsWith('chore')) return CheckSquare;
  if (type.startsWith('expense') || type.startsWith('settlement') || type.startsWith('bill')) return IndianRupee;
  if (type.startsWith('notice')) return Megaphone;
  if (type.startsWith('poll')) return Vote;
  if (type.startsWith('event')) return Calendar;
  if (type.startsWith('comment')) return MessageSquare;
  if (type.startsWith('member') || type.startsWith('role') || type.startsWith('invite') || type.startsWith('ownership')) return Users;
  return ActivityIcon;
}

function getRoute(entityType = '') {
  if (entityType === 'task' || entityType === 'chore') return '/tasks';
  if (entityType === 'expense' || entityType === 'settlement' || entityType === 'bill') return '/ledger';
  if (entityType === 'notice' || entityType === 'poll' || entityType === 'event') return '/house';
  return '/';
}

function timeAgo(dt) {
  const sec = Math.max(0, Math.floor((Date.now() - new Date(dt).getTime()) / 1000));
  if (sec < 60) return 'just now';
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h ago`;
  return `${Math.floor(hr / 24)}d ago`;
}

const ActivityFeedSection = ({ houseId, compact = false }) => {
  const navigate = useNavigate();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [nextCursor, setNextCursor] = useState(null);
  const [hasMore, setHasMore] = useState(false);

  const load = useCallback(async () => {
    if (!houseId) return;
    setLoading(true);
    try {
      const res = await api.get(`/houses/${houseId}/activity`, {
        params: { limit: compact ? 5 : 20 },
      });
      setItems(res.data?.items || []);
      setNextCursor(res.data?.nextCursor || null);
      setHasMore(Boolean(res.data?.hasMore));
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, [houseId, compact]);

  useEffect(() => {
    load();
  }, [load]);

  const loadMore = async () => {
    if (!nextCursor) return;
    try {
      const res = await api.get(`/houses/${houseId}/activity`, {
        params: { limit: 20, cursor: nextCursor },
      });
      setItems((prev) => [...prev, ...(res.data?.items || [])]);
      setNextCursor(res.data?.nextCursor || null);
      setHasMore(Boolean(res.data?.hasMore));
    } catch {
      // ignore
    }
  };

  if (loading) {
    return (
      <Card>
        <div className="flex flex-col gap-3">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
        </div>
      </Card>
    );
  }

  return (
    <Card noPadding>
      {items.length === 0 ? (
        <EmptyState
          icon={<ActivityIcon className="w-7 h-7" />}
          title="No recent activity"
          description="Household actions will appear here."
        />
      ) : (
        <>
          <ul className="divide-y divide-[var(--border)]">
            {items.map((item) => {
              const Icon = getIcon(item.type);
              const targetRoute = getRoute(item.entity?.entityType);
              return (
                <li key={item._id}>
                  <button
                    type="button"
                    onClick={() => navigate(targetRoute)}
                    className="w-full flex items-center gap-3 px-4 py-3 text-left hover:bg-[var(--surface-subtle)] transition-base"
                  >
                    <div className="w-8 h-8 rounded-full bg-[var(--surface-subtle)] text-[var(--accent)] flex items-center justify-center shrink-0">
                      <Icon className="w-4 h-4" aria-hidden="true" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm text-[var(--text)] font-inter truncate">{item.summary}</p>
                      <p className="text-xs text-[var(--text-muted)] font-inter mt-0.5">
                        {timeAgo(item.createdAt)}
                      </p>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
          {!compact && hasMore && (
            <div className="p-3 border-t border-[var(--border)] flex justify-center">
              <Button variant="secondary" size="sm" onClick={loadMore}>Load more</Button>
            </div>
          )}
        </>
      )}
    </Card>
  );
};

export default ActivityFeedSection;
