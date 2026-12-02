import React, { useState, useEffect, useContext, useCallback } from 'react';
import { Plus, X, Globe } from 'lucide-react';
import api from '../api';
import { AuthContext } from '../context/AuthContext';
import {
  PageContainer, Card, SectionLabel, Button, Input,
  EmptyState, Skeleton, FormMessage, IconButton,
} from '../components/ui/index.js';

const Colony = () => {
  const { user }   = useContext(AuthContext);
  const [house, setHouse]       = useState(null);
  const [community, setCommunity] = useState(null);
  const [showAnnForm, setShowAnnForm]       = useState(false);
  const [annFormData, setAnnFormData]       = useState({ title: '', message: '' });
  const [showExpForm, setShowExpForm]       = useState(false);
  const [expData, setExpData]               = useState({ title: '', amount: '' });
  const [tab, setTab]           = useState('setup');
  const [setupName, setSetupName] = useState('');
  const [setupAddress, setSetupAddress] = useState('');
  const [joinName, setJoinName]   = useState('');
  const [joinCode, setJoinCode]   = useState('');
  const [msg, setMsg]   = useState('');
  const [error, setError] = useState('');

  const fetchData = useCallback(async () => {
    if (!user?.houseId) return;
    try {
      const houseRes = await api.get(`/house/${user.houseId}`);
      setHouse(houseRes.data);
      if (houseRes.data.communityId) {
        const commRes = await api.get(`/community/${houseRes.data.communityId}`);
        setCommunity(commRes.data);
      }
    } catch (e) { console.error(e); }
  }, [user]);

  useEffect(() => { fetchData(); }, [fetchData]);

  const handleSetup = async (e) => {
    e.preventDefault();
    try {
      const res = await api.post('/community', { communityName: setupName, address: setupAddress });
      setCommunity(res.data);
      const houseRes = await api.get(`/house/${user.houseId}`);
      setHouse(houseRes.data);
    } catch (err) { setError(err.response?.data?.message || 'Failed to set up community.'); }
  };

  const handleJoin = async (e) => {
    e.preventDefault();
    try {
      await api.post('/community/join-request', { communityName: joinName, uniqueCode: joinCode });
      setMsg('Join request sent to the Community Admin!');
    } catch (err) { setError(err.response?.data?.message || 'Failed to request join.'); }
  };

  const handlePost = async (e) => {
    e.preventDefault();
    if (!community) return;
    try {
      const res = await api.post(`/community/${community._id}/announcements`, annFormData);
      setCommunity(res.data); setShowAnnForm(false); setAnnFormData({ title: '', message: '' });
    } catch (err) { console.error(err); }
  };

  const handleAddExpense = async (e) => {
    e.preventDefault();
    if (!community) return;
    try {
      const res = await api.post(`/community/${community._id}/expenses`, {
        ...expData, amount: Number(expData.amount),
      });
      setCommunity(res.data); setShowExpForm(false); setExpData({ title: '', amount: '' });
    } catch (err) { console.error(err); }
  };

  const handleApprove = async (houseId, approve) => {
    try {
      const res = await api.post(`/community/${community._id}/approve-house`, { houseId, approve });
      setCommunity(res.data);
    } catch (err) { console.error(err); }
  };

  const handleRemoveHouse = async (houseId) => {
    if (!window.confirm('Remove this house from the community?')) return;
    try {
      const res = await api.post(`/community/${community._id}/remove-house`, { houseId });
      setCommunity(res.data);
    } catch (err) { console.error(err); }
  };

  /* ── Loading ────────────────────────────────────────────────────────── */
  if (!house) {
    return (
      <PageContainer>
        <div className="flex flex-col gap-4">
          <Skeleton className="h-8 w-48" />
          <Skeleton className="h-48 w-full" />
        </div>
      </PageContainer>
    );
  }

  const isHomeAdmin      = house.adminId === user._id;
  const isCommunityAdmin = community && community.adminId?._id === user._id;
  const isMember         = community && community.houses?.some((h) => h._id === house._id);
  const canPost          = isCommunityAdmin || isMember;
  const totalExpenses    = community?.expenses?.reduce((acc, e) => acc + e.amount, 0) || 0;
  const perHouse         = community?.houses?.length > 0 ? totalExpenses / community.houses.length : 0;

  /* ── No community yet ───────────────────────────────────────────────── */
  if (!house.communityId && !community) {
    return (
      <PageContainer>
        <div className="flex flex-col gap-6">
          <h1 className="text-2xl font-semibold text-[var(--text)] font-inter">Colony</h1>

          {!isHomeAdmin ? (
            <Card>
              <EmptyState
                icon={Globe}
                title="Not in a community yet"
                body="Only the Home Admin can set up or join a community."
              />
            </Card>
          ) : (
            <Card className="max-w-sm">
              <p className="text-sm text-[var(--text-muted)] font-inter mb-5">
                Your home isn't part of a community yet. Create one or request to join an existing one.
              </p>

              {/* Tab switcher */}
              <div className="flex border-b border-[var(--border)] mb-5">
                {['setup', 'join'].map((t) => (
                  <button
                    key={t}
                    onClick={() => { setTab(t); setError(''); setMsg(''); }}
                    className={[
                      'flex-1 pb-2.5 text-sm font-semibold font-inter capitalize transition-base',
                      tab === t
                        ? 'text-[var(--accent)] border-b-2 border-[var(--accent)]'
                        : 'text-[var(--text-muted)] hover:text-[var(--text)]',
                    ].join(' ')}
                  >
                    {t === 'setup' ? 'Create' : 'Join'}
                  </button>
                ))}
              </div>

              {error && <FormMessage kind="error" className="mb-4">{error}</FormMessage>}
              {msg   && <FormMessage kind="success" className="mb-4">{msg}</FormMessage>}

              {tab === 'setup' ? (
                <form onSubmit={handleSetup} className="flex flex-col gap-4" noValidate>
                  <Input label="Community name"    type="text" placeholder="e.g. Elm Street" value={setupName}    onChange={(e) => setSetupName(e.target.value)}    required />
                  <Input label="Address / region"  type="text" placeholder="e.g. South Block"  value={setupAddress} onChange={(e) => setSetupAddress(e.target.value)} required />
                  <Button type="submit" variant="primary" className="w-full mt-2">Create Community</Button>
                </form>
              ) : (
                <form onSubmit={handleJoin} className="flex flex-col gap-4" noValidate>
                  <Input label="Community name"  type="text" placeholder="e.g. Elm Street" value={joinName} onChange={(e) => setJoinName(e.target.value)} required />
                  <Input label="Unique code"     type="text" placeholder="Enter code"       value={joinCode} onChange={(e) => setJoinCode(e.target.value)} required />
                  <Button type="submit" variant="secondary" className="w-full mt-2">Request to Join</Button>
                </form>
              )}
            </Card>
          )}
        </div>
      </PageContainer>
    );
  }

  /* ── Community view ─────────────────────────────────────────────────── */
  return (
    <PageContainer>
      <div className="flex flex-col gap-8">

        {/* ── Header ───────────────────────────────────────────────────── */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold text-[var(--text)] font-inter capitalize">
              {community?.communityName}
            </h1>
            {isCommunityAdmin && (
              <div className="flex items-center gap-2 mt-1">
                <span className="text-xs text-[var(--text-muted)] font-inter">Admin code</span>
                <code className="font-space-mono text-xs font-bold text-[var(--accent)] bg-[var(--surface-subtle)] px-2 py-0.5 rounded border border-[var(--border)]">
                  {community.uniqueCode}
                </code>
              </div>
            )}
          </div>
          {canPost && (
            <div className="flex gap-2">
              <Button variant="secondary" size="sm" onClick={() => { setShowExpForm((v) => !v); setShowAnnForm(false); }}>
                <Plus className="w-4 h-4" /> Expense
              </Button>
              <Button variant="primary" size="sm" onClick={() => { setShowAnnForm((v) => !v); setShowExpForm(false); }}>
                <Plus className="w-4 h-4" /> Announcement
              </Button>
            </div>
          )}
        </div>

        {/* ── Inline forms ─────────────────────────────────────────────── */}
        {showAnnForm && (
          <Card>
            <p className="text-sm font-semibold text-[var(--text)] font-inter mb-3">New Announcement</p>
            <form onSubmit={handlePost} className="flex flex-col gap-4" noValidate>
              <Input label="Title"   type="text"    value={annFormData.title}   onChange={(e) => setAnnFormData({ ...annFormData, title: e.target.value })}   required />
              <Input label="Message" multiline value={annFormData.message} onChange={(e) => setAnnFormData({ ...annFormData, message: e.target.value })} required />
              <div className="flex justify-end gap-2">
                <Button type="button" variant="ghost" size="sm" onClick={() => setShowAnnForm(false)}>Cancel</Button>
                <Button type="submit" variant="primary" size="sm">Post</Button>
              </div>
            </form>
          </Card>
        )}

        {showExpForm && (
          <Card>
            <p className="text-sm font-semibold text-[var(--text)] font-inter mb-3">New Shared Expense</p>
            <form onSubmit={handleAddExpense} className="flex flex-col gap-4" noValidate>
              <Input label="Description" type="text"   value={expData.title}  onChange={(e) => setExpData({ ...expData, title: e.target.value })}  required />
              <Input label="Amount (₹)"  type="number" step="0.01" min="0" value={expData.amount} onChange={(e) => setExpData({ ...expData, amount: e.target.value })} required />
              <div className="flex justify-end gap-2">
                <Button type="button" variant="ghost" size="sm" onClick={() => setShowExpForm(false)}>Cancel</Button>
                <Button type="submit" variant="primary" size="sm">Save</Button>
              </div>
            </form>
          </Card>
        )}

        {/* ── Announcements ────────────────────────────────────────────── */}
        <section aria-labelledby="ann-heading">
          <SectionLabel id="ann-heading" className="mb-3">Announcements</SectionLabel>
          {community?.announcements?.length > 0 ? (
            <div className="flex flex-col gap-4">
              {[...community.announcements].reverse().map((ann, i) => (
                <Card key={ann._id} className={i % 2 === 0 ? '' : 'bg-[var(--surface-subtle)]'}>
                  <div className="flex items-start justify-between gap-3 mb-1">
                    <h3 className="text-base font-semibold text-[var(--text)] font-inter">{ann.title}</h3>
                    <span className="text-xs text-[var(--text-muted)] font-space-mono shrink-0">
                      {new Date(ann.date).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}
                    </span>
                  </div>
                  <p className="text-sm text-[var(--text-muted)] font-inter leading-relaxed">{ann.message}</p>
                </Card>
              ))}
            </div>
          ) : (
            <Card>
              <EmptyState title="No announcements yet" body="Post one to let the whole colony know." />
            </Card>
          )}
        </section>

        {/* ── Shared expenses ──────────────────────────────────────────── */}
        <section aria-labelledby="shared-exp-heading">
          <SectionLabel id="shared-exp-heading" className="mb-3">Shared Expenses</SectionLabel>
          <Card noPadding>
            {(!community?.expenses || community.expenses.length === 0) ? (
              <EmptyState title="No shared expenses" body="Add an expense to split costs across the colony." />
            ) : (
              <>
                <div className="grid grid-cols-[1fr_auto] px-4 py-2 border-b border-[var(--border)] text-xs font-semibold text-[var(--text-muted)] font-inter uppercase tracking-wider">
                  <span>Description</span><span>Amount</span>
                </div>
                <ul className="divide-y divide-[var(--border)]">
                  {[...community.expenses].reverse().map((exp) => (
                    <li key={exp._id} className="grid grid-cols-[1fr_auto] items-center px-4 py-3 hover:bg-[var(--surface-subtle)] transition-base">
                      <div>
                        <p className="text-sm font-inter text-[var(--text)]">{exp.title}</p>
                        <p className="text-xs text-[var(--text-muted)] font-space-mono mt-0.5">
                          {exp.paidBy?.name || 'Unknown'} ·{' '}
                          {new Date(exp.date).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
                        </p>
                      </div>
                      <span className="text-sm font-bold text-[var(--text)] font-space-mono">
                        ₹{exp.amount.toFixed(2)}
                      </span>
                    </li>
                  ))}
                </ul>
                <div className="px-4 py-3 border-t border-[var(--border)] bg-[var(--surface-subtle)] flex flex-col gap-1">
                  <div className="flex justify-between text-sm font-semibold text-[var(--text)] font-inter">
                    <span>Total</span>
                    <span className="font-space-mono">₹{totalExpenses.toFixed(2)}</span>
                  </div>
                  {community.houses?.length > 0 && (
                    <div className="flex justify-between text-xs text-[var(--text-muted)] font-inter">
                      <span>Per house</span>
                      <span className="font-space-mono">₹{perHouse.toFixed(2)}</span>
                    </div>
                  )}
                </div>
              </>
            )}
          </Card>
        </section>

        {/* ── Admin panel ──────────────────────────────────────────────── */}
        {isCommunityAdmin && (
          <section aria-labelledby="admin-heading">
            <SectionLabel id="admin-heading" className="mb-3">Admin</SectionLabel>
            <div className="flex flex-col gap-4">

              {/* Pending requests */}
              {community.pendingHouses?.length > 0 && (
                <Card>
                  <p className="text-sm font-semibold text-[var(--danger)] font-inter mb-3">
                    Pending Requests ({community.pendingHouses.length})
                  </p>
                  <div className="flex flex-col divide-y divide-[var(--border)]">
                    {community.pendingHouses.map((h) => (
                      <div key={h._id} className="flex items-center justify-between py-3 gap-4">
                        <div>
                          <p className="text-sm font-semibold text-[var(--text)] font-inter">{h.houseName}</p>
                          <p className="text-xs text-[var(--text-muted)] font-inter">{h.address}</p>
                        </div>
                        <div className="flex gap-2">
                          <Button size="sm" variant="primary" onClick={() => handleApprove(h._id, true)}>Approve</Button>
                          <Button size="sm" variant="danger"  onClick={() => handleApprove(h._id, false)}>Reject</Button>
                        </div>
                      </div>
                    ))}
                  </div>
                </Card>
              )}

              {/* Affiliated houses */}
              <Card>
                <p className="text-sm font-semibold text-[var(--text)] font-inter mb-3">
                  Affiliated Houses ({community.houses?.length || 0})
                </p>
                <div className="flex flex-col divide-y divide-[var(--border)]">
                  {community.houses?.map((h) => (
                    <div key={h._id} className="flex items-center justify-between py-3 gap-4">
                      <div>
                        <p className="text-sm font-semibold text-[var(--text)] font-inter">{h.houseName}</p>
                        <p className="text-xs text-[var(--text-muted)] font-space-mono">code: {h.uniqueCode}</p>
                      </div>
                      <IconButton
                        label={`Remove ${h.houseName}`}
                        variant="danger"
                        size="sm"
                        onClick={() => handleRemoveHouse(h._id)}
                      >
                        <X className="w-4 h-4" />
                      </IconButton>
                    </div>
                  ))}
                </div>
              </Card>
            </div>
          </section>
        )}

      </div>
    </PageContainer>
  );
};

export default Colony;
