import React, { useState, useEffect, useCallback } from 'react';
import QRCode from 'qrcode';
import { Copy, Check, Share2, Trash2, Link2 } from 'lucide-react';
import api from '../api';
import {
  Modal, Button, Input, Badge, IconButton, FormMessage, useToast,
} from './ui/index.js';

const InviteModal = ({ houseId, requireApproval, onSettingsChange, onClose }) => {
  const toast = useToast();
  const [invites, setInvites] = useState([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [label, setLabel] = useState('');
  const [expiresInDays, setExpiresInDays] = useState('7');
  const [maxUses, setMaxUses] = useState('');
  const [latestJoinUrl, setLatestJoinUrl] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [approvalReq, setApprovalReq] = useState(Boolean(requireApproval));
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');

  const loadInvites = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get(`/houses/${houseId}/invites`);
      setInvites(res.data?.invites || []);
    } catch (err) {
      setError(err.response?.data?.message || 'Could not load invites.');
    } finally {
      setLoading(false);
    }
  }, [houseId]);

  useEffect(() => {
    loadInvites();
  }, [loadInvites]);

  useEffect(() => {
    if (!latestJoinUrl) {
      setQrDataUrl('');
      return;
    }
    QRCode.toDataURL(latestJoinUrl, { width: 200, margin: 2 })
      .then(setQrDataUrl)
      .catch(() => setQrDataUrl(''));
  }, [latestJoinUrl]);

  const handleCreate = async (e) => {
    e.preventDefault();
    setError('');
    setCreating(true);
    try {
      const payload = {
        label: label.trim(),
        expiresInDays: Number(expiresInDays) || 7,
        maxUses: maxUses.trim() ? Number(maxUses) : null,
      };
      const res = await api.post(`/houses/${houseId}/invites`, payload);
      const origin = (import.meta.env.VITE_PUBLIC_URL || window.location.origin).replace(/\/+$/, '');
      const joinUrl = `${origin}${res.data.joinPath}`;
      setLatestJoinUrl(joinUrl);
      setLabel('');
      setMaxUses('');
      toast.push('Invite link created', 'success');
      await loadInvites();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to create invite.');
    } finally {
      setCreating(false);
    }
  };

  const handleRevoke = async (inviteId) => {
    try {
      await api.delete(`/houses/${houseId}/invites/${inviteId}`);
      toast.push('Invite revoked', 'info');
      await loadInvites();
    } catch (err) {
      toast.push(err.response?.data?.message || 'Could not revoke invite', 'error');
    }
  };

  const handleToggleApproval = async () => {
    const next = !approvalReq;
    try {
      await api.patch(`/houses/${houseId}/members/settings`, { requireInviteApproval: next });
      setApprovalReq(next);
      onSettingsChange?.({ requireInviteApproval: next });
      toast.push(
        next ? 'Admin approval required for invite links' : 'Invite links now join directly',
        'success'
      );
    } catch (err) {
      toast.push(err.response?.data?.message || 'Failed to update setting', 'error');
    }
  };

  const handleCopy = async () => {
    if (!latestJoinUrl) return;
    await navigator.clipboard.writeText(latestJoinUrl);
    setCopied(true);
    toast.push('Invite link copied!', 'success');
    setTimeout(() => setCopied(false), 2000);
  };

  const handleShare = async () => {
    if (!latestJoinUrl) return;
    if (navigator.share) {
      try {
        await navigator.share({ title: 'Join my Kin house', url: latestJoinUrl });
        return;
      } catch {
        // user cancelled or unsupported -> fall back to copy
      }
    }
    await handleCopy();
  };

  return (
    <Modal title="Invite Housemates" onClose={onClose} size="md">
      <div className="flex flex-col gap-5">
        {error && <FormMessage kind="error">{error}</FormMessage>}

        {/* Require approval toggle */}
        <label className="flex items-center justify-between gap-3 p-3 rounded-[8px] bg-[var(--surface-subtle)] border border-[var(--border)] cursor-pointer">
          <div>
            <p className="text-sm font-semibold text-[var(--text)] font-inter">Require admin approval</p>
            <p className="text-xs text-[var(--text-muted)] font-inter">
              When enabled, invitees enter the pending queue before joining.
            </p>
          </div>
          <input
            type="checkbox"
            checked={approvalReq}
            onChange={handleToggleApproval}
            className="w-5 h-5 accent-[var(--accent)]"
          />
        </label>

        {/* Create invite form */}
        <form onSubmit={handleCreate} className="flex flex-col gap-3">
          <Input
            label="Label (optional)"
            placeholder="e.g. New flatmate"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
          />
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Expires in (days)"
              type="number"
              min="1"
              max="90"
              value={expiresInDays}
              onChange={(e) => setExpiresInDays(e.target.value)}
            />
            <Input
              label="Max uses (optional)"
              type="number"
              min="1"
              max="100"
              placeholder="Unlimited"
              value={maxUses}
              onChange={(e) => setMaxUses(e.target.value)}
            />
          </div>
          <Button type="submit" variant="primary" size="md" loading={creating} className="w-full">
            <Link2 className="w-4 h-4" aria-hidden="true" />
            Generate Invite Link & QR
          </Button>
        </form>

        {/* Generated QR + Share actions */}
        {latestJoinUrl && (
          <div className="flex flex-col items-center gap-3 p-4 rounded-[12px] bg-[var(--surface-subtle)] border border-[var(--border)]">
            {qrDataUrl && (
              <img
                src={qrDataUrl}
                alt="QR code to join house"
                className="w-44 h-44 rounded-[8px] border border-[var(--border)] bg-white p-1"
              />
            )}
            <code className="w-full text-xs font-space-mono text-[var(--text)] bg-[var(--surface)] px-3 py-2 rounded-[8px] border border-[var(--border)] break-all">
              {latestJoinUrl}
            </code>
            <div className="flex gap-2 w-full">
              <Button variant="secondary" size="sm" onClick={handleCopy} className="flex-1">
                {copied ? <Check className="w-4 h-4 text-[var(--success)]" aria-hidden="true" /> : <Copy className="w-4 h-4" aria-hidden="true" />}
                {copied ? 'Copied!' : 'Copy link'}
              </Button>
              <Button variant="primary" size="sm" onClick={handleShare} className="flex-1">
                <Share2 className="w-4 h-4" aria-hidden="true" /> Share
              </Button>
            </div>
          </div>
        )}

        {/* Existing invites */}
        <div>
          <p className="text-xs font-semibold text-[var(--text-muted)] uppercase tracking-wider font-inter mb-2">
            Invite History
          </p>
          {loading ? (
            <p className="text-xs text-[var(--text-muted)] font-inter">Loading invites...</p>
          ) : invites.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)] font-inter italic">No invite links created yet.</p>
          ) : (
            <div className="flex flex-col divide-y divide-[var(--border)] max-h-48 overflow-y-auto">
              {invites.map((inv) => (
                <div key={inv._id} className="flex items-center justify-between gap-2 py-2.5">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium text-[var(--text)] font-inter truncate">
                        {inv.label || 'Invite link'}
                      </span>
                      <Badge variant={inv.status === 'active' ? 'success' : 'neutral'}>
                        {inv.status}
                      </Badge>
                    </div>
                    <p className="text-xs text-[var(--text-muted)] font-space-mono mt-0.5">
                      Uses: {inv.usedCount}{inv.maxUses ? `/${inv.maxUses}` : ''} · Exp {new Date(inv.expiresAt).toLocaleDateString()}
                    </p>
                  </div>
                  {inv.status === 'active' && (
                    <IconButton
                      label="Revoke invite"
                      variant="danger"
                      size="sm"
                      onClick={() => handleRevoke(inv._id)}
                    >
                      <Trash2 className="w-4 h-4" />
                    </IconButton>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
};

export default InviteModal;
