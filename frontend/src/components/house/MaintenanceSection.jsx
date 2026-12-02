import React, { useState, useEffect, useCallback } from 'react';
import { Wrench, Phone, Plus, Trash2, CheckCircle2, MessageSquare } from 'lucide-react';
import api from '../../api';
import { useCurrency } from '../../context/CurrencyContext';
import { toMinor } from '../../utils/money';
import {
  Card, SectionLabel, Button, Input, Badge, IconButton, Modal, EmptyState, useToast,
} from '../ui/index.js';
import CommentThread from '../CommentThread';
import ReactionBar from '../ReactionBar';

const STATUS_BADGE = {
  reported: 'danger',
  scheduled: 'warning',
  fixed: 'success',
};

const MaintenanceSection = ({ houseId, baseCurrency = 'INR', myRole = 'member' }) => {
  const { formatMinor } = useCurrency();
  const toast = useToast();
  const [data, setData] = useState({ logs: [], vendors: [], services: [] });
  const [issue, setIssue] = useState('');
  const [costMajor, setCostMajor] = useState('');
  const [vendorId, setVendorId] = useState('');
  const [notes, setNotes] = useState('');
  const [showAddLog, setShowAddLog] = useState(false);

  const [vName, setVName] = useState('');
  const [vTrade, setVTrade] = useState('');
  const [vPhone, setVPhone] = useState('');

  const [sTitle, setSTitle] = useState('');
  const [sInterval, setSInterval] = useState('180');
  const [sDue, setSDue] = useState('');

  const [activeEntry, setActiveEntry] = useState(null);
  const isGuest = myRole === 'guest';

  const load = useCallback(async () => {
    if (!houseId) return;
    try {
      const res = await api.get(`/houses/${houseId}/maintenance`);
      setData(res.data || { logs: [], vendors: [], services: [] });
    } catch {
      // ignore
    }
  }, [houseId]);

  useEffect(() => {
    load();
  }, [load]);

  const handleAddLog = async (e) => {
    e.preventDefault();
    if (!issue.trim()) return;
    try {
      await api.post(`/houses/${houseId}/maintenance`, {
        issue: issue.trim(),
        costMinor: costMajor ? toMinor(Number(costMajor), baseCurrency) : 0,
        vendorId: vendorId || null,
        notes: notes.trim(),
      });
      toast.push('Maintenance entry logged', 'success');
      setIssue('');
      setCostMajor('');
      setVendorId('');
      setNotes('');
      setShowAddLog(false);
      await load();
    } catch (err) {
      toast.push(err.response?.data?.message || 'Could not save entry', 'error');
    }
  };

  const handleStatusChange = async (entryId, status) => {
    try {
      await api.patch(`/houses/${houseId}/maintenance/${entryId}`, { status });
      await load();
    } catch {
      toast.push('Could not update status', 'error');
    }
  };

  const handleAddVendor = async (e) => {
    e.preventDefault();
    if (!vName.trim() || !vTrade.trim() || !vPhone.trim()) return;
    try {
      await api.post(`/houses/${houseId}/maintenance/vendors`, {
        name: vName.trim(),
        trade: vTrade.trim(),
        phone: vPhone.trim(),
      });
      setVName('');
      setVTrade('');
      setVPhone('');
      toast.push('Vendor added', 'success');
      await load();
    } catch {
      toast.push('Could not add vendor', 'error');
    }
  };

  const handleAddService = async (e) => {
    e.preventDefault();
    if (!sTitle.trim() || !sDue) return;
    try {
      await api.post(`/houses/${houseId}/maintenance/services`, {
        title: sTitle.trim(),
        intervalDays: Number(sInterval) || 180,
        nextDueDate: sDue,
      });
      setSTitle('');
      setSDue('');
      toast.push('Service reminder added', 'success');
      await load();
    } catch {
      toast.push('Could not add reminder', 'error');
    }
  };

  const handleCompleteService = async (serviceId) => {
    try {
      await api.post(`/houses/${houseId}/maintenance/services/${serviceId}/complete`);
      toast.push('Service marked complete & next date scheduled', 'success');
      await load();
    } catch {
      toast.push('Could not update service', 'error');
    }
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Repair Logs */}
      <section className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <SectionLabel>Repair & Maintenance Log</SectionLabel>
          {!isGuest && (
            <Button variant={showAddLog ? 'ghost' : 'primary'} size="sm" onClick={() => setShowAddLog((v) => !v)}>
              {showAddLog ? 'Cancel' : <><Plus className="w-4 h-4" aria-hidden="true" /> Log Issue</>}
            </Button>
          )}
        </div>

        {showAddLog && (
          <Card>
            <form onSubmit={handleAddLog} className="flex flex-col gap-3">
              <Input label="Issue" placeholder="e.g. Kitchen tap leaking" value={issue} onChange={(e) => setIssue(e.target.value)} required />
              <div className="grid sm:grid-cols-2 gap-3">
                <Input label={`Cost (${baseCurrency})`} type="number" step="0.01" min="0" value={costMajor} onChange={(e) => setCostMajor(e.target.value)} />
                <div className="flex flex-col gap-1">
                  <label htmlFor="m-vendor" className="text-xs font-semibold text-[var(--text-muted)] font-inter">Vendor (optional)</label>
                  <select
                    id="m-vendor"
                    value={vendorId}
                    onChange={(e) => setVendorId(e.target.value)}
                    className="min-h-[44px] rounded-[8px] border border-[var(--border)] px-3 py-2 text-sm font-inter bg-[var(--surface)] text-[var(--text)]"
                  >
                    <option value="">None</option>
                    {data.vendors.map((v) => <option key={v._id} value={v._id}>{v.name} ({v.trade})</option>)}
                  </select>
                </div>
              </div>
              <Input label="Notes" value={notes} onChange={(e) => setNotes(e.target.value)} />
              <Button type="submit" variant="primary" size="sm" className="self-end">Save</Button>
            </form>
          </Card>
        )}

        {data.logs.length === 0 ? (
          <Card><EmptyState icon={<Wrench className="w-7 h-7" />} title="No maintenance issues logged" description="Track repairs, costs, and vendor details here." /></Card>
        ) : (
          <div className="flex flex-col gap-3">
            {data.logs.map((entry) => (
              <Card key={entry._id}>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-base font-semibold text-[var(--text)] font-inter">{entry.issue}</h3>
                      <Badge variant={STATUS_BADGE[entry.status] || 'neutral'}>{entry.status}</Badge>
                      {entry.costMinor > 0 && (
                        <span className="text-xs font-space-mono font-bold text-[var(--accent)]">
                          {formatMinor(entry.costMinor, entry.currency || baseCurrency)}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[var(--text-muted)] font-space-mono mt-1">
                      {new Date(entry.date).toLocaleDateString()}
                      {entry.vendorId && <span className="font-inter ml-2">· {entry.vendorId.name} ({entry.vendorId.trade})</span>}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {!isGuest && (
                      <select
                        aria-label={`Status for ${entry.issue}`}
                        value={entry.status}
                        onChange={(e) => handleStatusChange(entry._id, e.target.value)}
                        className="rounded-[8px] border border-[var(--border)] px-2 py-1 text-xs font-inter bg-[var(--surface)] text-[var(--text)]"
                      >
                        <option value="reported">reported</option>
                        <option value="scheduled">scheduled</option>
                        <option value="fixed">fixed</option>
                      </select>
                    )}
                    <IconButton label="Comments and reactions" size="sm" onClick={() => setActiveEntry(entry)}>
                      <MessageSquare className="w-4 h-4" />
                    </IconButton>
                  </div>
                </div>
              </Card>
            ))}
          </div>
        )}
      </section>

      {/* Vendors + Service Reminders */}
      <div className="grid md:grid-cols-2 gap-4">
        <Card>
          <SectionLabel className="mb-3">Vendor Directory</SectionLabel>
          {data.vendors.length > 0 && (
            <div className="divide-y divide-[var(--border)] mb-4">
              {data.vendors.map((v) => (
                <div key={v._id} className="flex items-center justify-between gap-2 py-2.5">
                  <div>
                    <p className="text-sm font-semibold text-[var(--text)] font-inter">{v.name}</p>
                    <p className="text-xs text-[var(--text-muted)] font-inter">{v.trade}</p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <a
                      href={`tel:${v.phone}`}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-[8px] bg-[var(--surface-subtle)] text-xs font-space-mono text-[var(--accent)] hover:underline"
                    >
                      <Phone className="w-3.5 h-3.5" aria-hidden="true" /> {v.phone}
                    </a>
                    {!isGuest && (
                      <IconButton
                        label={`Delete ${v.name}`}
                        variant="danger"
                        size="sm"
                        onClick={async () => {
                          await api.delete(`/houses/${houseId}/maintenance/vendors/${v._id}`);
                          await load();
                        }}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </IconButton>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          {!isGuest && (
            <form onSubmit={handleAddVendor} className="flex flex-col gap-2">
              <div className="grid grid-cols-2 gap-2">
                <Input placeholder="Name" value={vName} onChange={(e) => setVName(e.target.value)} required />
                <Input placeholder="Trade (Plumber)" value={vTrade} onChange={(e) => setVTrade(e.target.value)} required />
              </div>
              <div className="flex gap-2">
                <Input placeholder="Phone" value={vPhone} onChange={(e) => setVPhone(e.target.value)} required />
                <Button type="submit" variant="secondary" size="md">Add</Button>
              </div>
            </form>
          )}
        </Card>

        <Card>
          <SectionLabel className="mb-3">Service Reminders</SectionLabel>
          {data.services.length > 0 && (
            <div className="divide-y divide-[var(--border)] mb-4">
              {data.services.map((s) => (
                <div key={s._id} className="flex items-center justify-between gap-2 py-2.5">
                  <div>
                    <p className="text-sm font-semibold text-[var(--text)] font-inter">{s.title}</p>
                    <p className="text-xs font-space-mono text-[var(--text-muted)]">
                      Next: {new Date(s.nextDueDate).toLocaleDateString()} · Every {s.intervalDays}d
                    </p>
                  </div>
                  {!isGuest && (
                    <Button size="sm" variant="secondary" onClick={() => handleCompleteService(s._id)}>
                      <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" /> Done
                    </Button>
                  )}
                </div>
              ))}
            </div>
          )}

          {!isGuest && (
            <form onSubmit={handleAddService} className="flex flex-col gap-2">
              <Input placeholder="e.g. AC Servicing" value={sTitle} onChange={(e) => setSTitle(e.target.value)} required />
              <div className="grid grid-cols-2 gap-2">
                <Input label="Every N days" type="number" min="1" value={sInterval} onChange={(e) => setSInterval(e.target.value)} />
                <Input label="Next due" type="date" value={sDue} onChange={(e) => setSDue(e.target.value)} required />
              </div>
              <Button type="submit" variant="secondary" size="sm" className="self-start">Add Reminder</Button>
            </form>
          )}
        </Card>
      </div>

      {activeEntry && (
        <Modal title={activeEntry.issue} onClose={() => setActiveEntry(null)} size="md">
          <div className="flex flex-col gap-4">
            {activeEntry.notes && <p className="text-sm font-inter text-[var(--text)]">{activeEntry.notes}</p>}
            <ReactionBar houseId={houseId} entityType="maintenance" entityId={activeEntry._id} />
            <CommentThread houseId={houseId} entityType="maintenance" entityId={activeEntry._id} />
          </div>
        </Modal>
      )}
    </div>
  );
};

export default MaintenanceSection;
