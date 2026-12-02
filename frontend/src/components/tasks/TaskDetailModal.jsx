import React, { useState, useEffect } from 'react';
import { Camera, CheckCircle2 } from 'lucide-react';
import api from '../../api';
import {
  Modal, Badge, Button, FormMessage, useToast,
} from '../ui/index.js';
import CommentThread from '../CommentThread';
import ReactionBar from '../ReactionBar';

const TaskDetailModal = ({
  houseId,
  task,
  canEdit = true,
  onUpdated,
  onClose,
}) => {
  const toast = useToast();
  const [localTask, setLocalTask] = useState(task);
  const [proofUrl, setProofUrl] = useState('');
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    setLocalTask(task);
  }, [task]);

  useEffect(() => {
    const uploadId = localTask?.proofUploadId?._id || localTask?.proofUploadId;
    if (!uploadId) {
      setProofUrl('');
      return;
    }
    let url = '';
    api.get(`/uploads/${uploadId}`, { responseType: 'blob' })
      .then((res) => {
        url = URL.createObjectURL(res.data);
        setProofUrl(url);
      })
      .catch(() => setProofUrl(''));
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [localTask?.proofUploadId]);

  if (!localTask) return null;

  const toggleSubtask = async (idx) => {
    if (!canEdit) return;
    const nextSubs = (localTask.subtasks || []).map((s, i) =>
      i === idx ? { ...s, done: !s.done } : s
    );
    try {
      const res = await api.patch(`/houses/${houseId}/tasks/${localTask._id}`, {
        subtasks: nextSubs.map((s) => ({ _id: s._id, title: s.title, done: s.done })),
      });
      setLocalTask(res.data);
      onUpdated?.(res.data);
    } catch {
      toast.push('Could not update subtask', 'error');
    }
  };

  const handleUploadProof = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const upRes = await api.post(`/houses/${houseId}/uploads`, fd);
      const patchRes = await api.patch(`/houses/${houseId}/tasks/${localTask._id}`, {
        proofUploadId: upRes.data._id,
      });
      setLocalTask(patchRes.data);
      onUpdated?.(patchRes.data);
      toast.push('Photo proof attached', 'success');
    } catch (err) {
      setError(err.response?.data?.message || 'Upload failed');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleStatusChange = async (nextStatus) => {
    setError('');
    setSaving(true);
    try {
      const res = await api.patch(`/houses/${houseId}/tasks/${localTask._id}`, { status: nextStatus });
      setLocalTask(res.data);
      onUpdated?.(res.data);
      toast.push(`Marked as ${nextStatus.replace('_', ' ')}`, 'success');
    } catch (err) {
      setError(err.response?.data?.message || 'Could not update status');
    } finally {
      setSaving(false);
    }
  };

  const isDone = localTask.status === 'done';

  return (
    <Modal title={localTask.title} onClose={onClose} size="md">
      <div className="flex flex-col gap-5">
        {error && <FormMessage kind="error">{error}</FormMessage>}

        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={isDone ? 'success' : localTask.status === 'in_progress' ? 'accent' : 'neutral'}>
            {localTask.status.replace('_', ' ')}
          </Badge>
          <Badge variant={localTask.priority === 'urgent' || localTask.priority === 'high' ? 'danger' : 'neutral'}>
            {localTask.priority}
          </Badge>
          {(localTask.labels || []).map((l) => (
            <Badge key={l} variant="accent">{l}</Badge>
          ))}
          {localTask.dueAt && (
            <span className="text-xs font-space-mono text-[var(--text-muted)] ml-auto">
              Due {new Date(localTask.dueAt).toLocaleString()}
            </span>
          )}
        </div>

        {localTask.description && (
          <p className="text-sm text-[var(--text)] font-inter">{localTask.description}</p>
        )}

        {/* Subtasks */}
        {localTask.subtasks?.length > 0 && (
          <div className="flex flex-col gap-2">
            <p className="text-xs font-semibold text-[var(--text-muted)] uppercase tracking-wider font-inter">
              Checklist ({localTask.subtasks.filter((s) => s.done).length}/{localTask.subtasks.length})
            </p>
            <div className="flex flex-col gap-1.5">
              {localTask.subtasks.map((s, idx) => (
                <label
                  key={s._id || idx}
                  className="flex items-center gap-2.5 p-2 rounded-[8px] bg-[var(--surface-subtle)] cursor-pointer text-sm font-inter"
                >
                  <input
                    type="checkbox"
                    checked={Boolean(s.done)}
                    disabled={!canEdit}
                    onChange={() => toggleSubtask(idx)}
                    className="w-4 h-4 accent-[var(--accent)]"
                  />
                  <span className={s.done ? 'line-through text-[var(--text-muted)]' : 'text-[var(--text)]'}>
                    {s.title}
                  </span>
                </label>
              ))}
            </div>
          </div>
        )}

        {/* Photo Proof */}
        {(localTask.requirePhotoProof || proofUrl) && (
          <div className="p-3 rounded-[10px] border border-[var(--border)] bg-[var(--surface-subtle)] flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[var(--text-muted)] font-inter">
                {localTask.requirePhotoProof ? 'Photo proof required' : 'Photo proof'}
              </span>
              {canEdit && (
                <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent)] cursor-pointer hover:underline">
                  <Camera className="w-4 h-4" aria-hidden="true" />
                  {uploading ? 'Uploading...' : (proofUrl ? 'Replace photo' : 'Upload photo')}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    onChange={handleUploadProof}
                    disabled={uploading}
                    className="sr-only"
                  />
                </label>
              )}
            </div>
            {proofUrl && (
              <img
                src={proofUrl}
                alt="Task completion proof"
                className="max-h-48 w-auto rounded-[8px] border border-[var(--border)] object-contain"
              />
            )}
          </div>
        )}

        {canEdit && (
          <div className="flex flex-wrap gap-2">
            {localTask.status !== 'in_progress' && !isDone && (
              <Button variant="secondary" size="sm" loading={saving} onClick={() => handleStatusChange('in_progress')}>
                Start
              </Button>
            )}
            <Button
              variant={isDone ? 'secondary' : 'primary'}
              size="sm"
              loading={saving}
              onClick={() => handleStatusChange(isDone ? 'todo' : 'done')}
            >
              <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
              {isDone ? 'Reopen Task' : 'Mark Done'}
            </Button>
          </div>
        )}

        <ReactionBar houseId={houseId} entityType="task" entityId={localTask._id} />
        <CommentThread houseId={houseId} entityType="task" entityId={localTask._id} />
      </div>
    </Modal>
  );
};

export default TaskDetailModal;
