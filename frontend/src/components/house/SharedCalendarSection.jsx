import React, { useState, useEffect, useCallback } from 'react';
import {
  ChevronLeft, ChevronRight, Plus, Trash2, MapPin, Users,
} from 'lucide-react';
import api from '../../api';
import { useCurrency } from '../../context/CurrencyContext';
import {
  Card, Button, Input, Badge, IconButton, Modal, EmptyState, FormMessage, useToast,
} from '../ui/index.js';
import CommentThread from '../CommentThread';
import ReactionBar from '../ReactionBar';

function startOfWeek(date) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - d.getDay());
  return d;
}

function getRangeForView(anchorDate, view) {
  const y = anchorDate.getFullYear();
  const m = anchorDate.getMonth();
  if (view === 'week') {
    const start = startOfWeek(anchorDate);
    const end = new Date(start);
    end.setDate(end.getDate() + 6);
    end.setHours(23, 59, 59, 999);
    return { start, end };
  }
  const start = new Date(y, m, 1, 0, 0, 0, 0);
  const end = new Date(y, m + 1, 0, 23, 59, 59, 999);
  return { start, end };
}

const SharedCalendarSection = ({ houseId, members = [], myRole = 'member', currentUserId }) => {
  const { formatMinor } = useCurrency();
  const toast = useToast();

  const [view, setView] = useState('month'); // 'month' | 'week' | 'agenda'
  const [anchor, setAnchor] = useState(() => new Date());
  const [data, setData] = useState({ events: [], awayOverlays: [], billOverlays: [], colonyEventOverlays: [] });
  const [showAdd, setShowAdd] = useState(false);
  const [activeEvent, setActiveEvent] = useState(null);

  // Add event form
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [startAt, setStartAt] = useState('');
  const [endAt, setEndAt] = useState('');
  const [allDay, setAllDay] = useState(false);
  const [location, setLocation] = useState('');
  const [recurrence, setRecurrence] = useState('none');
  const [guestName, setGuestName] = useState('');
  const [guestCount, setGuestCount] = useState('1');
  const [guests, setGuests] = useState([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const isGuest = myRole === 'guest';
  const isAdmin = myRole === 'admin';

  const load = useCallback(async () => {
    if (!houseId) return;
    const { start, end } = getRangeForView(anchor, view);
    try {
      const res = await api.get(`/houses/${houseId}/events`, {
        params: { from: start.toISOString(), to: end.toISOString() },
      });
      setData(res.data || { events: [], awayOverlays: [], billOverlays: [], colonyEventOverlays: [] });
    } catch {
      // ignore
    }
  }, [houseId, anchor, view]);

  useEffect(() => {
    load();
  }, [load]);

  const stepPeriod = (dir) => {
    const next = new Date(anchor);
    if (view === 'week') next.setDate(next.getDate() + dir * 7);
    else next.setMonth(next.getMonth() + dir);
    setAnchor(next);
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    setError('');
    if (!title.trim() || !startAt) return setError('Title and start time are required.');
    setSaving(true);
    try {
      await api.post(`/houses/${houseId}/events`, {
        title: title.trim(),
        description: description.trim(),
        startAt: new Date(startAt).toISOString(),
        endAt: endAt ? new Date(endAt).toISOString() : undefined,
        allDay,
        location: location.trim(),
        recurrence,
        invitedMemberIds: members.map((m) => String(m._id)),
        guests,
      });
      toast.push('Event scheduled', 'success');
      setShowAdd(false);
      setTitle('');
      setDescription('');
      setLocation('');
      setGuests([]);
      await load();
    } catch (err) {
      setError(err.response?.data?.message || 'Could not create event');
    } finally {
      setSaving(false);
    }
  };

  const handleRsvp = async (eventId, status) => {
    try {
      const res = await api.post(`/houses/${houseId}/events/${eventId}/rsvp`, { status });
      setActiveEvent((prev) => (prev ? { ...prev, rsvps: res.data.rsvps } : prev));
      toast.push(`RSVP: ${status}`, 'success');
      await load();
    } catch (err) {
      toast.push(err.response?.data?.message || 'RSVP failed', 'error');
    }
  };

  const handleDelete = async (eventId) => {
    try {
      await api.delete(`/houses/${houseId}/events/${eventId}`);
      setActiveEvent(null);
      toast.push('Event deleted', 'info');
      await load();
    } catch (err) {
      toast.push(err.response?.data?.message || 'Could not delete event', 'error');
    }
  };

  const { start } = getRangeForView(anchor, view);
  const year = anchor.getFullYear();
  const month = anchor.getMonth();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const firstDay = new Date(year, month, 1).getDay();

  const monthCells = [];
  for (let i = 0; i < firstDay; i += 1) monthCells.push(null);
  for (let d = 1; d <= daysInMonth; d += 1) {
    monthCells.push(new Date(year, month, d));
  }

  const weekDays = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(start);
    d.setDate(d.getDate() + i);
    return d;
  });

  const toDateStr = (d) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

  return (
    <div className="flex flex-col gap-5">
      {/* Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <IconButton label="Previous" size="sm" onClick={() => stepPeriod(-1)}>
            <ChevronLeft className="w-4 h-4" />
          </IconButton>
          <span className="text-sm font-semibold text-[var(--text)] font-inter min-w-[130px] text-center">
            {anchor.toLocaleString('default', { month: 'long', year: 'numeric' })}
          </span>
          <IconButton label="Next" size="sm" onClick={() => stepPeriod(1)}>
            <ChevronRight className="w-4 h-4" />
          </IconButton>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-[8px] bg-[var(--surface-subtle)] p-0.5 border border-[var(--border)]">
            {['month', 'week', 'agenda'].map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => setView(v)}
                className={[
                  'px-2.5 py-1 rounded-[6px] text-xs font-semibold font-inter capitalize transition-base',
                  view === v
                    ? 'bg-[var(--surface)] text-[var(--text)] shadow-[var(--shadow-sm)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text)]',
                ].join(' ')}
              >
                {v}
              </button>
            ))}
          </div>

          {!isGuest && (
            <Button variant="primary" size="sm" onClick={() => setShowAdd(true)}>
              <Plus className="w-4 h-4" aria-hidden="true" /> Event
            </Button>
          )}
        </div>
      </div>

      {/* Month or Week Grid */}
      {(view === 'month' || view === 'week') && (
        <Card>
          <div className="grid grid-cols-7 gap-1 mb-2">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
              <div key={d} className="text-center text-[10px] font-semibold uppercase text-[var(--text-muted)] font-inter">
                {d}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-1">
            {(view === 'month' ? monthCells : weekDays).map((day, idx) => {
              if (!day) return <div key={`empty-${idx}`} />;
              const ds = toDateStr(day);
              const dayEvents = data.events.filter((e) => e.occurrenceDate === ds);
              const dayAway = data.awayOverlays.filter(
                (a) => ds >= new Date(a.from).toISOString().slice(0, 10) && ds <= new Date(a.to).toISOString().slice(0, 10)
              );
              const dayBills = data.billOverlays.filter(
                (b) => new Date(b.dueDate).toISOString().slice(0, 10) === ds
              );
              const dayColony = (data.colonyEventOverlays || []).filter(
                (c) => new Date(c.startAt).toISOString().slice(0, 10) === ds
              );

              return (
                <div
                  key={ds}
                  className="min-h-[68px] p-1 rounded-[8px] border border-[var(--border)] bg-[var(--surface)] flex flex-col gap-0.5 overflow-hidden"
                >
                  <span className="text-[11px] font-space-mono text-[var(--text-muted)]">{day.getDate()}</span>
                  {dayEvents.slice(0, 2).map((ev, eIdx) => (
                    <button
                      key={`${ev._id}-${eIdx}`}
                      type="button"
                      onClick={() => setActiveEvent(ev)}
                      className="text-left text-[10px] font-inter font-semibold px-1 py-0.5 rounded bg-[color-mix(in_srgb,var(--accent)_16%,transparent)] text-[var(--accent)] truncate"
                    >
                      {ev.title}
                    </button>
                  ))}
                  {dayColony.slice(0, 1).map((ce) => (
                    <span
                      key={ce._id}
                      className="text-[10px] font-inter px-1 py-0.5 rounded bg-[color-mix(in_srgb,var(--success)_18%,transparent)] text-[var(--success)] truncate"
                    >
                      Colony: {ce.title}
                    </span>
                  ))}
                  {dayBills.slice(0, 1).map((b) => (
                    <span
                      key={b.instanceId}
                      className="text-[10px] font-inter px-1 py-0.5 rounded bg-[color-mix(in_srgb,var(--danger)_12%,transparent)] text-[var(--danger)] truncate"
                    >
                      Bill: {b.name}
                    </span>
                  ))}
                  {dayAway.length > 0 && (
                    <span className="text-[10px] font-inter px-1 py-0.5 rounded bg-[color-mix(in_srgb,var(--warning)_20%,transparent)] text-[var(--text)] truncate">
                      {dayAway.length} away
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </Card>
      )}

      {/* Agenda View (also shows overlays clearly) */}
      {view === 'agenda' && (
        <div className="flex flex-col gap-3">
          {data.events.length === 0 && data.billOverlays.length === 0 && data.awayOverlays.length === 0 ? (
            <Card>
              <EmptyState title="Nothing scheduled" description="No events, bills, or away periods in this range." />
            </Card>
          ) : (
            <>
              {data.events.map((ev, idx) => (
                <Card key={`${ev._id}-${idx}`} className="cursor-pointer" onClick={() => setActiveEvent(ev)}>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="text-base font-semibold text-[var(--text)] font-inter">{ev.title}</h3>
                        {ev.recurrence !== 'none' && <Badge variant="accent">{ev.recurrence}</Badge>}
                      </div>
                      <p className="text-xs font-space-mono text-[var(--text-muted)] mt-1">
                        {new Date(ev.occurrenceStartAt).toLocaleString()}
                      </p>
                      {ev.location && (
                        <p className="flex items-center gap-1 text-xs text-[var(--text-muted)] font-inter mt-1">
                          <MapPin className="w-3 h-3" aria-hidden="true" /> {ev.location}
                        </p>
                      )}
                    </div>
                    <Badge variant="neutral">
                      {(ev.rsvps || []).filter((r) => r.status === 'going').length} going
                    </Badge>
                  </div>
                </Card>
              ))}

              {data.billOverlays.map((b) => (
                <Card key={b.instanceId}>
                  <div className="flex items-center justify-between">
                    <div>
                      <Badge variant="danger">Bill due</Badge>
                      <p className="text-sm font-semibold text-[var(--text)] font-inter mt-1">{b.name}</p>
                    </div>
                    <div className="text-right font-space-mono text-xs text-[var(--text)]">
                      <p>{new Date(b.dueDate).toLocaleDateString()}</p>
                      {b.amountMinor !== null && <p>{formatMinor(b.amountMinor, b.currency)}</p>}
                    </div>
                  </div>
                </Card>
              ))}

              {data.awayOverlays.map((a) => (
                <Card key={a._id}>
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Badge variant="warning">Away</Badge>
                      <span className="text-sm font-semibold text-[var(--text)] font-inter">{a.name}</span>
                    </div>
                    <span className="text-xs font-space-mono text-[var(--text-muted)]">
                      {new Date(a.from).toLocaleDateString()} → {new Date(a.to).toLocaleDateString()}
                    </span>
                  </div>
                </Card>
              ))}
            </>
          )}
        </div>
      )}

      {/* Create Event Modal */}
      {showAdd && (
        <Modal title="Schedule Event" onClose={() => setShowAdd(false)} size="md">
          <form onSubmit={handleCreate} className="flex flex-col gap-3" noValidate>
            {error && <FormMessage kind="error">{error}</FormMessage>}
            <Input label="Title" placeholder="e.g. House dinner" value={title} onChange={(e) => setTitle(e.target.value)} required />
            <div className="grid grid-cols-2 gap-3">
              <Input label="Start" type="datetime-local" value={startAt} onChange={(e) => setStartAt(e.target.value)} required />
              <Input label="End (optional)" type="datetime-local" value={endAt} onChange={(e) => setEndAt(e.target.value)} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Input label="Location (optional)" placeholder="Living room / Cafe" value={location} onChange={(e) => setLocation(e.target.value)} />
              <div className="flex flex-col gap-1">
                <label htmlFor="ev-rec" className="text-xs font-semibold text-[var(--text-muted)] font-inter">Repeat</label>
                <select
                  id="ev-rec"
                  value={recurrence}
                  onChange={(e) => setRecurrence(e.target.value)}
                  className="min-h-[44px] rounded-[8px] border border-[var(--border)] px-3 py-2 text-sm font-inter bg-[var(--surface)] text-[var(--text)]"
                >
                  <option value="none">Does not repeat</option>
                  <option value="daily">Daily</option>
                  <option value="weekly">Weekly</option>
                  <option value="monthly">Monthly</option>
                </select>
              </div>
            </div>
            <label className="flex items-center gap-2 text-sm font-inter text-[var(--text)] cursor-pointer">
              <input type="checkbox" checked={allDay} onChange={(e) => setAllDay(e.target.checked)} className="w-4 h-4 accent-[var(--accent)]" />
              All-day event
            </label>

            {/* Guests */}
            <div className="p-3 rounded-[8px] bg-[var(--surface-subtle)] flex flex-col gap-2">
              <span className="text-xs font-semibold text-[var(--text-muted)] font-inter">Add outside guests (optional)</span>
              <div className="flex gap-2">
                <Input placeholder="Guest name" value={guestName} onChange={(e) => setGuestName(e.target.value)} />
                <div className="w-20">
                  <Input type="number" min="1" max="50" value={guestCount} onChange={(e) => setGuestCount(e.target.value)} />
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  size="md"
                  onClick={() => {
                    if (!guestName.trim()) return;
                    setGuests((g) => [...g, { name: guestName.trim(), count: Number(guestCount) || 1 }]);
                    setGuestName('');
                    setGuestCount('1');
                  }}
                >
                  Add
                </Button>
              </div>
              {guests.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {guests.map((g, i) => (
                    <Badge key={i} variant="neutral">{g.name} (+{g.count})</Badge>
                  ))}
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="ghost" onClick={() => setShowAdd(false)}>Cancel</Button>
              <Button type="submit" variant="primary" loading={saving}>Save Event</Button>
            </div>
          </form>
        </Modal>
      )}

      {/* Event Detail Modal */}
      {activeEvent && (
        <Modal title={activeEvent.title} onClose={() => setActiveEvent(null)} size="md">
          <div className="flex flex-col gap-4">
            <p className="text-xs font-space-mono text-[var(--text-muted)]">
              {new Date(activeEvent.occurrenceStartAt).toLocaleString()}
              {activeEvent.location ? ` · ${activeEvent.location}` : ''}
            </p>
            {activeEvent.description && <p className="text-sm font-inter text-[var(--text)]">{activeEvent.description}</p>}

            {!isGuest && (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-[var(--text-muted)] font-inter">Your RSVP:</span>
                {['going', 'maybe', 'declined'].map((st) => {
                  const mine = (activeEvent.rsvps || []).find((r) => String(r.userId?._id || r.userId) === String(currentUserId))?.status;
                  return (
                    <Button
                      key={st}
                      size="sm"
                      variant={mine === st ? 'primary' : 'secondary'}
                      onClick={() => handleRsvp(activeEvent._id, st)}
                    >
                      {st}
                    </Button>
                  );
                })}
              </div>
            )}

            {activeEvent.guests?.length > 0 && (
              <div className="flex items-center gap-1.5 flex-wrap text-xs font-inter text-[var(--text-muted)]">
                <Users className="w-3.5 h-3.5" aria-hidden="true" />
                Guests: {activeEvent.guests.map((g) => `${g.name} (${g.count})`).join(', ')}
              </div>
            )}

            <ReactionBar houseId={houseId} entityType="event" entityId={activeEvent._id} />
            <CommentThread houseId={houseId} entityType="event" entityId={activeEvent._id} />

            {(isAdmin || String(activeEvent.createdBy?._id || activeEvent.createdBy) === String(currentUserId)) && (
              <div className="flex justify-end pt-2 border-t border-[var(--border)]">
                <Button variant="danger" size="sm" onClick={() => handleDelete(activeEvent._id)}>
                  <Trash2 className="w-4 h-4" aria-hidden="true" /> Delete Event
                </Button>
              </div>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
};

export default SharedCalendarSection;
