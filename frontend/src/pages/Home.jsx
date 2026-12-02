import React, { useState, useEffect, useContext } from 'react';
import { Trash2, Edit2, ChevronLeft, ChevronRight, Plus, X } from 'lucide-react';
import { AuthContext } from '../context/AuthContext';
import api from '../api';
import {
  PageContainer, Card, SectionLabel, Avatar, Button,
  IconButton, Input, Badge, EmptyState, Skeleton,
} from '../components/ui/index.js';

/* ─── Helpers ───────────────────────────────────────────────────────────────── */
const getDaysInMonth  = (y, m) => new Date(y, m + 1, 0).getDate();
const getFirstDay     = (y, m) => new Date(y, m, 1).getDay();
const padDate = (n)  => String(n).padStart(2, '0');

const EVENT_COLORS = {
  reminder: 'bg-[var(--danger)]',
  memory:   'bg-[var(--warning)]',
};

/* ─── Component ─────────────────────────────────────────────────────────────── */
const Home = () => {
  const { user } = useContext(AuthContext);
  const [house, setHouse]               = useState(null);
  const [pendingMembers, setPendingMembers] = useState([]);
  const [noteText, setNoteText]         = useState('');
  const [currentDate, setCurrentDate]   = useState(new Date());
  const [showEventModal, setShowEventModal] = useState(false);
  const [selectedDateStr, setSelectedDateStr] = useState('');
  const [selectedDayEvents, setSelectedDayEvents] = useState([]);
  const [eventFormData, setEventFormData] = useState({ title: '', type: 'memory', id: null });

  useEffect(() => {
    if (user?.houseId) {
      api.get(`/house/${user.houseId}`)
        .then((res) => { setHouse(res.data); setPendingMembers(res.data.pendingMembers || []); })
        .catch(console.error);
    }
  }, [user]);

  /* ── Admin actions ──────────────────────────────────────────────────────── */
  const handleApprove = async (userId, approve) => {
    try {
      const res = await api.post(`/house/${user.houseId}/approve-member`, { userId, approve });
      setHouse(res.data); setPendingMembers(res.data.pendingMembers || []);
    } catch (err) { console.error(err); }
  };

  /* ── Sticky notes ───────────────────────────────────────────────────────── */
  const handleAddNote = async (e) => {
    e.preventDefault();
    if (!noteText.trim()) return;
    try {
      const res = await api.post(`/house/${user.houseId}/notes`, { message: noteText });
      setHouse(res.data); setNoteText('');
    } catch (err) { console.error(err); }
  };

  const handleDeleteNote = async (noteId) => {
    try {
      const res = await api.delete(`/house/${user.houseId}/notes/${noteId}`);
      setHouse(res.data);
    } catch (err) { console.error(err); }
  };

  /* ── Calendar ───────────────────────────────────────────────────────────── */
  const year      = currentDate.getFullYear();
  const month     = currentDate.getMonth();
  const daysCount = getDaysInMonth(year, month);
  const firstDay  = getFirstDay(year, month);
  const monthName = currentDate.toLocaleString('default', { month: 'long' });

  const calendarDays = [];
  for (let i = 0; i < firstDay; i++) calendarDays.push(null);
  for (let i = 1; i <= daysCount; i++) calendarDays.push(i);

  const formatDayStr = (d) =>
    `${year}-${padDate(month + 1)}-${padDate(d)}`;

  const handleDayClick = (d) => {
    const dateStr = formatDayStr(d);
    setSelectedDateStr(dateStr);
    setSelectedDayEvents(house?.calendarEvents?.filter((e) => e.date === dateStr) || []);
    setEventFormData({ title: '', type: 'memory', id: null });
    setShowEventModal(true);
  };

  const handleEditClick = (ev) => {
    setEventFormData({ title: ev.title, type: ev.type, id: ev._id });
  };

  const handleSaveEvent = async (e) => {
    e.preventDefault();
    try {
      let updatedHouse;
      if (eventFormData.id) {
        const res = await api.put(`/house/${user.houseId}/calendar/${eventFormData.id}`, {
          title: eventFormData.title, type: eventFormData.type,
        });
        updatedHouse = res.data;
      } else {
        const res = await api.post(`/house/${user.houseId}/calendar`, {
          date: selectedDateStr, title: eventFormData.title, type: eventFormData.type,
        });
        updatedHouse = res.data;
      }
      setHouse(updatedHouse);
      setSelectedDayEvents(updatedHouse.calendarEvents?.filter((ev) => ev.date === selectedDateStr) || []);
      setEventFormData({ title: '', type: 'memory', id: null });
    } catch (err) { console.error(err); }
  };

  const handleDeleteEvent = async (eventId) => {
    try {
      const res = await api.delete(`/house/${user.houseId}/calendar/${eventId}`);
      setHouse(res.data);
      setSelectedDayEvents(res.data.calendarEvents?.filter((ev) => ev.date === selectedDateStr) || []);
    } catch (err) { console.error(err); }
  };

  /* ── Loading skeleton ───────────────────────────────────────────────────── */
  if (!house) {
    return (
      <PageContainer>
        <div className="flex flex-col gap-6">
          <Skeleton className="h-8 w-48" />
          <div className="flex gap-3">
            {[1,2,3].map(i => <Skeleton key={i} className="h-14 w-14" rounded="full" />)}
          </div>
          <Skeleton className="h-64 w-full" />
        </div>
      </PageContainer>
    );
  }

  const isAdmin   = user._id === house.adminId;

  return (
    <PageContainer>
      <div className="flex flex-col gap-8">

        {/* ── House header ─────────────────────────────────────────────── */}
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

        {/* ── Members ──────────────────────────────────────────────────── */}
        <section aria-labelledby="members-heading">
          <SectionLabel id="members-heading" className="mb-3">House Members</SectionLabel>
          <div className="flex flex-wrap gap-4">
            {house.members.map((m) => (
              <div key={m._id} className="flex flex-col items-center gap-1.5">
                <div className="relative">
                  <Avatar name={m.name} size="lg" />
                  {house.adminId === m._id && (
                    <span className="absolute -top-1 -right-1">
                      <Badge variant="accent" className="text-[9px] px-1 py-0">admin</Badge>
                    </span>
                  )}
                </div>
                <span className="text-xs text-[var(--text-muted)] font-inter">{m.name}</span>
              </div>
            ))}
          </div>
        </section>

        {/* ── Pending join requests (admin only) ───────────────────────── */}
        {isAdmin && pendingMembers.length > 0 && (
          <Card>
            <SectionLabel className="mb-3">Pending Join Requests</SectionLabel>
            <div className="flex flex-col divide-y divide-[var(--border)]">
              {pendingMembers.map((m) => (
                <div key={m._id} className="flex items-center justify-between py-3 gap-4">
                  <div className="flex items-center gap-3">
                    <Avatar name={m.name} size="sm" />
                    <div>
                      <p className="text-sm font-semibold text-[var(--text)] font-inter">{m.name}</p>
                      <p className="text-xs text-[var(--text-muted)] font-inter">@{m.username} · {m.email}</p>
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <Button size="sm" variant="primary"    onClick={() => handleApprove(m._id, true)}>Approve</Button>
                    <Button size="sm" variant="danger"     onClick={() => handleApprove(m._id, false)}>Reject</Button>
                  </div>
                </div>
              ))}
            </div>
          </Card>
        )}

        {/* ── Calendar ─────────────────────────────────────────────────── */}
        <Card>
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-semibold text-[var(--text)] font-inter">
              {monthName} {year}
            </h2>
            <div className="flex gap-1">
              <IconButton label="Previous month" size="sm" onClick={() => setCurrentDate(new Date(year, month - 1, 1))}>
                <ChevronLeft className="w-4 h-4" />
              </IconButton>
              <IconButton label="Next month" size="sm" onClick={() => setCurrentDate(new Date(year, month + 1, 1))}>
                <ChevronRight className="w-4 h-4" />
              </IconButton>
            </div>
          </div>

          {/* Day-of-week headers */}
          <div className="grid grid-cols-7 mb-1" role="row">
            {['S','M','T','W','T','F','S'].map((d, i) => (
              <div key={i} className="text-center text-[10px] font-semibold text-[var(--text-muted)] font-inter uppercase py-1">
                {d}
              </div>
            ))}
          </div>

          {/* Days */}
          <div className="grid grid-cols-7 gap-y-1">
            {calendarDays.map((d, i) => {
              if (!d) return <div key={`e-${i}`} aria-hidden="true" />;
              const dateStr   = formatDayStr(d);
              const dayEvents = house.calendarEvents?.filter((e) => e.date === dateStr) || [];
              const isToday   = new Date().toDateString() === new Date(year, month, d).toDateString();

              return (
                <button
                  key={d}
                  onClick={() => handleDayClick(d)}
                  aria-label={`${monthName} ${d}${dayEvents.length ? `, ${dayEvents.length} event${dayEvents.length > 1 ? 's' : ''}` : ''}`}
                  className={[
                    'relative flex flex-col items-center py-1.5 rounded-[6px] transition-base',
                    'hover:bg-[var(--surface-subtle)] focus-visible:outline-2 focus-visible:outline-[var(--accent)]',
                    isToday ? 'bg-[color-mix(in_srgb,var(--accent)_12%,transparent)] font-bold' : '',
                  ].join(' ')}
                >
                  <span className={`text-sm font-inter ${isToday ? 'text-[var(--accent)]' : 'text-[var(--text)]'}`}>
                    {d}
                  </span>
                  {dayEvents.length > 0 && (
                    <div className="flex gap-0.5 mt-0.5">
                      {dayEvents.slice(0, 3).map((ev, idx) => (
                        <span
                          key={idx}
                          className={`w-1.5 h-1.5 rounded-full ${EVENT_COLORS[ev.type] || 'bg-[var(--text-muted)]'}`}
                        />
                      ))}
                    </div>
                  )}
                </button>
              );
            })}
          </div>

          {/* Legend */}
          <div className="flex gap-4 mt-4 pt-3 border-t border-[var(--border)]">
            <div className="flex items-center gap-1.5 text-xs text-[var(--text-muted)] font-inter">
              <span className="w-2 h-2 rounded-full bg-[var(--danger)]" /> reminder
            </div>
            <div className="flex items-center gap-1.5 text-xs text-[var(--text-muted)] font-inter">
              <span className="w-2 h-2 rounded-full bg-[var(--warning)]" /> memory
            </div>
          </div>
        </Card>

        {/* ── Sticky notes board ───────────────────────────────────────── */}
        <section aria-labelledby="notes-heading">
          <SectionLabel id="notes-heading" className="mb-3">Kin Notes</SectionLabel>

          {/* Add note */}
          <form onSubmit={handleAddNote} className="flex gap-2 mb-5" aria-label="Add a note">
            <input
              type="text"
              className="flex-1 rounded-[8px] border border-[var(--border)] px-3 py-2 text-sm font-inter bg-[var(--surface)] text-[var(--text)] placeholder:text-[var(--text-muted)] focus-visible:outline-2 focus-visible:outline-[var(--accent)] transition-base"
              placeholder="Write a note for the house…"
              value={noteText}
              onChange={(e) => setNoteText(e.target.value)}
              required
            />
            <Button type="submit" variant="primary" size="sm" aria-label="Pin note">
              <Plus className="w-4 h-4" /> Pin
            </Button>
          </form>

          {house.stickyNotes?.length > 0 ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
              {house.stickyNotes.map((note, i) => (
                <div
                  key={note._id}
                  className={`sticky-note ${i % 2 === 0 ? 'sticky-note-tilt-l' : 'sticky-note-tilt-r'} flex flex-col justify-between`}
                >
                  <p className="flex-1 text-[#3A3010] font-caveat text-lg leading-snug">{note.message}</p>
                  <div className="flex justify-between items-end mt-3">
                    <span className="text-[10px] font-inter text-[#3A3010]/60">
                      — {note.author?.name || 'Someone'}
                    </span>
                    <IconButton
                      label="Delete note"
                      variant="ghost"
                      size="sm"
                      onClick={() => handleDeleteNote(note._id)}
                      className="text-[#3A3010]/50 hover:text-[#3A3010]"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </IconButton>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState
              title="No notes yet"
              body="Pin a quick message for everyone in the house."
            />
          )}
        </section>
      </div>

      {/* ── Calendar event modal ──────────────────────────────────────── */}
      {showEventModal && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="absolute inset-0 bg-black/40 backdrop-blur-[2px]" onClick={() => setShowEventModal(false)} />
          <div className="relative w-full sm:max-w-sm bg-[var(--surface)] rounded-t-[16px] sm:rounded-[12px] shadow-[var(--shadow-lg)] flex flex-col max-h-[90dvh] overflow-y-auto">

            {/* Modal header */}
            <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--border)]">
              <div>
                <p className="text-xs text-[var(--text-muted)] font-inter uppercase tracking-wider">Events</p>
                <h2 className="text-base font-semibold text-[var(--text)] font-inter font-space-mono">{selectedDateStr}</h2>
              </div>
              <IconButton label="Close" size="sm" onClick={() => setShowEventModal(false)}>
                <X className="w-4 h-4" />
              </IconButton>
            </div>

            <div className="px-5 py-4 flex flex-col gap-5">
              {/* Existing events */}
              {selectedDayEvents.length > 0 ? (
                <div className="flex flex-col gap-3">
                  {selectedDayEvents.map((ev) => (
                    <div key={ev._id} className="flex items-start justify-between gap-3 pb-3 border-b border-[var(--border)]">
                      <div className="flex flex-col gap-1">
                        <Badge variant={ev.type === 'reminder' ? 'danger' : 'warning'}>{ev.type}</Badge>
                        <p className="text-sm font-semibold text-[var(--text)] font-inter">{ev.title}</p>
                      </div>
                      <div className="flex gap-1">
                        <IconButton label="Edit event" size="sm" onClick={() => handleEditClick(ev)}>
                          <Edit2 className="w-3.5 h-3.5" />
                        </IconButton>
                        <IconButton label="Delete event" variant="danger" size="sm" onClick={() => handleDeleteEvent(ev._id)}>
                          <Trash2 className="w-3.5 h-3.5" />
                        </IconButton>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-[var(--text-muted)] font-inter italic">Nothing planned for this day.</p>
              )}

              {/* Add / edit form */}
              <form onSubmit={handleSaveEvent} className="flex flex-col gap-3 pt-3 border-t border-[var(--border)]">
                <p className="text-sm font-semibold text-[var(--text)] font-inter">
                  {eventFormData.id ? 'Edit Event' : 'Add Event'}
                </p>
                <Input
                  type="text"
                  placeholder="What's happening?"
                  value={eventFormData.title}
                  onChange={(e) => setEventFormData({ ...eventFormData, title: e.target.value })}
                  required
                />
                <div className="flex gap-4">
                  {['memory', 'reminder'].map((t) => (
                    <label key={t} className="flex items-center gap-2 text-sm font-inter text-[var(--text)] cursor-pointer">
                      <input
                        type="radio"
                        name="event-type"
                        value={t}
                        checked={eventFormData.type === t}
                        onChange={() => setEventFormData({ ...eventFormData, type: t })}
                        className="accent-[var(--accent)]"
                      />
                      {t}
                    </label>
                  ))}
                </div>
                <div className="flex gap-2 justify-end">
                  {eventFormData.id && (
                    <Button type="button" variant="ghost" size="sm" onClick={() => setEventFormData({ title: '', type: 'memory', id: null })}>
                      Cancel
                    </Button>
                  )}
                  <Button type="submit" variant="primary" size="sm">
                    {eventFormData.id ? 'Save' : 'Add'}
                  </Button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}
    </PageContainer>
  );
};

export default Home;
