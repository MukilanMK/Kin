import React, { useState, useEffect, useCallback } from 'react';
import { FileText, Plus, Trash2, ExternalLink, UploadCloud, MessageSquare, Lock } from 'lucide-react';
import api from '../../api';
import {
  Card, Button, Input, Badge, IconButton, Modal, EmptyState, FormMessage, useToast,
} from '../ui/index.js';
import CommentThread from '../CommentThread';
import ReactionBar from '../ReactionBar';

const CATEGORIES = ['rent_agreement', 'warranty', 'manual', 'id_doc', 'insurance', 'other'];

const DocumentVaultSection = ({ houseId, myRole = 'member', currentUserId }) => {
  const toast = useToast();
  const [docs, setDocs] = useState([]);
  const [catFilter, setCatFilter] = useState('');
  const [showAdd, setShowAdd] = useState(false);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('other');
  const [tagsText, setTagsText] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [visibility, setVisibility] = useState('all');
  const [notes, setNotes] = useState('');
  const [uploadId, setUploadId] = useState('');
  const [uploadName, setUploadName] = useState('');
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [activeDoc, setActiveDoc] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('');

  const isGuest = myRole === 'guest';
  const isAdmin = myRole === 'admin';

  const load = useCallback(async () => {
    if (!houseId) return;
    try {
      const params = catFilter ? { category: catFilter } : undefined;
      const res = await api.get(`/houses/${houseId}/documents`, { params });
      setDocs(res.data?.documents || []);
    } catch {
      // ignore
    }
  }, [houseId, catFilter]);

  useEffect(() => {
    load();
  }, [load]);

  const handleFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setError('');
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await api.post(`/houses/${houseId}/uploads`, fd);
      setUploadId(res.data._id);
      setUploadName(res.data.originalName);
      toast.push('File ready', 'success');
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
    if (!title.trim() || !uploadId) return setError('Title and uploaded file are required.');
    setSaving(true);
    try {
      await api.post(`/houses/${houseId}/documents`, {
        title: title.trim(),
        category,
        tags: tagsText.split(',').map((t) => t.trim()).filter(Boolean),
        expiryDate: expiryDate || null,
        visibility: isAdmin ? visibility : 'all',
        notes: notes.trim(),
        uploadId,
      });
      toast.push('Document saved to vault', 'success');
      setShowAdd(false);
      setTitle('');
      setTagsText('');
      setExpiryDate('');
      setNotes('');
      setUploadId('');
      setUploadName('');
      await load();
    } catch (err) {
      setError(err.response?.data?.message || 'Could not save document');
    } finally {
      setSaving(false);
    }
  };

  const openSignedPreview = async (doc) => {
    try {
      const res = await api.get(`/houses/${houseId}/documents/${doc._id}/download-token`);
      const apiBase = (api.defaults.baseURL || 'http://localhost:5000/api').replace(/\/api\/?$/, '');
      setPreviewUrl(`${apiBase}${res.data.url}`);
      setActiveDoc(doc);
    } catch (err) {
      toast.push(err.response?.data?.message || 'Could not open document', 'error');
    }
  };

  const handleDelete = async (docId) => {
    try {
      await api.delete(`/houses/${houseId}/documents/${docId}`);
      toast.push('Document deleted', 'info');
      await load();
    } catch (err) {
      toast.push(err.response?.data?.message || 'Could not delete document', 'error');
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <select
          aria-label="Filter documents by category"
          value={catFilter}
          onChange={(e) => setCatFilter(e.target.value)}
          className="min-h-[40px] rounded-[8px] border border-[var(--border)] px-3 py-1.5 text-sm font-inter bg-[var(--surface)] text-[var(--text)]"
        >
          <option value="">All categories</option>
          {CATEGORIES.map((c) => <option key={c} value={c}>{c.replace('_', ' ')}</option>)}
        </select>

        {!isGuest && (
          <Button variant={showAdd ? 'ghost' : 'primary'} size="sm" onClick={() => setShowAdd((v) => !v)}>
            {showAdd ? 'Cancel' : <><Plus className="w-4 h-4" aria-hidden="true" /> Add Document</>}
          </Button>
        )}
      </div>

      {showAdd && (
        <Card>
          <form onSubmit={handleCreate} className="flex flex-col gap-3" noValidate>
            {error && <FormMessage kind="error">{error}</FormMessage>}
            <Input label="Title" placeholder="e.g. Lease Agreement 2026" value={title} onChange={(e) => setTitle(e.target.value)} required />
            <div className="grid sm:grid-cols-3 gap-3">
              <div className="flex flex-col gap-1">
                <label htmlFor="doc-cat" className="text-xs font-semibold text-[var(--text-muted)] font-inter">Category</label>
                <select
                  id="doc-cat"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="min-h-[44px] rounded-[8px] border border-[var(--border)] px-3 py-2 text-sm font-inter bg-[var(--surface)] text-[var(--text)]"
                >
                  {CATEGORIES.map((c) => <option key={c} value={c}>{c.replace('_', ' ')}</option>)}
                </select>
              </div>
              <Input label="Expiry / renewal (optional)" type="date" value={expiryDate} onChange={(e) => setExpiryDate(e.target.value)} />
              {isAdmin && (
                <div className="flex flex-col gap-1">
                  <label htmlFor="doc-vis" className="text-xs font-semibold text-[var(--text-muted)] font-inter">Visibility</label>
                  <select
                    id="doc-vis"
                    value={visibility}
                    onChange={(e) => setVisibility(e.target.value)}
                    className="min-h-[44px] rounded-[8px] border border-[var(--border)] px-3 py-2 text-sm font-inter bg-[var(--surface)] text-[var(--text)]"
                  >
                    <option value="all">All members</option>
                    <option value="admins">Admins only</option>
                  </select>
                </div>
              )}
            </div>
            <Input label="Tags (comma-separated)" placeholder="lease, landlord" value={tagsText} onChange={(e) => setTagsText(e.target.value)} />
            <Input label="Notes (optional)" value={notes} onChange={(e) => setNotes(e.target.value)} />
            <div className="flex items-center justify-between">
              <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent)] cursor-pointer">
                <UploadCloud className="w-4 h-4" aria-hidden="true" />
                {uploading ? 'Uploading...' : (uploadName || 'Upload PDF or Image (max 5 MB)')}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif,application/pdf"
                  onChange={handleFile}
                  disabled={uploading}
                  className="sr-only"
                />
              </label>
              <Button type="submit" variant="primary" size="sm" loading={saving}>Save</Button>
            </div>
          </form>
        </Card>
      )}

      {docs.length === 0 ? (
        <Card>
          <EmptyState icon={<FileText className="w-7 h-7" />} title="Document vault is empty" description="Store lease agreements, manuals, and warranties safely." />
        </Card>
      ) : (
        <div className="flex flex-col gap-3">
          {docs.map((doc) => {
            const canDel = isAdmin || (String(doc.uploadedBy?._id || doc.uploadedBy) === String(currentUserId) && !isGuest);
            return (
              <Card key={doc._id}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-base font-semibold text-[var(--text)] font-inter">{doc.title}</h3>
                      <Badge variant="neutral">{doc.category.replace('_', ' ')}</Badge>
                      {doc.visibility === 'admins' && (
                        <Badge variant="warning">
                          <Lock className="w-3 h-3 mr-1" aria-hidden="true" /> Admins only
                        </Badge>
                      )}
                    </div>
                    {doc.expiryDate && (
                      <p className="text-xs font-space-mono text-[var(--text-muted)] mt-1">
                        Expires {new Date(doc.expiryDate).toLocaleDateString()}
                      </p>
                    )}
                    {doc.notes && <p className="text-xs text-[var(--text-muted)] font-inter mt-1">{doc.notes}</p>}
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <IconButton label="Open document" size="sm" onClick={() => openSignedPreview(doc)}>
                      <MessageSquare className="w-4 h-4" />
                    </IconButton>
                    {canDel && (
                      <IconButton label="Delete document" variant="danger" size="sm" onClick={() => handleDelete(doc._id)}>
                        <Trash2 className="w-4 h-4" />
                      </IconButton>
                    )}
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {activeDoc && (
        <Modal title={activeDoc.title} onClose={() => { setActiveDoc(null); setPreviewUrl(''); }} size="lg">
          <div className="flex flex-col gap-4">
            {previewUrl && (
              <div className="flex flex-col gap-2">
                <a
                  href={previewUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent)] hover:underline self-end"
                >
                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" /> Open expiring link (5m)
                </a>
                {activeDoc.uploadId?.mimeType === 'application/pdf' ? (
                  <iframe src={previewUrl} title={activeDoc.title} className="w-full h-72 rounded-[8px] border border-[var(--border)]" />
                ) : (
                  <img src={previewUrl} alt={activeDoc.title} className="max-h-72 mx-auto rounded-[8px] border border-[var(--border)]" />
                )}
              </div>
            )}
            <ReactionBar houseId={houseId} entityType="document" entityId={activeDoc._id} />
            <CommentThread houseId={houseId} entityType="document" entityId={activeDoc._id} />
          </div>
        </Modal>
      )}
    </div>
  );
};

export default DocumentVaultSection;
