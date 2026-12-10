import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Bell, CheckCheck, X, CheckSquare, IndianRupee, Calendar,
  MessageSquare, Users, Megaphone, ShieldAlert, ShoppingBag, Wrench,
} from 'lucide-react';
import api from '../api';
import { IconButton, Button, EmptyState, Skeleton } from './ui/index.js';

const TYPE_ICONS = {
  task_assigned: CheckSquare,
  task_due_soon: CheckSquare,
  task_overdue: CheckSquare,
  task_nudge: CheckSquare,
  task_comment: MessageSquare,
  expense_added: IndianRupee,
  settlement_recorded: IndianRupee,
  bill_due_soon: IndianRupee,
  budget_warning: IndianRupee,
  member_joined: Users,
  join_request: Users,
  role_changed: Users,
  notice_posted: Megaphone,
  poll_created: Megaphone,
  event_invite: Calendar,
  event_soon: Calendar,
  chat_mention: MessageSquare,
  comment_mention: MessageSquare,
  service_due: Wrench,
  colony_announcement: Megaphone,
  colony_poll: Megaphone,
  colony_event: Calendar,
  complaint_update: ShieldAlert,
  marketplace_request: ShoppingBag,
};

function formatRelativeTime(dateInput) {
  if (!dateInput) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(dateInput).getTime()) / 1000));
  if (diffSec < 60) return 'just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} min ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} hr ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d ago`;
  return new Date(dateInput).toLocaleDateString();
}

/**
 * NotificationBell — header bell with unread badge (capped at 9+),
 * focus-trapped dropdown on desktop / bottom sheet on mobile,
 * polling every 45s and on window focus.
 */
