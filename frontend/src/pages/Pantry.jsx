/**
 * Pantry page — shows only the pantry inventory.
 * The grocery list has moved to House Hub → Grocery tab (Change 4).
 * Pantry inventory still uses the legacy /house/:id/pantry routes.
 */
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
  const [items, setItems]       = useState([]);
  const [loading, setLoading]   = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [formData, setFormData] = useState({ name: '', quantity: 1, expiryDate: '' });

  const fetchItems = useCallback(async () => {
    if (!user?.houseId) return;
    try {
      const res = await api.get(`/house/${user.houseId}/pantry`);
      setItems(res.data);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => { fetchItems(); }, [fetchItems]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      const res = await api.post(`/house/${user.houseId}/pantry`, formData);
      setItems((prev) => [...prev, res.data]);
      setShowForm(false);
      setFormData({ name: '', quantity: 1, expiryDate: '' });
    } catch (err) { console.error(err); }
  };

  const handleUse = async (itemId) => {
    try {
      const res = await api.put(`/house/${user.houseId}/pantry/${itemId}/use`);
      if (res.data.deleted) setItems((prev) => prev.filter((i) => i._id !== itemId));
      else setItems((prev) => prev.map((i) => (i._id === itemId ? res.data : i)));
    } catch (err) { console.error(err); }
  };

  if (loading) {
    return (
      <PageContainer>
        <div className="flex flex-col gap-4">
          <Skeleton className="h-10 w-48" />
          <Skeleton className="h-48 w-full" />
        </div>
      </PageContainer>
    );
  }

  return (
    <PageContainer>
      <div className="flex flex-col gap-8">

        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-semibold text-[var(--text)] font-inter">Pantry</h1>
            <p className="text-xs text-[var(--text-muted)] font-inter mt-0.5">
              Grocery list has moved to <strong>House Hub → Grocery</strong>
            </p>
          </div>
          <Button
            variant={showForm ? 'ghost' : 'primary'}
            size="sm"
            onClick={() => setShowForm((v) => !v)}
          >
            {showForm ? 'Cancel' : <><Plus className="w-4 h-4" /> Add Item</>}
          </Button>
        </div>

        {/* Add item form */}
        {showForm && (
          <Card className="max-w-sm">
            <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
              <Input
                label="Item name"
                type="text"
                placeholder="e.g. Rice"
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                required
              />
              <div className="grid grid-cols-2 gap-4">
                <Input
                  label="Quantity"
                  type="number"
                  min="1"
                  value={formData.quantity}
                  onChange={(e) => setFormData({ ...formData, quantity: e.target.value })}
                  required
                />
                <Input
                  label="Expiry (optional)"
                  type="date"
                  value={formData.expiryDate}
                  onChange={(e) => setFormData({ ...formData, expiryDate: e.target.value })}
                />
              </div>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="ghost" size="sm" onClick={() => setShowForm(false)}>Cancel</Button>
                <Button type="submit" variant="primary" size="sm">Add</Button>
              </div>
            </form>
          </Card>
        )}

        {/* Inventory list */}
        <section aria-labelledby="pantry-heading">
          <SectionLabel id="pantry-heading" className="mb-3">Pantry Inventory</SectionLabel>
          <Card noPadding>
            {items.length === 0 ? (
              <EmptyState
                icon={ShoppingBasket}
                title="Pantry is empty"
                body="Add items directly, or move bought groceries from the House Hub."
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
                        {item.expiryDate && (
                          <p className="text-xs text-[var(--text-muted)] font-space-mono mt-0.5">
                            Exp: {new Date(item.expiryDate).toLocaleDateString()}
                          </p>
                        )}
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
                        onClick={() => handleUse(item._id)}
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
