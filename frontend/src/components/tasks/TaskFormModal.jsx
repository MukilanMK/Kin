import React, { useState } from 'react';
import { Sparkles, Plus, X } from 'lucide-react';
import api from '../../api';
import {
  Modal, Button, Input, Badge, FormMessage, IconButton, useToast,
} from '../ui/index.js';

const TaskFormModal = ({
  houseId,
  members = [],
  houseLabels = [],
  onSaved,
  onClose,
}) => {
  const toast = useToast();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState('medium');
  const [dueAt, setDueAt] = useState('');
  const [selectedAssignees, setSelectedAssignees] = useState([]);
  const [selectedLabels, setSelectedLabels] = useState([]);
  const [subtasks, setSubtasks] = useState([]);
  const [newSubtask, setNewSubtask] = useState('');
  const [requirePhotoProof, setRequirePhotoProof] = useState(false);
  const [suggestionReason, setSuggestionReason] = useState('');
  const [suggesting, setSuggesting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const toggleAssignee = (uid) => {
    setSelectedAssignees((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    );
  };

  const toggleLabel = (name) => {
    setSelectedLabels((prev) =>
      prev.includes(name) ? prev.filter((l) => l !== name) : [...prev, name]
    );
  };

  const handleSuggest = async () => {
    setSuggesting(true);
    setSuggestionReason('');
    try {
      const res = await api.get(`/houses/${houseId}/tasks/suggest-assignee`);
      const suggested = res.data?.suggested;
      if (!suggested) {
        setSuggestionReason('All members are currently away.');
      } else {
        setSelectedAssignees([suggested.userId]);
        setSuggestionReason(suggested.reason);
      }
    } catch {
      toast.push('Could not suggest assignee', 'error');
    } finally {
      setSuggesting(false);
    }
  };

  const addSubtask = () => {
    if (!newSubtask.trim()) return;
    setSubtasks((prev) => [...prev, { title: newSubtask.trim(), done: false }]);
    setNewSubtask('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!title.trim()) return setError('Task title is required.');

    setSaving(true);
    try {
      await api.post(`/houses/${houseId}/tasks`, {
        title: title.trim(),
        description: description.trim(),
        priority,
        dueAt: dueAt ? new Date(dueAt).toISOString() : null,
        assignees: selectedAssignees,
        labels: selectedLabels,
        subtasks,
        requirePhotoProof,
      });
      toast.push('Task created', 'success');
      onSaved?.();
      onClose();
    } catch (err) {
      setError(err.response?.data?.message || 'Could not create task.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title="New Task" onClose={onClose} size="lg">
      <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
        {error && <FormMessage kind="error">{error}</FormMessage>}

        <Input label="Title" placeholder="e.g. Clean kitchen counter" value={title} onChange={(e) => setTitle(e.target.value)} required />

        <div className="flex flex-col gap-1">
          <label htmlFor="task-desc" className="text-xs font-semibold text-[var(--text-muted)] font-inter">
            Description (optional)
          </label>
          <textarea
            id="task-desc"
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Any extra details..."
            className="rounded-[8px] border border-[var(--border)] px-3 py-2 text-sm font-inter bg-[var(--surface)] text-[var(--text)]"
          />
        </div>

        <div className="grid sm:grid-cols-2 gap-3">
          <div className="flex flex-col gap-1">
            <label htmlFor="task-prio" className="text-xs font-semibold text-[var(--text-muted)] font-inter">
              Priority
            </label>
            <select
              id="task-prio"
              value={priority}
              onChange={(e) => setPriority(e.target.value)}
              className="min-h-[44px] rounded-[8px] border border-[var(--border)] px-3 py-2 text-sm font-inter bg-[var(--surface)] text-[var(--text)] capitalize"
            >
              {['low', 'medium', 'high', 'urgent'].map((p) => (
                <option key={p} value={p}>{p}</option>
              ))}
            </select>
          </div>

          <Input
            label="Due date & time (optional)"
            type="datetime-local"
            value={dueAt}
            onChange={(e) => setDueAt(e.target.value)}
          />
        </div>

        {/* Assignees + Fair Suggestion */}
        <div className="p-3 rounded-[10px] border border-[var(--border)] flex flex-col gap-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[var(--text-muted)] uppercase tracking-wider font-inter">
              Assignees
            </span>
            <Button type="button" variant="secondary" size="sm" loading={suggesting} onClick={handleSuggest}>
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              Suggest assignee
            </Button>
          </div>

          {suggestionReason && (
            <p className="text-xs font-inter text-[var(--accent)] font-medium">
              Suggested: {suggestionReason}
            </p>
          )}

          <div className="flex flex-wrap gap-2">
            {members.map((m) => {
              const uid = String(m._id);
              const active = selectedAssignees.includes(uid);
              return (
                <button
                  key={uid}
                  type="button"
                  onClick={() => toggleAssignee(uid)}
                  className={[
                    'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-inter border transition-base',
                    active
                      ? 'border-[var(--accent)] bg-[color-mix(in_srgb,var(--accent)_14%,transparent)] text-[var(--accent)] font-semibold'
                      : 'border-[var(--border)] bg-[var(--surface)] text-[var(--text)]',
                  ].join(' ')}
                >
                  <span>{m.name}</span>
                  {m.isAway && <Badge variant="warning">Away</Badge>}
                </button>
              );
            })}
          </div>
        </div>

        {/* Labels */}
        {houseLabels.length > 0 && (
          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-semibold text-[var(--text-muted)] font-inter">Labels</span>
            <div className="flex flex-wrap gap-1.5">
              {houseLabels.map((lbl) => {
                const active = selectedLabels.includes(lbl.name);
                return (
                  <button
                    key={lbl.name}
                    type="button"
                    onClick={() => toggleLabel(lbl.name)}
                    className={[
                      'px-2.5 py-1 rounded-full text-xs font-inter border transition-base',
                      active
                        ? 'border-[var(--accent)] bg-[var(--accent)] text-white font-semibold'
                        : 'border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--text-muted)]',
                    ].join(' ')}
                  >
                    {lbl.name}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Subtasks */}
        <div className="flex flex-col gap-2">
          <span className="text-xs font-semibold text-[var(--text-muted)] font-inter">Subtasks</span>
          <div className="flex gap-2">
            <Input
              placeholder="Add checklist step..."
              value={newSubtask}
              onChange={(e) => setNewSubtask(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  addSubtask();
                }
              }}
            />
            <Button type="button" variant="secondary" size="md" onClick={addSubtask}>
              <Plus className="w-4 h-4" aria-hidden="true" />
            </Button>
          </div>
          {subtasks.length > 0 && (
            <ul className="flex flex-col gap-1">
              {subtasks.map((st, idx) => (
                <li key={idx} className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-[8px] bg-[var(--surface-subtle)] text-xs font-inter">
                  <span>{st.title}</span>
                  <IconButton
                    label="Remove subtask"
                    size="sm"
                    onClick={() => setSubtasks((prev) => prev.filter((_, i) => i !== idx))}
                    className="!w-6 !h-6 !min-h-0 !min-w-0"
                  >
                    <X className="w-3.5 h-3.5" />
                  </IconButton>
                </li>
              ))}
            </ul>
          )}
        </div>

        <label className="flex items-center gap-2 text-sm font-inter text-[var(--text)] cursor-pointer">
          <input
            type="checkbox"
            checked={requirePhotoProof}
            onChange={(e) => setRequirePhotoProof(e.target.checked)}
            className="w-4 h-4 accent-[var(--accent)]"
          />
          Require photo proof to mark done
        </label>

        <div className="flex justify-end gap-2 pt-2 border-t border-[var(--border)]">
          <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" loading={saving}>Create Task</Button>
        </div>
      </form>
    </Modal>
  );
};

export default TaskFormModal;
