import React, { useState, useEffect, useCallback, useContext } from 'react';
import { Trash2, Send } from 'lucide-react';
import api from '../api';
import { AuthContext } from '../context/AuthContext';
import { Avatar, Button, Input, IconButton, EmptyState } from './ui/index.js';

/**
 * Reusable generic comment thread for tasks, expenses, notices, events, documents, maintenance.
 */
const CommentThread = ({ houseId, entityType, entityId }) => {
  const { user } = useContext(AuthContext);
  const [comments, setComments] = useState([]);
  const [body, setBody] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadComments = useCallback(async () => {
    if (!houseId || !entityType || !entityId) return;
    try {
      const res = await api.get(`/houses/${houseId}/comments`, {
        params: { entityType, entityId },
      });
      setComments(res.data?.items || []);
    } catch {
      // ignore
    }
  }, [houseId, entityType, entityId]);

  useEffect(() => {
    loadComments();
  }, [loadComments]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!body.trim()) return;
    setSubmitting(true);
    try {
      const res = await api.post(`/houses/${houseId}/comments`, {
        entityType,
        entityId,
        body: body.trim(),
      });
      setComments((prev) => [res.data, ...prev]);
      setBody('');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (commentId) => {
    try {
      await api.delete(`/houses/${houseId}/comments/${commentId}`);
      setComments((prev) => prev.filter((c) => c._id !== commentId));
    } catch {
      // ignore
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <form onSubmit={handleSubmit} className="flex items-end gap-2">
        <div className="flex-1">
          <Input
            label="Add a comment"
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Write a comment..."
          />
        </div>
        <Button type="submit" variant="primary" size="md" loading={submitting}>
          <Send className="w-4 h-4" aria-hidden="true" />
          Post
        </Button>
      </form>

      {comments.length === 0 ? (
        <EmptyState title="No comments yet" description="Start the conversation below." />
      ) : (
        <div className="flex flex-col gap-2">
          {comments.map((c) => {
            const isAuthor = String(c.authorId?._id || c.authorId) === String(user?._id);
            return (
              <div
                key={c._id}
                className="flex items-start gap-2.5 p-2.5 rounded-[8px] bg-[var(--surface-subtle)]"
              >
                <Avatar name={c.authorId?.name || 'Member'} size="sm" />
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-semibold text-[var(--text)] font-inter">
                    {c.authorId?.name || 'Member'}
                  </p>
                  <p className="text-sm text-[var(--text)] font-inter break-words">{c.body}</p>
                </div>
                {isAuthor && (
                  <IconButton
                    label="Delete comment"
                    variant="danger"
                    size="sm"
                    onClick={() => handleDelete(c._id)}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </IconButton>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default CommentThread;
