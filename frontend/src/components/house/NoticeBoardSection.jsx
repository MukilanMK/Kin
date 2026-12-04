import React, { useState, useEffect, useCallback } from 'react';
import { Pin, Trash2, Plus, UploadCloud, Paperclip, MessageSquare } from 'lucide-react';
import api from '../../api';
import {
  Card, Button, Input, Badge, IconButton, Modal, EmptyState, FormMessage, useToast,
} from '../ui/index.js';
import CommentThread from '../CommentThread';
import ReactionBar from '../ReactionBar';
import ReceiptViewerModal from '../ledger/ReceiptViewerModal';

const NoticeBoardSection = ({ houseId, myRole = 'member', currentUserId, pinnedOnly = false }) => {
  const toast = useToast();
  const [notices, setNotices] = useState([]);
  const [showAdd, setShowAdd] = useState(false);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [attachment, setAttachment] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [activeNotice, setActiveNotice] = useState(null);
  const [viewingAttachment, setViewingAttachment] = useState(null);

  const isGuest = myRole === 'guest';
  const isAdmin = myRole === 'admin';

  const load = useCallback(async () => {
    if (!houseId) return;
    try {
      const res = await api.get(`/houses/${houseId}/notices`);
      setNotices(res.data?.items || []);
    } catch {
      // ignore
    }
  }, [houseId]);

  useEffect(() => {
    load();
  }, [load]);

  const handleUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await api.post(`/houses/${houseId}/uploads`, fd);
      setAttachment(res.data);
      toast.push('Attachment uploaded', 'success');
    } catch (err) {
      setError(err.response?.data?.message || 'Upload failed');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    setError('');
    if (!title.trim() || !body.trim()) return setError('Title and message are required.');
    setSaving(true);
    try {
      await api.post(`/houses/${houseId}/notices`, {
        title: title.trim(),
        body: body.trim(),
        attachmentUploadId: attachment?._id || null,
      });
      toast.push('Notice posted', 'success');
      setTitle('');
      setBody('');
      setAttachment(null);
      setShowAdd(false);
      await load();
    } catch (err) {
      setError(err.response?.data?.message || 'Could not post notice');
    } finally {
      setSaving(false);
    }
  };

  const handleTogglePin = async (noticeId) => {
    try {
      await api.patch(`/houses/${houseId}/notices/${noticeId}/pin`);
      await load();
    } catch (err) {
      toast.push(err.response?.data?.message || 'Could not toggle pin', 'error');
    }
  };

  const handleDelete = async (noticeId) => {
    try {
      await api.delete(`/houses/${houseId}/notices/${noticeId}`);
      toast.push('Notice deleted', 'info');
      await load();
    } catch (err) {
      toast.push(err.response?.data?.message || 'Could not delete notice', 'error');
    }
  };

  return (
    <div className="flex flex-col gap-5">
      {!pinnedOnly && (
        <div className="flex items-center justify-between">
          <p className="text-sm text-[var(--text-muted)] font-inter">
            Pin reminders, house rules, or notes on the board.
          </p>
          {!isGuest && (
            <Button variant={showAdd ? 'ghost' : 'primary'} size="sm" onClick={() => setShowAdd((v) => !v)}>
              {showAdd ? 'Cancel' : <><Plus className="w-4 h-4" aria-hidden="true" /> Post Notice</>}
            </Button>
          )}
        </div>
      )}

      {!pinnedOnly && showAdd && (
        <Card>
          <form onSubmit={handleCreate} className="flex flex-col gap-3" noValidate>
            {error && <FormMessage kind="error">{error}</FormMessage>}
            <Input label="Title" placeholder="e.g. Wi-Fi password updated" value={title} onChange={(e) => setTitle(e.target.value)} required />
            <div className="flex flex-col gap-1">
              <label htmlFor="notice-body" className="text-xs font-semibold text-[var(--text-muted)] font-inter">Message</label>
              <textarea
                id="notice-body"
                rows={3}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                className="rounded-[8px] border border-[var(--border)] px-3 py-2 text-sm font-inter bg-[var(--surface)] text-[var(--text)]"
                required
              />
            </div>
            <div className="flex items-center justify-between">
              <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent)] cursor-pointer">
                <UploadCloud className="w-4 h-4" aria-hidden="true" />
                {uploading ? 'Uploading...' : (attachment ? attachment.originalName : 'Attach image/PDF (optional)')}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif,application/pdf"
                  onChange={handleUpload}
                  disabled={uploading}
                  className="sr-only"
                />
              </label>
              <Button type="submit" variant="primary" size="sm" loading={saving}>Post</Button>
            </div>
          </form>
        </Card>
      )}

      {/* When pinnedOnly, show just pinned notices as a compact strip */}
      {pinnedOnly ? (
        (() => {
          const pinned = notices.filter((n) => n.pinned);
          if (pinned.length === 0) return null;
          return (
            <div className="flex flex-col gap-2">
              <p className="text-xs font-semibold uppercase tracking-widest text-[var(--text-muted)] font-inter">Pinned Notices</p>
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {pinned.map((n, idx) => (
                  <div
                    key={n._id}
                    className={['sticky-note flex flex-col gap-1', idx % 2 === 0 ? 'sticky-note-tilt-l' : 'sticky-note-tilt-r'].join(' ')}
                  >
                    <p className="font-caveat text-lg font-bold text-[#3A3010]">{n.title}</p>
                    <p className="font-caveat text-base text-[#3A3010]">{n.body}</p>
                  </div>
                ))}
              </div>
            </div>
          );
        })()
      ) : notices.length === 0 ? (
        <Card>
          <EmptyState title="Notice board is empty" description="Post a sticky note for everyone in the house." />
        </Card>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {notices.map((n, idx) => {
            const canDel = isAdmin || (String(n.authorId?._id || n.authorId) === String(currentUserId) && !isGuest);
            return (
              <div
                key={n._id}
                className={[
                  'sticky-note flex flex-col justify-between gap-3',
                  idx % 2 === 0 ? 'sticky-note-tilt-l' : 'sticky-note-tilt-r',
                ].join(' ')}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-caveat text-xl font-bold text-[#3A3010] leading-tight">
                      {n.title}
                    </h3>
                    {n.pinned && (
                      <Badge variant="accent">Pinned</Badge>
                    )}
                  </div>
                  <p className="font-caveat text-lg text-[#3A3010] leading-snug mt-1 whitespace-pre-wrap">
                    {n.body}
                  </p>
                  {n.attachmentUploadId && (
                    <button
                      type="button"
                      onClick={() => setViewingAttachment(n.attachmentUploadId)}
                      className="inline-flex items-center gap-1 mt-2 text-xs font-inter font-semibold text-[#3A3010] underline"
                    >
                      <Paperclip className="w-3 h-3" aria-hidden="true" />
                      {n.attachmentUploadId.originalName}
                    </button>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#3A3010]/15">
                  <span className="text-[11px] font-inter text-[#3A3010]/70 truncate">
                    — {n.authorId?.name || 'Member'}
                  </span>
                  <div className="flex items-center gap-1">
                    <IconButton label="Comments and reactions" size="sm" onClick={() => setActiveNotice(n)} className="!text-[#3A3010]/70">
                      <MessageSquare className="w-3.5 h-3.5" />
                    </IconButton>
                    {isAdmin && (
                      <IconButton
                        label={n.pinned ? 'Unpin notice' : 'Pin notice'}
                        size="sm"
                        onClick={() => handleTogglePin(n._id)}
                        className={n.pinned ? '!text-[var(--accent)]' : '!text-[#3A3010]/70'}
                      >
                        <Pin className="w-3.5 h-3.5" />
                      </IconButton>
                    )}
                    {canDel && (
                      <IconButton label="Delete notice" size="sm" onClick={() => handleDelete(n._id)} className="!text-[var(--danger)]">
                        <Trash2 className="w-3.5 h-3.5" />
                      </IconButton>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {activeNotice && (
        <Modal title={activeNotice.title} onClose={() => setActiveNotice(null)} size="md">
          <div className="flex flex-col gap-4">
            <p className="text-sm font-inter text-[var(--text)] whitespace-pre-wrap">{activeNotice.body}</p>
            <ReactionBar houseId={houseId} entityType="notice" entityId={activeNotice._id} />
            <CommentThread houseId={houseId} entityType="notice" entityId={activeNotice._id} />
          </div>
        </Modal>
      )}

      {viewingAttachment && (
        <ReceiptViewerModal receipt={viewingAttachment} onClose={() => setViewingAttachment(null)} />
      )}
    </div>
  );
};

export default NoticeBoardSection;
