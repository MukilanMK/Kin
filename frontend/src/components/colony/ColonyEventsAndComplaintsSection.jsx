import React, { useState, useEffect, useCallback } from 'react';
import { Calendar, ShieldAlert, Plus } from 'lucide-react';
import api from '../../api';
import {
  Card, SectionLabel, Button, Input, Badge, EmptyState, useToast,
} from '../ui/index.js';

const ColonyEventsAndComplaintsSection = ({ communityId, myRole }) => {
  const toast = useToast();
  const [events, setEvents] = useState([]);
  const [complaints, setComplaints] = useState([]);
  const [statusFilter, setStatusFilter] = useState('');

  const [showEv, setShowEv] = useState(false);
  const [evTitle, setEvTitle] = useState('');
  const [evStart, setEvStart] = useState('');
  const [evLoc, setEvLoc] = useState('');

  const [showComp, setShowComp] = useState(false);
  const [cTitle, setCTitle] = useState('');
  const [cCat, setCCat] = useState('other');
  const [cDesc, setCDesc] = useState('');

  const canManageEvents = myRole === 'colony_admin' || myRole === 'house_rep';
  const isColonyAdmin = myRole === 'colony_admin';

  const load = useCallback(async () => {
    if (!communityId) return;
    try {
      const [evRes, compRes] = await Promise.all([
        api.get(`/community/${communityId}/events`),
        api.get(`/community/${communityId}/complaints`, {
          params: statusFilter ? { status: statusFilter } : undefined,
        }),
      ]);
      setEvents(evRes.data?.events || []);
      setComplaints(compRes.data?.complaints || []);
    } catch {
      // ignore
    }
  }, [communityId, statusFilter]);

  useEffect(() => {
    load();
  }, [load]);

  const handleCreateEvent = async (e) => {
    e.preventDefault();
    if (!evTitle.trim() || !evStart) return;
    try {
      await api.post(`/community/${communityId}/events`, {
        title: evTitle.trim(),
        startAt: new Date(evStart).toISOString(),
        location: evLoc.trim(),
      });
      toast.push('Colony event scheduled', 'success');
      setShowEv(false);
      setEvTitle('');
      setEvLoc('');
      await load();
    } catch (err) {
      toast.push(err.response?.data?.message || 'Failed to create event', 'error');
    }
  };

  const handleRsvp = async (eventId, status) => {
    try {
      await api.post(`/community/${communityId}/events/${eventId}/rsvp`, { status });
      toast.push(`House RSVP: ${status}`, 'success');
      await load();
    } catch (err) {
      toast.push(err.response?.data?.message || 'RSVP failed', 'error');
    }
  };

  const handleVolunteer = async (eventId) => {
    try {
      await api.post(`/community/${communityId}/events/${eventId}/volunteer`, { role: 'Volunteer' });
      toast.push('Updated volunteer sign-up', 'success');
      await load();
    } catch {
      toast.push('Could not update volunteer', 'error');
    }
  };

  const handleCreateComplaint = async (e) => {
    e.preventDefault();
    if (!cTitle.trim() || !cDesc.trim()) return;
    try {
      await api.post(`/community/${communityId}/complaints`, {
        title: cTitle.trim(),
        category: cCat,
        description: cDesc.trim(),
      });
      toast.push('Request submitted to colony admin', 'success');
      setShowComp(false);
      setCTitle('');
      setCDesc('');
      await load();
    } catch (err) {
      toast.push(err.response?.data?.message || 'Could not submit request', 'error');
    }
  };

  const handleComplaintStatus = async (complaintId, status) => {
    try {
      await api.patch(`/community/${communityId}/complaints/${complaintId}/status`, { status });
      toast.push(`Updated status to ${status.replace('_', ' ')}`, 'success');
      await load();
    } catch {
      toast.push('Could not update status', 'error');
    }
  };

  return (
    <div className="flex flex-col gap-8">
      {/* Events */}
      <section className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <SectionLabel>Colony Events</SectionLabel>
          {canManageEvents && (
            <Button variant={showEv ? 'ghost' : 'primary'} size="sm" onClick={() => setShowEv((v) => !v)}>
              {showEv ? 'Cancel' : <><Plus className="w-4 h-4" aria-hidden="true" /> Event</>}
            </Button>
          )}
        </div>

        {showEv && (
          <Card>
            <form onSubmit={handleCreateEvent} className="flex flex-col gap-3">
              <Input label="Event title" value={evTitle} onChange={(e) => setEvTitle(e.target.value)} required />
              <div className="grid sm:grid-cols-2 gap-3">
                <Input label="Start" type="datetime-local" value={evStart} onChange={(e) => setEvStart(e.target.value)} required />
                <Input label="Location" value={evLoc} onChange={(e) => setEvLoc(e.target.value)} />
              </div>
              <Button type="submit" variant="primary" size="sm" className="self-end">Schedule</Button>
            </form>
          </Card>
        )}

        {events.length === 0 ? (
          <Card><EmptyState icon={<Calendar className="w-7 h-7" />} title="No colony events" description="Festivals, cleanups, and community meetings appear here." /></Card>
        ) : (
          <div className="flex flex-col gap-3">
            {events.map((ev) => (
              <Card key={ev._id}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h3 className="text-base font-semibold text-[var(--text)] font-inter">{ev.title}</h3>
                    <p className="text-xs font-space-mono text-[var(--text-muted)] mt-1">
                      {new Date(ev.startAt).toLocaleString()} {ev.location ? `· ${ev.location}` : ''}
                    </p>
                    <p className="text-xs font-inter text-[var(--text-muted)] mt-1">
                      Volunteers: {ev.volunteers?.length || 0} · House RSVPs: {ev.rsvps?.length || 0}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {canManageEvents && (
                      <Button size="sm" variant="secondary" onClick={() => handleRsvp(ev._id, 'going')}>
                        House Going
                      </Button>
                    )}
                    <Button size="sm" variant="ghost" onClick={() => handleVolunteer(ev._id)}>
                      Volunteer
                    </Button>
                  </div>
                </div>
              </Card>
            ))}
          </div>
        )}
      </section>

      {/* Complaints */}
      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <SectionLabel>Complaints & Requests</SectionLabel>
          <div className="flex items-center gap-2">
            <select
              aria-label="Filter complaints"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="min-h-[36px] rounded-[8px] border border-[var(--border)] px-2.5 py-1 text-xs font-inter bg-[var(--surface)] text-[var(--text)]"
            >
              <option value="">All statuses</option>
              <option value="open">Open</option>
              <option value="acknowledged">Acknowledged</option>
              <option value="in_progress">In progress</option>
              <option value="resolved">Resolved</option>
            </select>
            <Button variant={showComp ? 'ghost' : 'primary'} size="sm" onClick={() => setShowComp((v) => !v)}>
              {showComp ? 'Cancel' : <><Plus className="w-4 h-4" aria-hidden="true" /> Submit Request</>}
            </Button>
          </div>
        </div>

        {showComp && (
          <Card>
            <form onSubmit={handleCreateComplaint} className="flex flex-col gap-3">
              <div className="grid sm:grid-cols-2 gap-3">
                <Input label="Title" value={cTitle} onChange={(e) => setCTitle(e.target.value)} required />
                <div className="flex flex-col gap-1">
                  <label htmlFor="comp-cat" className="text-xs font-semibold text-[var(--text-muted)] font-inter">Category</label>
                  <select
                    id="comp-cat"
                    value={cCat}
                    onChange={(e) => setCCat(e.target.value)}
                    className="min-h-[44px] rounded-[8px] border border-[var(--border)] px-3 py-2 text-sm font-inter bg-[var(--surface)] text-[var(--text)]"
                  >
                    {['security', 'water', 'electricity', 'cleanliness', 'parking', 'noise', 'other'].map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
              </div>
              <Input label="Description" multiline value={cDesc} onChange={(e) => setCDesc(e.target.value)} required />
              <Button type="submit" variant="primary" size="sm" className="self-end">Submit</Button>
            </form>
          </Card>
        )}

        {complaints.length === 0 ? (
          <Card><EmptyState icon={<ShieldAlert className="w-7 h-7" />} title="No complaints" description="Community issues and maintenance requests appear here." /></Card>
        ) : (
          <div className="flex flex-col gap-3">
            {complaints.map((c) => (
              <Card key={c._id}>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-base font-semibold text-[var(--text)] font-inter">{c.title}</h3>
                      <Badge variant="neutral">{c.category}</Badge>
                      <Badge variant={c.status === 'resolved' ? 'success' : c.status === 'open' ? 'danger' : 'warning'}>
                        {c.status.replace('_', ' ')}
                      </Badge>
                    </div>
                    <p className="text-sm text-[var(--text-muted)] font-inter mt-1">{c.description}</p>
                    <p className="text-xs text-[var(--text-muted)] font-inter mt-1.5">
                      {c.houseId?.houseName || 'House'} · {c.submittedBy?.name || 'Member'}
                    </p>
                  </div>
                  {isColonyAdmin && (
                    <select
                      aria-label={`Status for ${c.title}`}
                      value={c.status}
                      onChange={(e) => handleComplaintStatus(c._id, e.target.value)}
                      className="rounded-[8px] border border-[var(--border)] px-2 py-1 text-xs font-inter bg-[var(--surface)] text-[var(--text)]"
                    >
                      <option value="open">open</option>
                      <option value="acknowledged">acknowledged</option>
                      <option value="in_progress">in_progress</option>
                      <option value="resolved">resolved</option>
                    </select>
                  )}
                </div>
              </Card>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};

export default ColonyEventsAndComplaintsSection;
