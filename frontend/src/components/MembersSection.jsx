import React, { useState, useEffect, useCallback, useContext } from 'react';
import { UserPlus, Settings2, Shield, Trash2 } from 'lucide-react';
import api from '../api';
import { AuthContext } from '../context/AuthContext';
import {
  Avatar, Badge, Button, IconButton, Modal, SectionLabel, useToast,
} from './ui/index.js';
import InviteModal from './InviteModal';

const ROLE_BADGE_VARIANT = {
  admin: 'accent',
  member: 'neutral',
  guest: 'warning',
};

const MembersSection = ({ house, onHouseRefresh }) => {
  const { user, setUser } = useContext(AuthContext);
  const toast = useToast();
  const [data, setData] = useState(null);
  const [showInvite, setShowInvite] = useState(false);
  const [showManage, setShowManage] = useState(false);

  const loadMembers = useCallback(async () => {
    if (!house?._id) return;
    try {
      const res = await api.get(`/houses/${house._id}/members`);
      setData(res.data);
    } catch {
      // Fallback to basic house.members if offline
    }
  }, [house?._id]);

  useEffect(() => {
    loadMembers();
  }, [loadMembers, house?.members?.length]);

  const members = data?.members || (house?.members || []).map((m) => ({
    ...m,
    role: String(house.adminId) === String(m._id) ? 'admin' : 'member',
    isOwner: String(house.adminId) === String(m._id),
    isAway: false,
  }));

  const isAdmin = data?.myRole === 'admin' || String(house?.adminId) === String(user?._id);

  const handleRoleChange = async (memberId, role) => {
    try {
      await api.patch(`/houses/${house._id}/members/${memberId}/role`, { role });
      toast.push(`Role updated to ${role}`, 'success');
      await loadMembers();
      onHouseRefresh?.();
    } catch (err) {
      toast.push(err.response?.data?.message || 'Could not update role', 'error');
    }
  };

  const handleRemove = async (memberId, name) => {
    try {
      await api.delete(`/houses/${house._id}/members/${memberId}`);
      toast.push(`Removed ${name}`, 'info');
      await loadMembers();
      onHouseRefresh?.();
    } catch (err) {
      toast.push(err.response?.data?.message || 'Could not remove member', 'error');
    }
  };

  const handleTransferOwnership = async (newAdminId, name) => {
    try {
      await api.post(`/houses/${house._id}/members/transfer-ownership`, {
        newAdminId,
        keepPreviousAsAdmin: true,
      });
      if (String(user?._id) === String(house.adminId)) {
        const updated = { ...user, role: 'Admin' };
        localStorage.setItem('user', JSON.stringify(updated));
        setUser(updated);
      }
      toast.push(`Transferred ownership to ${name}`, 'success');
      await loadMembers();
      onHouseRefresh?.();
    } catch (err) {
      toast.push(err.response?.data?.message || 'Could not transfer ownership', 'error');
    }
  };

  return (
    <section aria-labelledby="members-heading">
      <div className="flex items-center justify-between gap-2 mb-3">
        <SectionLabel id="members-heading">House Members</SectionLabel>
        {isAdmin && (
          <div className="flex items-center gap-2">
            <Button variant="secondary" size="sm" onClick={() => setShowManage(true)}>
              <Settings2 className="w-4 h-4" aria-hidden="true" />
              Roles
            </Button>
            <Button variant="primary" size="sm" onClick={() => setShowInvite(true)}>
              <UserPlus className="w-4 h-4" aria-hidden="true" />
              Invite
            </Button>
          </div>
        )}
      </div>

      <div className="flex flex-wrap gap-4">
        {members.map((m) => (
          <div key={m._id} className="flex flex-col items-center gap-1.5">
            <div className="relative">
              <Avatar name={m.name} size="lg" />
              {m.role !== 'member' && (
                <span className="absolute -top-1 -right-1">
                  <Badge variant={ROLE_BADGE_VARIANT[m.role] || 'neutral'} className="text-[9px] px-1.5 py-0">
                    {m.role}
                  </Badge>
                </span>
              )}
              {m.isAway && (
                <span className="absolute -bottom-1 left-1/2 -translate-x-1/2">
                  <Badge variant="warning" className="text-[9px] px-1.5 py-0">Away</Badge>
                </span>
              )}
            </div>
            <span className="text-xs text-[var(--text-muted)] font-inter mt-0.5">{m.name}</span>
          </div>
        ))}
      </div>

      {showInvite && (
        <InviteModal
          houseId={house._id}
          requireApproval={data?.requireInviteApproval ?? house.requireInviteApproval}
          onSettingsChange={(s) => setData((d) => (d ? { ...d, ...s } : d))}
          onClose={() => setShowInvite(false)}
        />
      )}

      {showManage && (
        <Modal title="Manage Members & Roles" onClose={() => setShowManage(false)} size="md">
          <div className="flex flex-col gap-3">
            <p className="text-xs text-[var(--text-muted)] font-inter">
              Guests are read-only except comments and reactions. Houses must always keep at least one admin.
            </p>
            <div className="divide-y divide-[var(--border)]">
              {members.map((m) => (
                <div key={m._id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Avatar name={m.name} size="sm" />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-sm font-semibold text-[var(--text)] font-inter truncate">{m.name}</span>
                        {m.isOwner && <Badge variant="accent">owner</Badge>}
                        {m.isAway && <Badge variant="warning">Away</Badge>}
                      </div>
                      <p className="text-xs text-[var(--text-muted)] font-inter truncate">@{m.username}</p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <select
                      aria-label={`Role for ${m.name}`}
                      value={m.role}
                      disabled={m.isOwner}
                      onChange={(e) => handleRoleChange(m._id, e.target.value)}
                      className="rounded-[8px] border border-[var(--border)] px-2.5 py-1.5 text-xs font-inter bg-[var(--surface)] text-[var(--text)] disabled:opacity-60"
                    >
                      <option value="admin">admin</option>
                      <option value="member">member</option>
                      <option value="guest">guest</option>
                    </select>

                    {!m.isOwner && (
                      <>
                        <IconButton
                          label={`Transfer ownership to ${m.name}`}
                          variant="subtle"
                          size="sm"
                          onClick={() => handleTransferOwnership(m._id, m.name)}
                        >
                          <Shield className="w-3.5 h-3.5" />
                        </IconButton>
                        <IconButton
                          label={`Remove ${m.name}`}
                          variant="danger"
                          size="sm"
                          onClick={() => handleRemove(m._id, m.name)}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </IconButton>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </Modal>
      )}
    </section>
  );
};

export default MembersSection;
