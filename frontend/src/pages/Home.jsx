import React, { useState, useEffect, useContext, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  CheckSquare, IndianRupee, Receipt, Calendar,
  AlertTriangle, Activity as ActivityIcon, CalendarOff,
} from 'lucide-react';
import { AuthContext } from '../context/AuthContext';
import { useCurrency } from '../context/CurrencyContext';
import api from '../api';
import {
  PageContainer, Card, SectionLabel, Avatar, Button,
  Badge, EmptyState, Skeleton, FormMessage, useToast,
} from '../components/ui/index.js';
import MembersSection from '../components/MembersSection';

const Home = () => {
  const { user } = useContext(AuthContext);
  const { formatMinor } = useCurrency();
  const navigate = useNavigate();
  const toast = useToast();

  const [dashboard, setDashboard] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadDashboard = useCallback(async () => {
    if (!user?.houseId) return;
    setError('');
    try {
      const res = await api.get(`/houses/${user.houseId}/dashboard`);
      setDashboard(res.data);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load dashboard.');
    } finally {
      setLoading(false);
    }
  }, [user?.houseId]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const handleApprove = async (userId, approve) => {
    try {
      await api.post(`/house/${user.houseId}/approve-member`, { userId, approve });
      toast.push(approve ? 'Member approved!' : 'Request declined', approve ? 'success' : 'info');
      await loadDashboard();
    } catch (err) {
      toast.push(err.response?.data?.message || 'Could not update request', 'error');
    }
  };

  if (loading) {
    return (
      <PageContainer>
        <div className="flex flex-col gap-6">
          <Skeleton className="h-8 w-48" />
          <div className="grid sm:grid-cols-2 gap-4">
            <Skeleton className="h-32 w-full" />
            <Skeleton className="h-32 w-full" />
            <Skeleton className="h-32 w-full" />
            <Skeleton className="h-32 w-full" />
          </div>
          <Skeleton className="h-48 w-full" />
        </div>
      </PageContainer>
    );
  }

  if (error || !dashboard) {
    return (
      <PageContainer>
        <FormMessage kind="error">{error || 'Could not load your home dashboard.'}</FormMessage>
      </PageContainer>
    );
  }

  const { house, myRole, needsMeToday, awayMembers, pinnedNotices, recentActivity, alerts } = dashboard;
  const baseCurrency = house.baseCurrency || 'INR';
  const isAdmin = myRole === 'admin' || String(user?._id) === String(house.adminId);
  const { myTasks, myNetMinor, myTransfers, billsDueSoon, eventsToday } = needsMeToday;
  const hasAlerts = alerts.expiringWarranties.length > 0 || alerts.dueServices.length > 0;

  return (
    <PageContainer>
      <div className="flex flex-col gap-8">
        {/* House header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h1 className="text-2xl font-semibold text-[var(--text)] font-inter">{house.houseName}</h1>
            <p className="text-sm text-[var(--text-muted)] font-inter">{house.address}</p>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs text-[var(--text-muted)] font-inter">Join code</span>
            <code className="font-space-mono text-sm font-bold text-[var(--accent)] bg-[var(--surface-subtle)] px-2 py-1 rounded-[6px] border border-[var(--border)]">
              {house.uniqueCode}
            </code>
          </div>
        </div>

        {/* Needs me today */}
        <section aria-labelledby="needs-me-heading">
          <SectionLabel id="needs-me-heading" className="mb-3">Needs Me Today</SectionLabel>
          <div className="grid sm:grid-cols-2 gap-4">
            {/* My tasks */}
            <Card>
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <CheckSquare className="w-4 h-4 text-[var(--accent)]" aria-hidden="true" />
                  <h2 className="text-sm font-semibold text-[var(--text)] font-inter">My Open Tasks</h2>
                </div>
                <Button variant="ghost" size="sm" onClick={() => navigate('/tasks')} className="!min-h-[32px] text-xs">
                  View all
                </Button>
              </div>
              {myTasks.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)] font-inter">You have no open tasks assigned.</p>
              ) : (
                <ul className="flex flex-col gap-2">
                  {myTasks.slice(0, 4).map((t) => (
                    <li key={t._id} className="flex items-center justify-between gap-2 text-sm font-inter">
                      <span className="truncate text-[var(--text)]">{t.title}</span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {t.isOverdue && <Badge variant="danger">Overdue</Badge>}
                        {t.dueAt && (
                          <span className="text-xs font-space-mono text-[var(--text-muted)]">
                            {new Date(t.dueAt).toLocaleDateString()}
                          </span>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            {/* Who owes whom */}
            <Card>
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <IndianRupee className="w-4 h-4 text-[var(--accent)]" aria-hidden="true" />
                  <h2 className="text-sm font-semibold text-[var(--text)] font-inter">
                    {myNetMinor >= 0 ? 'Owed To Me' : 'I Owe'}
                  </h2>
                </div>
                <Button variant="ghost" size="sm" onClick={() => navigate('/ledger')} className="!min-h-[32px] text-xs">
                  Settle up
                </Button>
              </div>
              <p
                className={[
                  'text-2xl font-bold font-space-mono mb-2',
                  myNetMinor > 0
                    ? 'text-[var(--success)]'
                    : myNetMinor < 0
                      ? 'text-[var(--danger)]'
                      : 'text-[var(--text)]',
                ].join(' ')}
              >
                {formatMinor(Math.abs(myNetMinor), baseCurrency)}
              </p>
              {myTransfers.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)] font-inter">All settled up with housemates.</p>
              ) : (
                <ul className="flex flex-col gap-1 text-xs font-inter text-[var(--text-muted)]">
                  {myTransfers.slice(0, 3).map((tr, i) => (
                    <li key={i} className="flex justify-between">
                      <span>{tr.fromName} → {tr.toName}</span>
                      <span className="font-space-mono text-[var(--text)]">{formatMinor(tr.amountMinor, baseCurrency)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            {/* Bills due soon */}
            <Card>
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <Receipt className="w-4 h-4 text-[var(--accent)]" aria-hidden="true" />
                  <h2 className="text-sm font-semibold text-[var(--text)] font-inter">Bills Due Soon</h2>
                </div>
                <Button variant="ghost" size="sm" onClick={() => navigate('/ledger')} className="!min-h-[32px] text-xs">
                  Ledger
                </Button>
              </div>
              {billsDueSoon.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)] font-inter">No bills due in the next 7 days.</p>
              ) : (
                <ul className="flex flex-col gap-2">
                  {billsDueSoon.slice(0, 4).map((b) => (
                    <li key={b.instanceId} className="flex items-center justify-between text-xs">
                      <span className="font-inter font-medium text-[var(--text)] truncate">{b.name}</span>
                      <span className="font-space-mono text-[var(--text-muted)] shrink-0">
                        {new Date(b.dueDate).toLocaleDateString()}
                        {b.amountMinor !== null && ` · ${formatMinor(b.amountMinor, b.currency)}`}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            {/* Events today */}
            <Card>
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-[var(--accent)]" aria-hidden="true" />
                  <h2 className="text-sm font-semibold text-[var(--text)] font-inter">Events Today</h2>
                </div>
                <Button variant="ghost" size="sm" onClick={() => navigate('/house')} className="!min-h-[32px] text-xs">
                  Calendar
                </Button>
              </div>
              {eventsToday.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)] font-inter">Nothing scheduled for today.</p>
              ) : (
                <ul className="flex flex-col gap-2">
                  {eventsToday.slice(0, 4).map((ev, idx) => (
                    <li key={`${ev._id}-${idx}`} className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-inter font-medium text-[var(--text)] truncate">{ev.title}</span>
                      <span className="font-space-mono text-[var(--text-muted)] shrink-0">
                        {ev.allDay ? 'All day' : new Date(ev.occurrenceStartAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>
        </section>

        {/* Pinned notices (sticky note touch) */}
        {pinnedNotices.length > 0 && (
          <section aria-labelledby="pinned-notices-heading">
            <SectionLabel id="pinned-notices-heading" className="mb-3">Pinned Notices</SectionLabel>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {pinnedNotices.map((n, idx) => (
                <div
                  key={n._id}
                  className={`sticky-note ${idx % 2 === 0 ? 'sticky-note-tilt-l' : 'sticky-note-tilt-r'}`}
                >
                  <p className="font-caveat text-xl font-bold text-[#3A3010]">{n.title}</p>
                  <p className="font-caveat text-lg text-[#3A3010] mt-1">{n.body}</p>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Who is away */}
        {awayMembers.length > 0 && (
          <section aria-labelledby="away-now-heading">
            <SectionLabel id="away-now-heading" className="mb-3">Currently Away</SectionLabel>
            <Card>
              <div className="flex flex-wrap gap-3">
                {awayMembers.map((a) => (
                  <div key={a.userId} className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-[var(--surface-subtle)] border border-[var(--border)]">
                    <CalendarOff className="w-3.5 h-3.5 text-[var(--warning)]" aria-hidden="true" />
                    <span className="text-xs font-semibold font-inter text-[var(--text)]">{a.name}</span>
                    <span className="text-[11px] font-space-mono text-[var(--text-muted)]">
                      until {new Date(a.to).toLocaleDateString()}
                    </span>
                  </div>
                ))}
              </div>
            </Card>
          </section>
        )}

        {/* Warranty & Service Alerts */}
        {hasAlerts && (
          <section aria-labelledby="alerts-heading">
            <SectionLabel id="alerts-heading" className="mb-3">Warranty & Service Alerts</SectionLabel>
            <Card>
              <div className="divide-y divide-[var(--border)]">
                {alerts.expiringWarranties.map((a) => (
                  <div key={a._id} className="flex items-center justify-between py-2 gap-2">
                    <div className="flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4 text-[var(--warning)] shrink-0" aria-hidden="true" />
                      <span className="text-sm font-medium text-[var(--text)] font-inter">{a.name} warranty</span>
                    </div>
                    <Badge variant="warning">{new Date(a.warrantyExpiry).toLocaleDateString()}</Badge>
                  </div>
                ))}
                {alerts.dueServices.map((s) => (
                  <div key={s._id} className="flex items-center justify-between py-2 gap-2">
                    <div className="flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4 text-[var(--danger)] shrink-0" aria-hidden="true" />
                      <span className="text-sm font-medium text-[var(--text)] font-inter">{s.title}</span>
                    </div>
                    <Badge variant="danger">{new Date(s.nextDueDate).toLocaleDateString()}</Badge>
                  </div>
                ))}
              </div>
            </Card>
          </section>
        )}

        {/* House Members & Pending Requests */}
        <MembersSection house={house} onHouseRefresh={loadDashboard} />

        {isAdmin && house.pendingMembers?.length > 0 && (
          <Card>
            <SectionLabel className="mb-3">Pending Join Requests</SectionLabel>
            <div className="flex flex-col divide-y divide-[var(--border)]">
              {house.pendingMembers.map((m) => (
                <div key={m._id} className="flex items-center justify-between py-3 gap-4">
                  <div className="flex items-center gap-3">
                    <Avatar name={m.name} size="sm" />
                    <div>
                      <p className="text-sm font-semibold text-[var(--text)] font-inter">{m.name}</p>
                      <p className="text-xs text-[var(--text-muted)] font-inter">@{m.username} · {m.email}</p>
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <Button size="sm" variant="primary" onClick={() => handleApprove(m._id, true)}>Approve</Button>
                    <Button size="sm" variant="danger" onClick={() => handleApprove(m._id, false)}>Reject</Button>
                  </div>
                </div>
              ))}
            </div>
          </Card>
        )}

        {/* Recent Activity */}
        <section aria-labelledby="recent-activity-heading">
          <div className="flex items-center justify-between mb-3">
            <SectionLabel id="recent-activity-heading">Recent Activity</SectionLabel>
            <Button variant="ghost" size="sm" onClick={() => navigate('/house')} className="!min-h-[32px] text-xs">
              Open House Hub
            </Button>
          </div>
          <Card noPadding>
            {recentActivity.length === 0 ? (
              <EmptyState
                icon={<ActivityIcon className="w-7 h-7" />}
                title="No recent activity"
                description="Tasks, expenses, notices, and events will show up here."
              />
            ) : (
              <ul className="divide-y divide-[var(--border)]">
                {recentActivity.map((item) => (
                  <li key={item._id} className="flex items-center justify-between gap-3 px-4 py-3">
                    <span className="text-sm font-inter text-[var(--text)] truncate">{item.summary}</span>
                    <span className="text-xs font-space-mono text-[var(--text-muted)] shrink-0">
                      {new Date(item.createdAt).toLocaleDateString()}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </section>
      </div>
    </PageContainer>
  );
};

export default Home;
