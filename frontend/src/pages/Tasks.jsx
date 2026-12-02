import React, { useState, useEffect, useContext, useCallback } from 'react';
import {
  Plus, BellRing, CheckSquare, Trash2, Clock, Camera,
} from 'lucide-react';
import api from '../api';
import { AuthContext } from '../context/AuthContext';
import {
  PageContainer, Card, Button, Badge, Avatar,
  EmptyState, Skeleton, IconButton, useToast,
} from '../components/ui/index.js';
import TaskFormModal from '../components/tasks/TaskFormModal';
import TaskDetailModal from '../components/tasks/TaskDetailModal';
import ChoresSection from '../components/tasks/ChoresSection';
import LeaderboardSection from '../components/tasks/LeaderboardSection';

const STATUS_BADGE = {
  todo: 'neutral',
  in_progress: 'accent',
  done: 'success',
};

const PRIO_BADGE = {
  low: 'neutral',
  medium: 'warning',
  high: 'danger',
  urgent: 'danger',
};

const Tasks = () => {
  const { user } = useContext(AuthContext);
  const toast = useToast();

  const [tab, setTab] = useState('tasks'); // 'tasks' | 'chores' | 'leaderboard'
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'todo' | 'in_progress' | 'done'
  const [loading, setLoading] = useState(true);
  const [membersData, setMembersData] = useState(null);
  const [tasks, setTasks] = useState([]);
  const [taskLabels, setTaskLabels] = useState([]);
  const [leadHours, setLeadHours] = useState(24);
  const [nextCursor, setNextCursor] = useState(null);
  const [hasMore, setHasMore] = useState(false);
  const [chores, setChores] = useState([]);
  const [leaderboard, setLeaderboard] = useState(null);

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [activeTask, setActiveTask] = useState(null);

  const houseId = user?.houseId;

  const loadAll = useCallback(async () => {
    if (!houseId) return;
    try {
      const params = { limit: 30 };
      if (statusFilter !== 'all') params.status = statusFilter;

      const [memRes, taskRes, choreRes, lbRes] = await Promise.all([
        api.get(`/houses/${houseId}/members`),
        api.get(`/houses/${houseId}/tasks`, { params }),
        api.get(`/houses/${houseId}/chores`),
        api.get(`/houses/${houseId}/tasks/leaderboard`),
      ]);
      setMembersData(memRes.data);
      setTasks(taskRes.data.items || []);
      setTaskLabels(taskRes.data.taskLabels || []);
      setLeadHours(taskRes.data.taskReminderLeadHours || 24);
      setNextCursor(taskRes.data.nextCursor || null);
      setHasMore(Boolean(taskRes.data.hasMore));
      setChores(choreRes.data.chores || []);
      setLeaderboard(lbRes.data);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, [houseId, statusFilter]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const loadMore = async () => {
    if (!houseId || !nextCursor) return;
    try {
      const params = { limit: 30, cursor: nextCursor };
      if (statusFilter !== 'all') params.status = statusFilter;
      const res = await api.get(`/houses/${houseId}/tasks`, { params });
      setTasks((prev) => [...prev, ...(res.data.items || [])]);
      setNextCursor(res.data.nextCursor || null);
      setHasMore(Boolean(res.data.hasMore));
    } catch {
      toast.push('Could not load more tasks', 'error');
    }
  };

  const handleToggleDone = async (task) => {
    const nextStatus = task.status === 'done' ? 'todo' : 'done';
    if (nextStatus === 'done' && task.requirePhotoProof && !task.proofUploadId) {
      setActiveTask(task);
      toast.push('Upload photo proof before marking this task done', 'info');
      return;
    }
    try {
      await api.patch(`/houses/${houseId}/tasks/${task._id}`, { status: nextStatus });
      toast.push(nextStatus === 'done' ? 'Task completed!' : 'Task reopened', 'success');
      await loadAll();
    } catch (err) {
      toast.push(err.response?.data?.message || 'Could not update task', 'error');
    }
  };

  const handleDeleteTask = async (taskId) => {
    try {
      await api.delete(`/houses/${houseId}/tasks/${taskId}`);
      toast.push('Task deleted', 'info');
      await loadAll();
    } catch (err) {
      toast.push(err.response?.data?.message || 'Could not delete task', 'error');
    }
  };

  const handleNudge = async (taskId) => {
    try {
      await api.post(`/houses/${houseId}/tasks/${taskId}/nudge`);
      toast.push('Gentle nudge sent!', 'success');
    } catch (err) {
      toast.push(err.response?.data?.message || 'Could not nudge task', 'error');
    }
  };

  if (loading || !membersData) {
    return (
      <PageContainer>
        <div className="flex flex-col gap-4">
          <Skeleton className="h-10 w-48" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      </PageContainer>
    );
  }

  const isGuest = membersData.myRole === 'guest';
  const nowTs = Date.now();

  return (
    <PageContainer>
      <div className="flex flex-col gap-6">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-semibold text-[var(--text)] font-inter">Tasks & Chores</h1>
          {!isGuest && tab === 'tasks' && (
            <Button variant="primary" size="sm" onClick={() => setShowCreateModal(true)}>
              <Plus className="w-4 h-4" aria-hidden="true" /> New Task
            </Button>
          )}
        </div>

        {/* Main tabs */}
        <div className="flex gap-1 border-b border-[var(--border)] overflow-x-auto">
          {[
            { id: 'tasks', label: `Tasks (${tasks.length})` },
            { id: 'chores', label: `Chores (${chores.length})` },
            { id: 'leaderboard', label: 'Leaderboard' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={[
                'px-3.5 py-2.5 text-sm font-semibold font-inter whitespace-nowrap transition-base border-b-2',
                tab === t.id
                  ? 'border-[var(--accent)] text-[var(--accent)]'
                  : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text)]',
              ].join(' ')}
            >
              {t.label}
            </button>
          ))}
        </div>

        {tab === 'tasks' && (
          <div className="flex flex-col gap-4">
            {/* Status filter chips */}
            <div className="flex flex-wrap gap-1.5">
              {[
                { id: 'all', label: 'All' },
                { id: 'todo', label: 'To do' },
                { id: 'in_progress', label: 'In progress' },
                { id: 'done', label: 'Done' },
              ].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setStatusFilter(f.id)}
                  className={[
                    'px-3 py-1.5 rounded-full text-xs font-semibold font-inter border transition-base',
                    statusFilter === f.id
                      ? 'border-[var(--accent)] bg-[color-mix(in_srgb,var(--accent)_14%,transparent)] text-[var(--accent)]'
                      : 'border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)] hover:text-[var(--text)]',
                  ].join(' ')}
                >
                  {f.label}
                </button>
              ))}
            </div>

            {tasks.length === 0 ? (
              <Card>
                <EmptyState
                  icon={<CheckSquare className="w-7 h-7" />}
                  title="No tasks found"
                  description="Create a task or set up an auto-rotating chore."
                />
              </Card>
            ) : (
              <div className="flex flex-col gap-3">
                {tasks.map((task) => {
                  const isDone = task.status === 'done';
                  const assignees = task.assignees?.length > 0
                    ? task.assignees
                    : (task.assignedTo ? [task.assignedTo] : []);
                  const assignedToOther = assignees.some((a) => String(a._id || a) !== String(user?._id));
                  const dueMs = task.dueAt ? new Date(task.dueAt).getTime() : null;
                  const isOverdue = Boolean(!isDone && dueMs && dueMs < nowTs);
                  const isDueSoonOrOverdue = Boolean(!isDone && dueMs && (dueMs - nowTs <= leadHours * 3600_000));
                  const subDone = (task.subtasks || []).filter((s) => s.done).length;
                  const subTotal = (task.subtasks || []).length;

                  return (
                    <Card key={task._id} className={isDone ? 'opacity-75' : ''}>
                      <div className="flex items-start gap-3">
                        <input
                          type="checkbox"
                          checked={isDone}
                          disabled={isGuest}
                          aria-label={`Mark "${task.title}" ${isDone ? 'to do' : 'done'}`}
                          onChange={() => handleToggleDone(task)}
                          className="mt-1 w-5 h-5 accent-[var(--accent)] shrink-0 cursor-pointer"
                        />

                        <div
                          className="flex-1 min-w-0 cursor-pointer"
                          onClick={() => setActiveTask(task)}
                        >
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className={`text-sm font-semibold font-inter text-[var(--text)] ${isDone ? 'line-through' : ''}`}>
                              {task.title}
                            </span>
                            <Badge variant={STATUS_BADGE[task.status] || 'neutral'}>
                              {task.status.replace('_', ' ')}
                            </Badge>
                            <Badge variant={PRIO_BADGE[task.priority] || 'neutral'}>
                              {task.priority}
                            </Badge>
                            {isOverdue && <Badge variant="danger">Overdue</Badge>}
                            {task.requirePhotoProof && (
                              <Badge variant="neutral">
                                <Camera className="w-3 h-3 mr-1" aria-hidden="true" />
                                Proof
                              </Badge>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-3 mt-1.5 text-xs text-[var(--text-muted)] font-inter">
                            {task.dueAt && (
                              <span className="inline-flex items-center gap-1 font-space-mono">
                                <Clock className="w-3 h-3" aria-hidden="true" />
                                {new Date(task.dueAt).toLocaleDateString()}
                              </span>
                            )}
                            {subTotal > 0 && (
                              <span className="font-space-mono">
                                {subDone}/{subTotal} subtasks
                              </span>
                            )}
                            {(task.labels || []).map((lbl) => (
                              <Badge key={lbl} variant="accent">{lbl}</Badge>
                            ))}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <div className="flex -space-x-1.5">
                            {assignees.slice(0, 3).map((a) => (
                              <Avatar key={a._id || a} name={a.name || 'M'} size="sm" />
                            ))}
                          </div>
                          {!isGuest && assignedToOther && isDueSoonOrOverdue && (
                            <IconButton
                              label={`Nudge assignees on ${task.title}`}
                              variant="subtle"
                              size="sm"
                              onClick={() => handleNudge(task._id)}
                            >
                              <BellRing className="w-3.5 h-3.5" />
                            </IconButton>
                          )}
                          {!isGuest && (
                            <IconButton
                              label={`Delete ${task.title}`}
                              variant="danger"
                              size="sm"
                              onClick={() => handleDeleteTask(task._id)}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </IconButton>
                          )}
                        </div>
                      </div>
                    </Card>
                  );
                })}

                {hasMore && (
                  <div className="flex justify-center pt-2">
                    <Button variant="secondary" size="sm" onClick={loadMore}>Load more</Button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {tab === 'chores' && (
          <ChoresSection
            houseId={houseId}
            chores={chores}
            members={membersData.members || []}
            canManage={!isGuest}
            onChanged={loadAll}
          />
        )}

        {tab === 'leaderboard' && (
          <LeaderboardSection leaderboard={leaderboard} />
        )}
      </div>

      {showCreateModal && (
        <TaskFormModal
          houseId={houseId}
          members={membersData.members || []}
          houseLabels={taskLabels}
          onSaved={loadAll}
          onClose={() => setShowCreateModal(false)}
        />
      )}

      {activeTask && (
        <TaskDetailModal
          houseId={houseId}
          task={activeTask}
          canEdit={!isGuest}
          onUpdated={() => loadAll()}
          onClose={() => setActiveTask(null)}
        />
      )}
    </PageContainer>
  );
};

export default Tasks;