const NotificationBell = ({ placement = 'header' }) => {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'unread'
  const [unreadCount, setUnreadCount] = useState(0);
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const triggerRef = useRef(null);
  const panelRef = useRef(null);

  const fetchUnreadCount = useCallback(async () => {
    try {
      const res = await api.get('/notifications/unread-count');
      setUnreadCount(Number(res.data?.count || 0));
    } catch {
      // Ignore transient network errors during background poll
    }
  }, []);

  const fetchNotifications = useCallback(async (filter = statusFilter) => {
    setLoading(true);
    try {
      const res = await api.get('/notifications', {
        params: { status: filter, limit: 20 },
      });
      setItems(res.data?.items || []);
    } catch {
      // keep existing items
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  // Poll every 45s and on window focus
  useEffect(() => {
    fetchUnreadCount();
    const interval = setInterval(fetchUnreadCount, 45000);
    const onFocus = () => fetchUnreadCount();
    window.addEventListener('focus', onFocus);
    return () => {
      clearInterval(interval);
      window.removeEventListener('focus', onFocus);
    };
  }, [fetchUnreadCount]);

  useEffect(() => {
    if (open) {
      fetchNotifications(statusFilter);
    }
  }, [open, statusFilter, fetchNotifications]);

  // Focus trap + Escape to close
  useEffect(() => {
    if (!open) return;

    const panel = panelRef.current;
    const focusFirst = () => {
      if (!panel) return;
      const focusables = panel.querySelectorAll(
        'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
      );
      if (focusables.length > 0) focusables[0].focus();
      else panel.focus();
    };
    const timer = setTimeout(focusFirst, 0);

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setOpen(false);
        triggerRef.current?.focus();
        return;
      }
      if (e.key === 'Tab' && panel) {
        const focusables = Array.from(
          panel.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')
        ).filter((el) => !el.hasAttribute('disabled'));
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const handleMarkReadAndNavigate = async (notif) => {
    if (!notif.readAt) {
      try {
        await api.patch(`/notifications/${notif._id}/read`);
        setItems((prev) => prev.map((n) => (n._id === notif._id ? { ...n, readAt: new Date().toISOString() } : n)));
        setUnreadCount((c) => Math.max(0, c - 1));
      } catch {
        // navigate anyway
      }
    }
    setOpen(false);
    navigate(notif.link?.route || '/');
  };

  const handleMarkAllRead = async () => {
    try {
      await api.post('/notifications/read-all');
      const nowIso = new Date().toISOString();
      setItems((prev) =>
        statusFilter === 'unread' ? [] : prev.map((n) => ({ ...n, readAt: n.readAt || nowIso }))
      );
      setUnreadCount(0);
    } catch {
      // ignore
    }
  };

  const handleDismiss = async (e, id, wasUnread) => {
    e.stopPropagation();
    try {
      await api.delete(`/notifications/${id}`);
      setItems((prev) => prev.filter((n) => n._id !== id));
      if (wasUnread) setUnreadCount((c) => Math.max(0, c - 1));
    } catch {
      // ignore
    }
  };

  const badgeLabel = unreadCount > 9 ? '9+' : String(unreadCount);
  const ariaLabel = unreadCount > 0 ? `Notifications, ${unreadCount} unread` : 'Notifications';

  return (
    <div className="relative">
      <div ref={triggerRef} className="relative inline-flex">
        <IconButton
          label={ariaLabel}
          onClick={() => setOpen((o) => !o)}
          size="sm"
          aria-expanded={open}
          aria-haspopup="dialog"
        >
          <Bell className="w-4 h-4" aria-hidden="true" />
        </IconButton>

        {unreadCount > 0 && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[var(--accent)] text-white text-[10px] font-bold font-inter flex items-center justify-center leading-none"
          >
            {badgeLabel}
          </span>
        )}
      </div>

      {open && (
        <>
          {/* Backdrop */}
          <div
            className="fixed inset-0 z-40 bg-black/30 md:bg-transparent"
            onClick={() => setOpen(false)}
            aria-hidden="true"
          />

          {/* Panel: top-anchored from the bell icon on mobile/header, side-anchored on desktop sidebar */}
          <div
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            aria-label="Notifications"
            tabIndex={-1}
            className={[
              'fixed inset-x-3 top-16 z-50 max-h-[calc(100dvh-6.5rem)] rounded-[12px]',
              'md:absolute md:inset-x-auto md:w-96 md:max-h-[480px]',
              placement === 'sidebar'
                ? 'md:top-auto md:left-full md:bottom-0 md:ml-2'
                : 'md:right-0 md:top-full md:mt-2',
              'bg-[var(--surface)] border border-[var(--border)] shadow-[var(--shadow-lg)]',
              'flex flex-col outline-none overflow-hidden',
            ].join(' ')}
          >
            {/* Header */}
            <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--border)]">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-semibold text-[var(--text)] font-inter">Notifications</h2>
                <div className="inline-flex rounded-[8px] bg-[var(--surface-subtle)] p-0.5">
                  {['all', 'unread'].map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setStatusFilter(mode)}
                      className={[
                        'px-2.5 py-1 rounded-[6px] text-xs font-medium font-inter capitalize transition-base',
                        statusFilter === mode
                          ? 'bg-[var(--surface)] text-[var(--text)] shadow-[var(--shadow-sm)]'
                          : 'text-[var(--text-muted)] hover:text-[var(--text)]',
                      ].join(' ')}
                    >
                      {mode}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center gap-1">
                {unreadCount > 0 && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={handleMarkAllRead}
                    className="!min-h-[32px] !px-2 text-xs"
                  >
                    <CheckCheck className="w-3.5 h-3.5" aria-hidden="true" />
                    Mark all read
                  </Button>
                )}
                <IconButton
                  label="Close notifications"
                  size="sm"
                  onClick={() => {
                    setOpen(false);
                    triggerRef.current?.focus();
                  }}
                >
                  <X className="w-4 h-4" />
                </IconButton>
              </div>
            </div>

            {/* Body */}
            <div className="overflow-y-auto flex-1 min-h-0 divide-y divide-[var(--border)]">
              {loading ? (
                <div className="p-4 flex flex-col gap-3">
                  <Skeleton className="h-12 w-full" />
                  <Skeleton className="h-12 w-full" />
                  <Skeleton className="h-12 w-full" />
                </div>
              ) : items.length === 0 ? (
                <EmptyState
                  icon={<Bell className="w-7 h-7" />}
                  title="You're all caught up"
                  description={
                    statusFilter === 'unread'
                      ? 'No unread notifications right now.'
                      : 'Household updates and reminders will show up here.'
                  }
                />
              ) : (
                items.map((notif) => {
                  const Icon = TYPE_ICONS[notif.type] || Bell;
                  const isUnread = !notif.readAt;
                  return (
                    <div
                      key={notif._id}
                      onClick={() => handleMarkReadAndNavigate(notif)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          handleMarkReadAndNavigate(notif);
                        }
                      }}
                      role="button"
                      tabIndex={0}
                      className={[
                        'w-full flex items-start gap-3 px-4 py-3 text-left transition-base cursor-pointer',
                        isUnread
                          ? 'bg-[color-mix(in_srgb,var(--accent)_6%,transparent)] hover:bg-[color-mix(in_srgb,var(--accent)_10%,transparent)]'
                          : 'hover:bg-[var(--surface-subtle)]',
                      ].join(' ')}
                    >
                      <div className="w-8 h-8 rounded-full bg-[var(--surface-subtle)] text-[var(--accent)] flex items-center justify-center shrink-0 mt-0.5">
                        <Icon className="w-4 h-4" aria-hidden="true" />
                      </div>

                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-1.5">
                          {isUnread && (
                            <span
                              aria-label="Unread"
                              className="w-2 h-2 rounded-full bg-[var(--accent)] shrink-0"
                            />
                          )}
                          <p className="text-sm font-semibold text-[var(--text)] font-inter truncate">
                            {notif.title}
                          </p>
                        </div>
                        {notif.body && (
                          <p className="text-xs text-[var(--text-muted)] font-inter line-clamp-2 mt-0.5">
                            {notif.body}
                          </p>
                        )}
                        <p className="text-[11px] text-[var(--text-muted)] font-inter mt-1">
                          {formatRelativeTime(notif.createdAt)}
                        </p>
                      </div>

                      <IconButton
                        label="Dismiss notification"
                        size="sm"
                        onClick={(e) => handleDismiss(e, notif._id, isUnread)}
                        className="shrink-0"
                      >
                        <X className="w-3.5 h-3.5" />
                      </IconButton>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
};

export default NotificationBell;
