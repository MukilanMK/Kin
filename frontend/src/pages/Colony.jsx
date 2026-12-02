import React, { useState, useEffect, useContext, useCallback } from 'react';
import { X, Globe, Shield } from 'lucide-react';
import api from '../api';
import { AuthContext } from '../context/AuthContext';
import {
  PageContainer, Card, SectionLabel, Button, Input, Badge,
  EmptyState, Skeleton, FormMessage, IconButton, useToast,
} from '../components/ui/index.js';
import ColonyBoardAndPollsSection from '../components/colony/ColonyBoardAndPollsSection';
import ColonyExpensesSection from '../components/colony/ColonyExpensesSection';
import ColonyMarketplaceSection from '../components/colony/ColonyMarketplaceSection';
import ColonyEventsAndComplaintsSection from '../components/colony/ColonyEventsAndComplaintsSection';

const Colony = () => {
  const { user } = useContext(AuthContext);
  const toast = useToast();

  const [house, setHouse] = useState(null);
  const [community, setCommunity] = useState(null);
  const [rolesData, setRolesData] = useState(null);
  const [activeTab, setActiveTab] = useState('board'); // 'board' | 'expenses' | 'marketplace' | 'events' | 'admin'

  // Onboarding state
  const [tab, setTab] = useState('setup');
  const [setupName, setSetupName] = useState('');
  const [setupAddress, setSetupAddress] = useState('');
  const [joinName, setJoinName] = useState('');
  const [joinCode, setJoinCode] = useState('');
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  const fetchData = useCallback(async () => {
    if (!user?.houseId) return;
    try {
      const houseRes = await api.get(`/house/${user.houseId}`);
      setHouse(houseRes.data);
      const commId = houseRes.data.communityId?._id || houseRes.data.communityId;
      if (commId) {
        const [commRes, roleRes] = await Promise.all([
          api.get(`/community/${commId}`),
          api.get(`/community/${commId}/roles`),
        ]);
        setCommunity(commRes.data);
        setRolesData(roleRes.data);
      }
    } catch (e) {
      console.error(e);
    }
  }, [user?.houseId]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const handleSetup = async (e) => {
    e.preventDefault();
    setError('');
    try {
      const res = await api.post('/community', { communityName: setupName, address: setupAddress });
      setCommunity(res.data);
      await fetchData();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to set up community.');
    }
  };

  const handleJoin = async (e) => {
    e.preventDefault();
    setError('');
    setMsg('');
    try {
      await api.post('/community/join-request', { communityName: joinName, uniqueCode: joinCode });
      setMsg('Join request sent to the Community Admin!');
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to request join.');
    }
  };

  const handleApprove = async (houseId, approve) => {
    try {
      const res = await api.post(`/community/${community._id}/approve-house`, { houseId, approve });
      setCommunity(res.data);
      await fetchData();
    } catch (err) {
      toast.push(err.response?.data?.message || 'Action failed', 'error');
    }
  };

  const handleRemoveHouse = async (houseId) => {
    if (!window.confirm('Remove this house from the community?')) return;
    try {
      const res = await api.post(`/community/${community._id}/remove-house`, { houseId });
      setCommunity(res.data);
      await fetchData();
    } catch (err) {
      toast.push(err.response?.data?.message || 'Could not remove house', 'error');
    }
  };

  const handleToggleRep = async (houseId, memberId, isRep) => {
    try {
      await api.post(`/community/${community._id}/roles/reps`, {
        houseId,
        userId: memberId,
        action: isRep ? 'remove' : 'add',
      });
      toast.push(isRep ? 'Removed house rep' : 'Assigned house rep', 'success');
      await fetchData();
    } catch (err) {
      toast.push(err.response?.data?.message || 'Could not update rep', 'error');
    }
  };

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

  const isHomeAdmin = String(house.adminId) === String(user?._id);
  const myRole = rolesData?.myRole || (String(community?.adminId?._id || community?.adminId) === String(user?._id) ? 'colony_admin' : 'member');
  const isCommunityAdmin = myRole === 'colony_admin';

  if (!house.communityId && !community) {
    return (
      <PageContainer>
        <div className="flex flex-col gap-6">
          <h1 className="text-2xl font-semibold text-[var(--text)] font-inter">Colony</h1>

          {!isHomeAdmin ? (
            <Card>
              <EmptyState
                icon={<Globe className="w-7 h-7" />}
                title="Not in a community yet"
                description="Only the Home Admin can set up or join a community."
              />
            </Card>
          ) : (
            <Card className="max-w-sm">
              <p className="text-sm text-[var(--text-muted)] font-inter mb-5">
                Your home isn&apos;t part of a community yet. Create one or request to join an existing one.
              </p>

              <div className="flex border-b border-[var(--border)] mb-5">
                {['setup', 'join'].map((t) => (
                  <button
                    key={t}
                    type="button"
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
              {msg && <FormMessage kind="success" className="mb-4">{msg}</FormMessage>}

              {tab === 'setup' ? (
                <form onSubmit={handleSetup} className="flex flex-col gap-4" noValidate>
                  <Input label="Community name" type="text" placeholder="e.g. Elm Street" value={setupName} onChange={(e) => setSetupName(e.target.value)} required />
                  <Input label="Address / region" type="text" placeholder="e.g. South Block" value={setupAddress} onChange={(e) => setSetupAddress(e.target.value)} required />
                  <Button type="submit" variant="primary" className="w-full mt-2">Create Community</Button>
                </form>
              ) : (
                <form onSubmit={handleJoin} className="flex flex-col gap-4" noValidate>
                  <Input label="Community name" type="text" placeholder="e.g. Elm Street" value={joinName} onChange={(e) => setJoinName(e.target.value)} required />
                  <Input label="Unique code" type="text" placeholder="Enter code" value={joinCode} onChange={(e) => setJoinCode(e.target.value)} required />
                  <Button type="submit" variant="secondary" className="w-full mt-2">Request to Join</Button>
                </form>
              )}
            </Card>
          )}
        </div>
      </PageContainer>
    );
  }

  const tabs = [
    { id: 'board', label: 'Board & Polls' },
    { id: 'expenses', label: 'Shared Expenses' },
    { id: 'marketplace', label: 'Marketplace' },
    { id: 'events', label: 'Events & Requests' },
    ...(isCommunityAdmin ? [{ id: 'admin', label: 'Admin' }] : []),
  ];

  const baseCurrency = rolesData?.baseCurrency || community?.baseCurrency || 'INR';

  return (
    <PageContainer>
      <div className="flex flex-col gap-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-2xl font-semibold text-[var(--text)] font-inter capitalize">
                {community?.communityName}
              </h1>
              <Badge variant={isCommunityAdmin ? 'accent' : myRole === 'house_rep' ? 'success' : 'neutral'}>
                {myRole.replace('_', ' ')}
              </Badge>
            </div>
            {isCommunityAdmin && community?.uniqueCode && (
              <div className="flex items-center gap-2 mt-1">
                <span className="text-xs text-[var(--text-muted)] font-inter">Join code</span>
                <code className="font-space-mono text-xs font-bold text-[var(--accent)] bg-[var(--surface-subtle)] px-2 py-0.5 rounded border border-[var(--border)]">
                  {community.uniqueCode}
                </code>
              </div>
            )}
          </div>
          <span className="text-xs text-[var(--text-muted)] font-inter">
            {community?.houses?.length || 0} member house{community?.houses?.length === 1 ? '' : 's'}
          </span>
        </div>

        {/* Navigation Tabs */}
        <div className="flex gap-1 border-b border-[var(--border)] overflow-x-auto">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={[
                'px-3.5 py-2.5 text-sm font-semibold font-inter whitespace-nowrap transition-base border-b-2',
                activeTab === t.id
                  ? 'border-[var(--accent)] text-[var(--accent)]'
                  : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text)]',
              ].join(' ')}
            >
              {t.label}
            </button>
          ))}
        </div>

        {activeTab === 'board' && community && (
          <ColonyBoardAndPollsSection communityId={community._id} myRole={myRole} />
        )}

        {activeTab === 'expenses' && community && (
          <ColonyExpensesSection
            communityId={community._id}
            myRole={myRole}
            userHouseId={rolesData?.userHouseId || house._id}
          />
        )}

        {activeTab === 'marketplace' && community && (
          <ColonyMarketplaceSection
            communityId={community._id}
            baseCurrency={baseCurrency}
            currentUserId={user?._id}
            myRole={myRole}
          />
        )}

        {activeTab === 'events' && community && (
          <ColonyEventsAndComplaintsSection communityId={community._id} myRole={myRole} />
        )}

        {activeTab === 'admin' && isCommunityAdmin && community && (
          <div className="flex flex-col gap-6">
            {community.pendingHouses?.length > 0 && (
              <Card>
                <SectionLabel className="mb-3">Pending House Requests ({community.pendingHouses.length})</SectionLabel>
                <div className="flex flex-col divide-y divide-[var(--border)]">
                  {community.pendingHouses.map((h) => (
                    <div key={h._id} className="flex items-center justify-between py-3 gap-4">
                      <div>
                        <p className="text-sm font-semibold text-[var(--text)] font-inter">{h.houseName}</p>
                        <p className="text-xs text-[var(--text-muted)] font-inter">{h.address}</p>
                      </div>
                      <div className="flex gap-2">
                        <Button size="sm" variant="primary" onClick={() => handleApprove(h._id, true)}>Approve</Button>
                        <Button size="sm" variant="danger" onClick={() => handleApprove(h._id, false)}>Reject</Button>
                      </div>
                    </div>
                  ))}
                </div>
              </Card>
            )}

            <Card>
              <SectionLabel className="mb-3">Houses & Representatives</SectionLabel>
              <div className="flex flex-col divide-y divide-[var(--border)]">
                {(rolesData?.houses || []).map((h) => (
                  <div key={h._id} className="py-3 flex flex-col gap-2">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-sm font-semibold text-[var(--text)] font-inter">{h.houseName}</p>
                        <p className="text-xs text-[var(--text-muted)] font-inter">{h.residentCount} residents</p>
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
                    <div className="flex flex-wrap gap-1.5">
                      {(h.members || []).map((m) => {
                        const isRep = String(h.adminId) === String(m._id)
                          || (rolesData?.houseReps || []).some(
                            (r) => String(r.houseId) === String(h._id) && String(r.userId) === String(m._id)
                          );
                        return (
                          <button
                            key={m._id}
                            type="button"
                            disabled={String(h.adminId) === String(m._id)}
                            onClick={() => handleToggleRep(h._id, m._id, isRep)}
                            className={[
                              'inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-inter border transition-base',
                              isRep
                                ? 'border-[var(--accent)] bg-[color-mix(in_srgb,var(--accent)_14%,transparent)] text-[var(--accent)] font-semibold'
                                : 'border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)]',
                            ].join(' ')}
                          >
                            {isRep && <Shield className="w-3 h-3" aria-hidden="true" />}
                            {m.name}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          </div>
        )}
      </div>
    </PageContainer>
  );
};

export default Colony;
