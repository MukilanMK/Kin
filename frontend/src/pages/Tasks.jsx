import React, { useState, useEffect, useContext } from 'react';
import { Plus, Trash2, CheckSquare, Square } from 'lucide-react';
import api from '../api';
import { AuthContext } from '../context/AuthContext';
import {
  PageContainer, Card, SectionLabel, Button, Input,
  Badge, Avatar, EmptyState, Skeleton, IconButton,
} from '../components/ui/index.js';

const PRIORITY_META = {
  High:   { label: 'High',   variant: 'danger'  },
  Medium: { label: 'Medium', variant: 'warning' },
  Low:    { label: 'Low',    variant: 'neutral' },
};

const Tasks = () => {
  const { user } = useContext(AuthContext);
  const [house, setHouse]       = useState(null);
  const [tasks, setTasks]       = useState([]);
  const [members, setMembers]   = useState([]);
  const [showForm, setShowForm] = useState(false);
  const [formData, setFormData] = useState({ title: '', priority: 'Medium', assignedTo: '' });
  const [standingForm, setStandingForm] = useState({ title: '', frequency: '' });
  const [showChoreForm, setShowChoreForm] = useState(false);

  useEffect(() => {
    if (user?.houseId) {
      api.get(`/house/${user.houseId}`)
        .then((res) => { setHouse(res.data); setTasks(res.data.tasks || []); setMembers(res.data.members || []); })
        .catch(console.error);
    }
  }, [user]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      const payload = { ...formData };
      if (!payload.assignedTo) delete payload.assignedTo;
      const res = await api.post(`/house/${user.houseId}/tasks`, payload);
      setTasks((prev) => [...prev, res.data]);
      setShowForm(false);
      setFormData({ title: '', priority: 'Medium', assignedTo: '' });
    } catch (err) { console.error(err); }
  };

  const handleToggle = async (taskId, currentStatus) => {
    const newStatus = currentStatus === 'Done' ? 'Pending' : 'Done';
    try {
      const res = await api.put(`/house/tasks/${taskId}`, { status: newStatus });
      setTasks((prev) => prev.map((t) => (t._id === taskId ? res.data : t)));
    } catch (err) { console.error(err); }
  };

  const handleAddStandingChore = async (e) => {
    e.preventDefault();
    try {
      const res = await api.post(`/house/${user.houseId}/standing-chores`, standingForm);
      setHouse(res.data);
      setStandingForm({ title: '', frequency: '' });
      setShowChoreForm(false);
    } catch (err) { console.error(err); }
  };

  const handleDeleteStandingChore = async (choreId) => {
    try {
      const res = await api.delete(`/house/${user.houseId}/standing-chores/${choreId}`);
      setHouse(res.data);
    } catch (err) { console.error(err); }
  };

  if (!house) {
    return (
      <PageContainer>
        <div className="flex flex-col gap-4">
          {[1,2,3,4].map(i => <Skeleton key={i} className="h-14 w-full" />)}
        </div>
      </PageContainer>
    );
  }

  const pending  = tasks.filter((t) => t.status !== 'Done');
  const done     = tasks.filter((t) => t.status === 'Done');

  return (
    <PageContainer>
      <div className="flex flex-col gap-8">

        {/* ── Header ───────────────────────────────────────────────────── */}
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-semibold text-[var(--text)] font-inter">Tasks</h1>
          <Button
            variant={showForm ? 'ghost' : 'primary'}
            size="sm"
            onClick={() => setShowForm((v) => !v)}
          >
            {showForm ? 'Cancel' : <><Plus className="w-4 h-4" /> Add Task</>}
          </Button>
        </div>

        {/* ── Add task form ────────────────────────────────────────────── */}
        {showForm && (
          <Card>
            <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
              <Input
                label="Task title"
                type="text"
                placeholder="e.g. Take out the trash"
                value={formData.title}
                onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                required
              />
              <div className="grid grid-cols-2 gap-4">
                {/* Assign to */}
                <div className="flex flex-col gap-1">
                  <label className="text-sm font-semibold text-[var(--text)] font-inter">Assign to</label>
                  <select
                    value={formData.assignedTo}
                    onChange={(e) => setFormData({ ...formData, assignedTo: e.target.value })}
                    className="rounded-[8px] border border-[var(--border)] px-3 py-2 text-sm font-inter bg-[var(--surface)] text-[var(--text)] focus-visible:outline-2 focus-visible:outline-[var(--accent)] transition-base"
                  >
                    <option value="">Unassigned</option>
                    {members.map((m) => <option key={m._id} value={m._id}>{m.name}</option>)}
                  </select>
                </div>
                {/* Priority */}
                <div className="flex flex-col gap-1">
                  <label className="text-sm font-semibold text-[var(--text)] font-inter">Priority</label>
                  <select
                    value={formData.priority}
                    onChange={(e) => setFormData({ ...formData, priority: e.target.value })}
                    className="rounded-[8px] border border-[var(--border)] px-3 py-2 text-sm font-inter bg-[var(--surface)] text-[var(--text)] focus-visible:outline-2 focus-visible:outline-[var(--accent)] transition-base"
                  >
                    <option value="Low">Low</option>
                    <option value="Medium">Medium</option>
                    <option value="High">High</option>
                  </select>
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-1">
                <Button type="button" variant="ghost" size="sm" onClick={() => setShowForm(false)}>Cancel</Button>
                <Button type="submit" variant="primary" size="sm">Add Task</Button>
              </div>
            </form>
          </Card>
        )}

        {/* ── Pending tasks ────────────────────────────────────────────── */}
        <section aria-labelledby="pending-heading">
          <SectionLabel id="pending-heading" className="mb-3">To do ({pending.length})</SectionLabel>
          <Card noPadding>
            {pending.length === 0 ? (
              <EmptyState
                icon={CheckSquare}
                title="All clear!"
                body="No pending tasks. Add one when you're ready."
              />
            ) : (
              <ul className="divide-y divide-[var(--border)]">
                {pending.map((task) => (
                  <TaskRow key={task._id} task={task} onToggle={handleToggle} />
                ))}
              </ul>
            )}
          </Card>
        </section>

        {/* ── Done tasks ───────────────────────────────────────────────── */}
        {done.length > 0 && (
          <section aria-labelledby="done-heading">
            <SectionLabel id="done-heading" className="mb-3">Done ({done.length})</SectionLabel>
            <Card noPadding>
              <ul className="divide-y divide-[var(--border)]">
                {done.map((task) => (
                  <TaskRow key={task._id} task={task} onToggle={handleToggle} done />
                ))}
              </ul>
            </Card>
          </section>
        )}

        {/* ── Standing chores ──────────────────────────────────────────── */}
        <section aria-labelledby="chores-heading">
          <div className="flex items-center justify-between mb-3">
            <SectionLabel id="chores-heading">House Rules</SectionLabel>
            <Button variant={showChoreForm ? 'ghost' : 'primary'} size="sm" onClick={() => setShowChoreForm((v) => !v)}>
              {showChoreForm ? 'Cancel' : <><Plus className="w-4 h-4" /> Add Rule</>}
            </Button>
          </div>

          {showChoreForm && (
            <Card className="mb-4">
              <form onSubmit={handleAddStandingChore} className="flex flex-col gap-4" noValidate>
                <Input
                  label="Chore"
                  type="text"
                  placeholder="e.g. Take out the trash"
                  value={standingForm.title}
                  onChange={(e) => setStandingForm({ ...standingForm, title: e.target.value })}
                  required
                />
                <Input
                  label="Frequency"
                  type="text"
                  placeholder="e.g. Every Tuesday"
                  value={standingForm.frequency}
                  onChange={(e) => setStandingForm({ ...standingForm, frequency: e.target.value })}
                  required
                />
                <div className="flex justify-end gap-2">
                  <Button type="button" variant="ghost" size="sm" onClick={() => setShowChoreForm(false)}>Cancel</Button>
                  <Button type="submit" variant="primary" size="sm">Save</Button>
                </div>
              </form>
            </Card>
          )}

          <Card noPadding>
            {!house.standingChores?.length ? (
              <EmptyState title="No house rules yet" body="Add standing chores to keep everyone on the same page." />
            ) : (
              <>
                <div className="grid grid-cols-[1fr_auto_auto] px-4 py-2 border-b border-[var(--border)] text-xs font-semibold text-[var(--text-muted)] font-inter uppercase tracking-wider">
                  <span>Chore</span>
                  <span className="pr-10">Frequency</span>
                  <span />
                </div>
                <ul className="divide-y divide-[var(--border)]">
                  {house.standingChores.map((c) => (
                    <li key={c._id} className="grid grid-cols-[1fr_auto_auto] items-center px-4 py-3 hover:bg-[var(--surface-subtle)] transition-base gap-3">
                      <span className="text-sm font-semibold text-[var(--text)] font-inter">{c.title}</span>
                      <span className="text-sm text-[var(--text-muted)] font-inter">{c.frequency}</span>
                      <IconButton
                        label={`Delete ${c.title}`}
                        variant="danger"
                        size="sm"
                        onClick={() => handleDeleteStandingChore(c._id)}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </IconButton>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </Card>
        </section>

      </div>
    </PageContainer>
  );
};

/* ─── TaskRow sub-component ─────────────────────────────────────────────────── */
const TaskRow = ({ task, onToggle, done = false }) => {
  const { label, variant } = PRIORITY_META[task.priority] || PRIORITY_META.Medium;

  return (
    <li className={`flex items-center gap-3 px-4 py-3 transition-base ${done ? 'opacity-50' : 'hover:bg-[var(--surface-subtle)]'}`}>
      <button
        onClick={() => onToggle(task._id, task.status)}
        aria-label={done ? `Mark "${task.title}" as pending` : `Mark "${task.title}" as done`}
        className="shrink-0 text-[var(--text-muted)] hover:text-[var(--accent)] transition-base focus-visible:outline-2 focus-visible:outline-[var(--accent)] rounded"
      >
        {done
          ? <CheckSquare className="w-5 h-5 text-[var(--success)]" />
          : <Square      className="w-5 h-5" />}
      </button>
      <span className={`flex-1 text-sm font-inter text-[var(--text)] ${done ? 'line-through' : ''}`}>
        {task.title}
      </span>
      {!done && <Badge variant={variant}>{label}</Badge>}
      {task.assignedTo && (
        <Avatar name={task.assignedTo.name} size="sm" aria-label={`Assigned to ${task.assignedTo.name}`} />
      )}
    </li>
  );
};

export default Tasks;
