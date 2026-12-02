import React, { useState, useEffect, useContext, useCallback } from 'react';
import { Plus, Minus, ShoppingBasket } from 'lucide-react';
import api from '../api';
import { AuthContext } from '../context/AuthContext';
import {
  PageContainer, Card, SectionLabel, Button, Input,
  EmptyState, Skeleton, IconButton,
} from '../components/ui/index.js';

const Pantry = () => {
  const { user } = useContext(AuthContext);
  const [items, setItems]           = useState([]);
  const [house, setHouse]           = useState(null);
  const [showForm, setShowForm]     = useState(false);
  const [formData, setFormData]     = useState({ name: '', quantity: 1, expiryDate: '' });
  const [groceryName, setGroceryName] = useState('');
  const [groceryQty, setGroceryQty]   = useState(1);
  const [selectedItems, setSelectedItems] = useState([]);
  const [bulkExpiry, setBulkExpiry] = useState('');
  const [showBulkForm, setShowBulkForm] = useState(false);

  const fetchData = useCallback(async () => {
    if (!user?.houseId) return;
    try {
      const [pantryRes, houseRes] = await Promise.all([
        api.get(`/house/${user.houseId}/pantry`),
        api.get(`/house/${user.houseId}`),
      ]);
      setItems(pantryRes.data);
      setHouse(houseRes.data);
    } catch (err) { console.error(err); }
  }, [user]);

  useEffect(() => { fetchData(); }, [fetchData]);

  const handleAddGrocery = async (e) => {
    e.preventDefault();
    if (!groceryName.trim()) return;
    try {
      const res = await api.post(`/house/${user.houseId}/grocery`, { name: groceryName, quantity: groceryQty });
      setHouse(res.data); setGroceryName(''); setGroceryQty(1);
    } catch (err) { console.error(err); }
  };

  const toggleSelect = (id) => {
    setSelectedItems((prev) =>
      prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id],
    );
  };

  const handleBulkAdd = async (e) => {
    e.preventDefault();
    if (selectedItems.length === 0) return;
    try {
      const res = await api.post(`/house/${user.houseId}/grocery/bulk-pantry`, {
        itemIds: selectedItems, expiryDate: bulkExpiry,
      });
      setHouse(res.data);
      const pantryRes = await api.get(`/house/${user.houseId}/pantry`);
      setItems(pantryRes.data);
      setSelectedItems([]); setShowBulkForm(false); setBulkExpiry('');
    } catch (err) { console.error(err); }
  };

  const handleSubmitPantry = async (e) => {
    e.preventDefault();
    try {
      const res = await api.post(`/house/${user.houseId}/pantry`, formData);
      setItems((prev) => [...prev, res.data]);
      setShowForm(false); setFormData({ name: '', quantity: 1, expiryDate: '' });
    } catch (err) { console.error(err); }
  };

  const handleReduceQuantity = async (itemId) => {
    try {
      const res = await api.put(`/house/${user.houseId}/pantry/${itemId}/use`);
      if (res.data.deleted) setItems((prev) => prev.filter((i) => i._id !== itemId));
      else setItems((prev) => prev.map((i) => (i._id === itemId ? res.data : i)));
    } catch (err) { console.error(err); }
  };

  if (!house) {
    return (
      <PageContainer>
        <div className="flex flex-col gap-4">
          <Skeleton className="h-64 w-full max-w-sm" />
          <Skeleton className="h-48 w-full" />
        </div>
      </PageContainer>
    );
  }

  return (
    <PageContainer>
      <div className="flex flex-col gap-8">

        {/* ── Header ───────────────────────────────────────────────────── */}
        <h1 className="text-2xl font-semibold text-[var(--text)] font-inter">Pantry</h1>

        {/* ── Grocery list — the notepad card ──────────────────────────── */}
        <section aria-labelledby="grocery-heading">
          <SectionLabel id="grocery-heading" className="mb-3">Grocery List</SectionLabel>

          {/* Notepad-styled card */}
          <div className="relative bg-[var(--surface)] rounded-[12px] border border-[var(--border)] shadow-[var(--shadow-md)] max-w-sm overflow-hidden">
            {/* Spiral binding decorative strip */}
            <div className="h-3 bg-[var(--surface-subtle)] border-b border-[var(--border)] flex items-center justify-around px-4">
              {Array.from({ length: 10 }).map((_, i) => (
                <div key={i} className="w-1.5 h-4 rounded-full bg-[var(--border)]" aria-hidden="true" />
              ))}
            </div>

            <div className="px-5 pb-5 pt-4">
              <h2 className="text-base font-semibold text-[var(--text)] font-inter text-center mb-4">
                Grocery List
              </h2>

              {/* Items */}
              <ul className="flex flex-col gap-1 mb-4">
                {house.groceryList?.length > 0 ? (
                  house.groceryList.map((item) => (
                    <li
                      key={item._id}
                      className="flex items-center gap-3 py-1.5 border-b border-[color-mix(in_srgb,var(--accent)_15%,transparent)] cursor-pointer"
                      onClick={() => toggleSelect(item._id)}
                    >
                      <div className={[
                        'w-4 h-4 border-2 rounded shrink-0 flex items-center justify-center transition-base',
                        selectedItems.includes(item._id)
                          ? 'border-[var(--accent)] bg-[var(--accent)]'
                          : 'border-[var(--border)]',
                      ].join(' ')}>
                        {selectedItems.includes(item._id) && (
                          <svg className="w-2.5 h-2.5 text-white" viewBox="0 0 12 12" fill="none" aria-hidden="true">
                            <path d="M2 6l3 3 5-5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
                          </svg>
                        )}
                      </div>
                      <span className={`flex-1 text-sm font-inter text-[var(--text)] ${selectedItems.includes(item._id) ? 'line-through opacity-60' : ''}`}>
                        {item.name}
                      </span>
                      <span className="text-xs text-[var(--text-muted)] font-inter">×{item.quantity || 1}</span>
                    </li>
                  ))
                ) : (
                  <li className="text-sm font-inter text-[var(--text-muted)] italic text-center py-4">List is empty.</li>
                )}
              </ul>

              {/* Bulk-add-to-pantry action */}
              {selectedItems.length > 0 && (
                <div className="mb-4 p-3 bg-[var(--surface-subtle)] rounded-[8px] border border-[var(--border)]">
                  <p className="text-xs font-semibold text-[var(--text)] font-inter mb-2">
                    {selectedItems.length} item{selectedItems.length > 1 ? 's' : ''} selected
                  </p>
                  {!showBulkForm ? (
                    <Button variant="primary" size="sm" className="w-full" onClick={() => setShowBulkForm(true)}>
                      Move to Pantry
                    </Button>
                  ) : (
                    <form onSubmit={handleBulkAdd} className="flex flex-col gap-2" noValidate>
                      <Input label="Expiry date (optional)" type="date" value={bulkExpiry} onChange={(e) => setBulkExpiry(e.target.value)} />
                      <div className="flex gap-2">
                        <Button type="button" variant="ghost" size="sm" className="flex-1" onClick={() => setShowBulkForm(false)}>Cancel</Button>
                        <Button type="submit" variant="primary" size="sm" className="flex-1">Confirm</Button>
                      </div>
                    </form>
                  )}
                </div>
              )}

              {/* Add grocery */}
              <form onSubmit={handleAddGrocery} className="flex items-end gap-2 pt-3 border-t border-[var(--border)]" noValidate>
                <input
                  type="text"
                  className="flex-1 rounded-[8px] border border-[var(--border)] px-3 py-2 text-sm font-inter bg-[var(--surface)] text-[var(--text)] placeholder:text-[var(--text-muted)] focus-visible:outline-2 focus-visible:outline-[var(--accent)] transition-base"
                  placeholder="Add item…"
                  value={groceryName}
                  onChange={(e) => setGroceryName(e.target.value)}
                  required
                />
                <input
                  type="number"
                  min="1"
                  aria-label="Quantity"
                  className="w-16 rounded-[8px] border border-[var(--border)] px-2 py-2 text-sm font-inter text-center bg-[var(--surface)] text-[var(--text)] focus-visible:outline-2 focus-visible:outline-[var(--accent)] transition-base"
                  value={groceryQty}
                  onChange={(e) => setGroceryQty(e.target.value)}
                  required
                />
                <Button type="submit" variant="primary" size="sm" aria-label="Add to grocery list">
                  <Plus className="w-4 h-4" />
                </Button>
              </form>
            </div>
          </div>
        </section>

        {/* ── Pantry inventory ─────────────────────────────────────────── */}
        <section aria-labelledby="pantry-heading">
          <div className="flex items-center justify-between mb-3">
            <SectionLabel id="pantry-heading">Pantry Inventory</SectionLabel>
            <Button
              variant={showForm ? 'ghost' : 'secondary'}
              size="sm"
              onClick={() => setShowForm((v) => !v)}
            >
              {showForm ? 'Cancel' : <><Plus className="w-4 h-4" /> Add directly</>}
            </Button>
          </div>

          {showForm && (
            <Card className="mb-4 max-w-sm">
              <form onSubmit={handleSubmitPantry} className="flex flex-col gap-4" noValidate>
                <Input label="Item name" type="text" placeholder="e.g. Rice" value={formData.name} onChange={(e) => setFormData({ ...formData, name: e.target.value })} required />
                <div className="grid grid-cols-2 gap-4">
                  <Input label="Quantity" type="number" min="1" value={formData.quantity} onChange={(e) => setFormData({ ...formData, quantity: e.target.value })} required />
                  <Input label="Expiry (optional)" type="date" value={formData.expiryDate} onChange={(e) => setFormData({ ...formData, expiryDate: e.target.value })} />
                </div>
                <div className="flex justify-end gap-2">
                  <Button type="button" variant="ghost" size="sm" onClick={() => setShowForm(false)}>Cancel</Button>
                  <Button type="submit" variant="primary" size="sm">Add</Button>
                </div>
              </form>
            </Card>
          )}

          <Card noPadding>
            {items.length === 0 ? (
              <EmptyState
                icon={ShoppingBasket}
                title="Pantry is empty"
                body="Move items from your grocery list or add them directly."
              />
            ) : (
              <>
                <div className="grid grid-cols-[1fr_auto_auto] px-4 py-2 border-b border-[var(--border)] text-xs font-semibold text-[var(--text-muted)] font-inter uppercase tracking-wider">
                  <span>Item</span>
                  <span className="text-right pr-4">Qty</span>
                  <span>Use</span>
                </div>
                <ul className="divide-y divide-[var(--border)]">
                  {items.map((item) => (
                    <li key={item._id} className="grid grid-cols-[1fr_auto_auto] items-center px-4 py-3 hover:bg-[var(--surface-subtle)] transition-base gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[var(--text)] font-inter truncate">{item.name}</p>
                        {item.usageHistory?.length > 0 && (
                          <p className="text-xs text-[var(--text-muted)] font-inter mt-0.5 truncate">
                            Last used: {item.usageHistory[item.usageHistory.length - 1].usedBy?.name || 'someone'}
                          </p>
                        )}
                      </div>
                      <span className="font-space-mono text-base font-bold text-[var(--text)] w-8 text-right pr-4">
                        {item.quantity}
                      </span>
                      <IconButton
                        label={`Use one ${item.name}`}
                        variant="subtle"
                        size="sm"
                        onClick={() => handleReduceQuantity(item._id)}
                      >
                        <Minus className="w-3.5 h-3.5" />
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

export default Pantry;
