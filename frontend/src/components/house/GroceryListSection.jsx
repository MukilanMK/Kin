import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  Plus, Trash2, Check, Copy, ChevronDown, Pencil, ShoppingBasket, X,
} from 'lucide-react';
import api from '../../api';
import {
  Card, Button, Input, Badge, IconButton,
  EmptyState, Skeleton, Modal, useToast,
} from '../ui/index.js';

const GroceryListSection = ({ houseId, myRole = 'member', currentUserId }) => {
  const toast = useToast();
  const isGuest = myRole === 'guest';

  // ── State ──────────────────────────────────────────────────────────────────
  const [lists, setLists]               = useState([]);
  const [activeListId, setActiveListId] = useState(null);
  const [items, setItems]               = useState([]);
  const [loading, setLoading]           = useState(true);
  const [itemsLoading, setItemsLoading] = useState(false);

  const [quickAdd, setQuickAdd]   = useState('');
  const [quickQty, setQuickQty]   = useState('1');
  const quickRef = useRef(null);

  const [editingItem, setEditingItem]   = useState(null); // { _id, name, quantity, note, category }
  const [bulkMoveOpen, setBulkMoveOpen] = useState(false);
  const [bulkExpiry, setBulkExpiry]     = useState('');
  const [bulkMoving, setBulkMoving]     = useState(false);

  const [renameOpen, setRenameOpen]   = useState(false);
  const [renameName, setRenameName]   = useState('');
  const [newListOpen, setNewListOpen] = useState(false);
  const [newListName, setNewListName] = useState('');

  const [listMenuOpen, setListMenuOpen] = useState(false);

  // ── Load lists ─────────────────────────────────────────────────────────────
  const loadLists = useCallback(async () => {
    if (!houseId) return;
    try {
      const res = await api.get(`/houses/${houseId}/grocery-lists`);
      const fetched = res.data.lists || [];
      setLists(fetched);
      if (!activeListId && fetched.length > 0) {
        setActiveListId(String(fetched[0]._id));
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, [houseId, activeListId]);

  useEffect(() => { loadLists(); }, [loadLists]);

  // ── Load items for active list ─────────────────────────────────────────────
  const loadItems = useCallback(async () => {
    if (!activeListId) return;
    setItemsLoading(true);
    try {
      const res = await api.get(`/houses/${houseId}/grocery-lists/${activeListId}/items`);
      setItems(res.data.items || []);
    } catch (err) {
      console.error(err);
    } finally {
      setItemsLoading(false);
    }
  }, [houseId, activeListId]);

  useEffect(() => { loadItems(); }, [loadItems]);

  const activeList = lists.find((l) => String(l._id) === String(activeListId));
  const checkedCount = items.filter((i) => i.checked).length;
  const isAdmin   = myRole === 'admin';
  const isCreator = activeList && String(activeList.createdBy) === String(currentUserId);
  const canManageList = isAdmin || isCreator;

  // ── Quick add (Enter key) ─────────────────────────────────────────────────
  const handleQuickAdd = async (e) => {
    e.preventDefault();
    if (!quickAdd.trim() || isGuest) return;
    try {
      await api.post(`/houses/${houseId}/grocery-lists/${activeListId}/items`, {
        name: quickAdd.trim(),
        quantity: quickQty || '1',
      });
      setQuickAdd('');
      setQuickQty('1');
      await loadItems();
      quickRef.current?.focus();
    } catch {
      toast.push('Could not add item', 'error');
    }
  };

  // ── Check / uncheck ───────────────────────────────────────────────────────
  const handleToggle = async (item) => {
    if (isGuest) return;
    try {
      await api.patch(
        `/houses/${houseId}/grocery-lists/${activeListId}/items/${item._id}`,
        { checked: !item.checked }
      );
      setItems((prev) =>
        prev.map((i) =>
          i._id === item._id
            ? { ...i, checked: !i.checked, checkedBy: !i.checked ? { _id: currentUserId } : null }
            : i
        )
      );
    } catch {
      toast.push('Could not update item', 'error');
    }
  };

  // ── Delete item ───────────────────────────────────────────────────────────
  const handleDeleteItem = async (itemId) => {
    if (isGuest) return;
    try {
      await api.delete(`/houses/${houseId}/grocery-lists/${activeListId}/items/${itemId}`);
      setItems((prev) => prev.filter((i) => i._id !== itemId));
    } catch {
      toast.push('Could not delete item', 'error');
    }
  };

  // ── Clear checked ─────────────────────────────────────────────────────────
  const handleClearChecked = async () => {
    if (isGuest || checkedCount === 0) return;
    try {
      await api.post(`/houses/${houseId}/grocery-lists/${activeListId}/items/clear-checked`);
      setItems((prev) => prev.filter((i) => !i.checked));
      toast.push(`Cleared ${checkedCount} checked item${checkedCount > 1 ? 's' : ''}`, 'info');
    } catch {
      toast.push('Could not clear items', 'error');
    }
  };

  // ── Save edit ─────────────────────────────────────────────────────────────
  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!editingItem) return;
    try {
      await api.patch(
        `/houses/${houseId}/grocery-lists/${activeListId}/items/${editingItem._id}`,
        {
          name:     editingItem.name,
          quantity: editingItem.quantity,
          note:     editingItem.note,
          category: editingItem.category,
        }
      );
      await loadItems();
      setEditingItem(null);
      toast.push('Item updated', 'success');
    } catch {
      toast.push('Could not update item', 'error');
    }
  };

  // ── Bulk move to pantry ───────────────────────────────────────────────────
  const handleBulkMove = async (e) => {
    e.preventDefault();
    setBulkMoving(true);
    try {
      const res = await api.post(
        `/houses/${houseId}/grocery-lists/${activeListId}/bulk-move-to-pantry`,
        { expiryDate: bulkExpiry || undefined }
      );
      toast.push(`Moved ${res.data.moved} item${res.data.moved > 1 ? 's' : ''} to pantry`, 'success');
      setBulkMoveOpen(false);
      setBulkExpiry('');
      await loadItems();
    } catch (err) {
      toast.push(err.response?.data?.message || 'Could not move items', 'error');
    } finally {
      setBulkMoving(false);
    }
  };

  // ── Copy list as text ─────────────────────────────────────────────────────
  const handleCopyText = () => {
    const lines = items.map((i) =>
      `${i.checked ? '✓' : '○'} ${i.name}${i.quantity !== '1' ? ` (${i.quantity})` : ''}${i.note ? ` — ${i.note}` : ''}`
    );
    const text = `${activeList?.name || 'Grocery List'}\n\n${lines.join('\n')}`;
    navigator.clipboard.writeText(text).then(() => toast.push('Copied to clipboard', 'success'));
  };

  // ── List management ───────────────────────────────────────────────────────
  const handleCreateList = async (e) => {
    e.preventDefault();
    if (!newListName.trim()) return;
    try {
      const res = await api.post(`/houses/${houseId}/grocery-lists`, { name: newListName.trim() });
      await loadLists();
      setActiveListId(String(res.data.list._id));
      setNewListOpen(false);
      setNewListName('');
    } catch (err) {
      toast.push(err.response?.data?.message || 'Could not create list', 'error');
    }
  };

  const handleRenameList = async (e) => {
    e.preventDefault();
    if (!renameName.trim()) return;
    try {
      await api.patch(`/houses/${houseId}/grocery-lists/${activeListId}`, { name: renameName.trim() });
      await loadLists();
      setRenameOpen(false);
      toast.push('List renamed', 'success');
    } catch (err) {
      toast.push(err.response?.data?.message || 'Could not rename list', 'error');
    }
  };

  const handleDeleteList = async () => {
    if (!window.confirm(`Delete "${activeList?.name}"? This cannot be undone.`)) return;
    try {
      await api.delete(`/houses/${houseId}/grocery-lists/${activeListId}`);
      const remaining = lists.filter((l) => String(l._id) !== String(activeListId));
      setLists(remaining);
      setActiveListId(remaining[0] ? String(remaining[0]._id) : null);
      toast.push('List deleted', 'info');
    } catch (err) {
      toast.push(err.response?.data?.message || 'Could not delete list', 'error');
    }
  };

  // ── Render ────────────────────────────────────────────────────────────────
  if (loading) {
    return (
      <div className="flex flex-col gap-4">
        <Skeleton className="h-10 w-48" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  // Group items: unchecked first, then checked
  const unchecked = items.filter((i) => !i.checked);
  const checked   = items.filter((i) => i.checked);

  return (
    <div className="flex flex-col gap-5">

      {/* ── List picker + actions bar ───────────────────────────────────── */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          {/* List selector */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setListMenuOpen((v) => !v)}
              className="flex items-center gap-1.5 px-3 py-2 rounded-[8px] border border-[var(--border)] bg-[var(--surface)] text-sm font-semibold font-inter text-[var(--text)] hover:bg-[var(--surface-subtle)] transition-base"
            >
              {activeList?.name || 'Select list'}
              <ChevronDown className="w-3.5 h-3.5 text-[var(--text-muted)]" />
            </button>
            {listMenuOpen && (
              <div className="absolute top-full left-0 mt-1 z-20 min-w-[180px] bg-[var(--surface)] border border-[var(--border)] rounded-[10px] shadow-[var(--shadow-md)] overflow-hidden">
                {lists.map((l) => (
                  <button
                    key={l._id}
                    type="button"
                    onClick={() => { setActiveListId(String(l._id)); setListMenuOpen(false); }}
                    className={[
                      'w-full text-left px-4 py-2.5 text-sm font-inter transition-base',
                      String(l._id) === String(activeListId)
                        ? 'text-[var(--accent)] font-semibold bg-[color-mix(in_srgb,var(--accent)_8%,transparent)]'
                        : 'text-[var(--text)] hover:bg-[var(--surface-subtle)]',
                    ].join(' ')}
                  >
                    {l.name}
                    {l.isDefault && <span className="ml-2 text-xs text-[var(--text-muted)]">default</span>}
                  </button>
                ))}
                {!isGuest && (
                  <button
                    type="button"
                    onClick={() => { setListMenuOpen(false); setNewListOpen(true); }}
                    className="w-full text-left px-4 py-2.5 text-sm font-inter text-[var(--accent)] border-t border-[var(--border)] hover:bg-[var(--surface-subtle)] transition-base flex items-center gap-2"
                  >
                    <Plus className="w-3.5 h-3.5" /> New list
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Progress counter */}
          {items.length > 0 && (
            <span className="text-xs text-[var(--text-muted)] font-inter">
              {checkedCount} of {items.length} got
            </span>
          )}
        </div>

        {/* Action buttons */}
        <div className="flex items-center gap-2 flex-wrap">
          {!isGuest && checkedCount > 0 && (
            <>
              <Button variant="secondary" size="sm" onClick={() => setBulkMoveOpen(true)}>
                <ShoppingBasket className="w-4 h-4" /> Move to Pantry
              </Button>
              <Button variant="ghost" size="sm" onClick={handleClearChecked}>
                <Trash2 className="w-4 h-4" /> Clear checked
              </Button>
            </>
          )}
          <IconButton label="Copy list as text" variant="subtle" size="sm" onClick={handleCopyText}>
            <Copy className="w-4 h-4" />
          </IconButton>
          {canManageList && !activeList?.isDefault && (
            <>
              <IconButton
                label="Rename list"
                variant="subtle"
                size="sm"
                onClick={() => { setRenameName(activeList?.name || ''); setRenameOpen(true); }}
              >
                <Pencil className="w-4 h-4" />
              </IconButton>
              <IconButton
                label="Delete list"
                variant="danger"
                size="sm"
                onClick={handleDeleteList}
              >
                <Trash2 className="w-4 h-4" />
              </IconButton>
            </>
          )}
        </div>
      </div>

      {/* ── Progress bar ────────────────────────────────────────────────── */}
      {items.length > 0 && (
        <div className="h-1.5 w-full rounded-full bg-[var(--surface-subtle)] overflow-hidden">
          <div
            className="h-full rounded-full bg-[var(--success)] transition-all duration-300"
            style={{ width: `${Math.round((checkedCount / items.length) * 100)}%` }}
          />
        </div>
      )}

      {/* ── Quick-add form ───────────────────────────────────────────────── */}
      {!isGuest && activeListId && (
        <form onSubmit={handleQuickAdd} className="flex items-center gap-2" aria-label="Add grocery item">
          <input
            ref={quickRef}
            type="text"
            className="flex-1 rounded-[8px] border border-[var(--border)] px-3 py-2 text-sm font-inter bg-[var(--surface)] text-[var(--text)] placeholder:text-[var(--text-muted)] focus-visible:outline-2 focus-visible:outline-[var(--accent)] transition-base"
            placeholder="Add item and press Enter…"
            value={quickAdd}
            onChange={(e) => setQuickAdd(e.target.value)}
          />
          <input
            type="text"
            aria-label="Quantity"
            className="w-16 rounded-[8px] border border-[var(--border)] px-2 py-2 text-sm font-inter text-center bg-[var(--surface)] text-[var(--text)] focus-visible:outline-2 focus-visible:outline-[var(--accent)] transition-base"
            value={quickQty}
            onChange={(e) => setQuickQty(e.target.value)}
            placeholder="Qty"
          />
          <Button type="submit" variant="primary" size="sm" aria-label="Add item">
            <Plus className="w-4 h-4" />
          </Button>
        </form>
      )}

      {/* ── Item list ───────────────────────────────────────────────────── */}
      {itemsLoading ? (
        <Skeleton className="h-48 w-full" />
      ) : items.length === 0 ? (
        <Card>
          <EmptyState
            icon={ShoppingBasket}
            title="List is empty"
            body={isGuest ? 'No items yet.' : 'Start typing above to add your first item.'}
          />
        </Card>
      ) : (
        <Card noPadding>
          <ul className="divide-y divide-[var(--border)]">
            {/* Unchecked items first */}
            {unchecked.map((item) => (
              <ItemRow
                key={item._id}
                item={item}
                isGuest={isGuest}
                onToggle={handleToggle}
                onEdit={setEditingItem}
                onDelete={handleDeleteItem}
              />
            ))}
            {/* Checked items — dimmed */}
            {checked.map((item) => (
              <ItemRow
                key={item._id}
                item={item}
                isGuest={isGuest}
                onToggle={handleToggle}
                onEdit={setEditingItem}
                onDelete={handleDeleteItem}
                isDone
              />
            ))}
          </ul>
        </Card>
      )}

      {/* ── Edit item modal ──────────────────────────────────────────────── */}
      {editingItem && (
        <Modal title="Edit item" onClose={() => setEditingItem(null)} size="sm">
          <form onSubmit={handleSaveEdit} className="flex flex-col gap-4" noValidate>
            <Input label="Name"     value={editingItem.name}     onChange={(e) => setEditingItem({ ...editingItem, name: e.target.value })}     required />
            <Input label="Quantity" value={editingItem.quantity} onChange={(e) => setEditingItem({ ...editingItem, quantity: e.target.value })} placeholder="e.g. 2 kg" />
            <Input label="Note"     value={editingItem.note}     onChange={(e) => setEditingItem({ ...editingItem, note: e.target.value })}     placeholder="optional note" />
            <Input label="Category" value={editingItem.category} onChange={(e) => setEditingItem({ ...editingItem, category: e.target.value })} placeholder="e.g. produce" />
            <div className="flex justify-end gap-2 pt-2 border-t border-[var(--border)]">
              <Button type="button" variant="ghost" onClick={() => setEditingItem(null)}>Cancel</Button>
              <Button type="submit" variant="primary">Save</Button>
            </div>
          </form>
        </Modal>
      )}

      {/* ── Bulk move to pantry modal ────────────────────────────────────── */}
      {bulkMoveOpen && (
        <Modal title="Move to Pantry" onClose={() => setBulkMoveOpen(false)} size="sm">
          <form onSubmit={handleBulkMove} className="flex flex-col gap-4" noValidate>
            <p className="text-sm font-inter text-[var(--text-muted)]">
              {checkedCount} checked item{checkedCount > 1 ? 's' : ''} will be moved to your pantry inventory.
            </p>
            <Input label="Expiry date (optional)" type="date" value={bulkExpiry} onChange={(e) => setBulkExpiry(e.target.value)} />
            <div className="flex justify-end gap-2 pt-2 border-t border-[var(--border)]">
              <Button type="button" variant="ghost" onClick={() => setBulkMoveOpen(false)}>Cancel</Button>
              <Button type="submit" variant="primary" loading={bulkMoving}>Move</Button>
            </div>
          </form>
        </Modal>
      )}

      {/* ── New list modal ───────────────────────────────────────────────── */}
      {newListOpen && (
        <Modal title="New grocery list" onClose={() => setNewListOpen(false)} size="sm">
          <form onSubmit={handleCreateList} className="flex flex-col gap-4" noValidate>
            <Input label="List name" placeholder="e.g. Weekly, Party" value={newListName} onChange={(e) => setNewListName(e.target.value)} required />
            <div className="flex justify-end gap-2 pt-2 border-t border-[var(--border)]">
              <Button type="button" variant="ghost" onClick={() => setNewListOpen(false)}>Cancel</Button>
              <Button type="submit" variant="primary">Create</Button>
            </div>
          </form>
        </Modal>
      )}

      {/* ── Rename list modal ────────────────────────────────────────────── */}
      {renameOpen && (
        <Modal title="Rename list" onClose={() => setRenameOpen(false)} size="sm">
          <form onSubmit={handleRenameList} className="flex flex-col gap-4" noValidate>
            <Input label="New name" value={renameName} onChange={(e) => setRenameName(e.target.value)} required />
            <div className="flex justify-end gap-2 pt-2 border-t border-[var(--border)]">
              <Button type="button" variant="ghost" onClick={() => setRenameOpen(false)}>Cancel</Button>
              <Button type="submit" variant="primary">Rename</Button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
};

// ── Item row sub-component ─────────────────────────────────────────────────────
const ItemRow = ({ item, isGuest, onToggle, onEdit, onDelete, isDone = false }) => (
  <li className={`flex items-center gap-3 px-4 py-3 transition-base group ${isDone ? 'opacity-50' : 'hover:bg-[var(--surface-subtle)]'}`}>
    <button
      type="button"
      onClick={() => onToggle(item)}
      disabled={isGuest}
      aria-label={isDone ? `Uncheck ${item.name}` : `Check ${item.name}`}
      className={[
        'shrink-0 w-5 h-5 rounded border-2 flex items-center justify-center transition-base',
        isDone
          ? 'border-[var(--success)] bg-[var(--success)]'
          : 'border-[var(--border)] hover:border-[var(--accent)]',
        isGuest ? 'cursor-not-allowed' : 'cursor-pointer',
      ].join(' ')}
    >
      {isDone && <Check className="w-3 h-3 text-white" aria-hidden="true" />}
    </button>

    <div className="flex-1 min-w-0">
      <span className={`text-sm font-inter text-[var(--text)] ${isDone ? 'line-through' : ''}`}>
        {item.name}
      </span>
      {item.quantity && item.quantity !== '1' && (
        <span className="ml-2 text-xs text-[var(--text-muted)] font-space-mono">{item.quantity}</span>
      )}
      {item.note && (
        <p className="text-xs text-[var(--text-muted)] font-inter mt-0.5 truncate">{item.note}</p>
      )}
    </div>

    {item.category && (
      <Badge variant="neutral" className="shrink-0">{item.category}</Badge>
    )}

    {!isGuest && (
      <div className="flex gap-1 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-base">
        <IconButton
          label={`Edit ${item.name}`}
          size="sm"
          variant="ghost"
          onClick={() => onEdit({ _id: item._id, name: item.name, quantity: item.quantity || '1', note: item.note || '', category: item.category || '' })}
        >
          <Pencil className="w-3.5 h-3.5" />
        </IconButton>
        <IconButton
          label={`Delete ${item.name}`}
          size="sm"
          variant="danger"
          onClick={() => onDelete(item._id)}
        >
          <X className="w-3.5 h-3.5" />
        </IconButton>
      </div>
    )}
  </li>
);

export default GroceryListSection;
