import React, { useState, useEffect, useCallback } from 'react';
import { ShoppingBag, Plus } from 'lucide-react';
import api from '../../api';
import { useCurrency } from '../../context/CurrencyContext';
import { toMinor } from '../../utils/money';
import {
  Card, Button, Input, Badge, EmptyState, useToast,
} from '../ui/index.js';

const ColonyMarketplaceSection = ({ communityId, baseCurrency = 'INR', currentUserId, myRole }) => {
  const { formatMinor } = useCurrency();
  const toast = useToast();
  const [posts, setPosts] = useState([]);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [showAdd, setShowAdd] = useState(false);

  const [type, setType] = useState('lend');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priceMajor, setPriceMajor] = useState('');

  const load = useCallback(async () => {
    if (!communityId) return;
    try {
      const params = {};
      if (typeFilter) params.type = typeFilter;
      if (search.trim()) params.q = search.trim();
      const res = await api.get(`/community/${communityId}/marketplace`, { params });
      setPosts(res.data?.posts || []);
    } catch {
      // ignore
    }
  }, [communityId, typeFilter, search]);

  useEffect(() => {
    load();
  }, [load]);

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!title.trim()) return;
    try {
      await api.post(`/community/${communityId}/marketplace`, {
        type,
        title: title.trim(),
        description: description.trim(),
        priceMinor: type === 'sell' && priceMajor ? toMinor(Number(priceMajor), baseCurrency) : 0,
      });
      toast.push('Listing posted', 'success');
      setShowAdd(false);
      setTitle('');
      setDescription('');
      setPriceMajor('');
      await load();
    } catch (err) {
      toast.push(err.response?.data?.message || 'Could not create listing', 'error');
    }
  };

  const handleRequest = async (postId) => {
    try {
      await api.post(`/community/${communityId}/marketplace/${postId}/request`, {
        message: 'I would like to borrow/claim this!',
      });
      toast.push('Request sent to neighbor', 'success');
      await load();
    } catch (err) {
      toast.push(err.response?.data?.message || 'Request failed', 'error');
    }
  };

  const handleClose = async (postId) => {
    try {
      await api.patch(`/community/${communityId}/marketplace/${postId}/status`, { status: 'closed' });
      toast.push('Listing closed', 'info');
      await load();
    } catch {
      toast.push('Could not update listing', 'error');
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-2">
          <Input placeholder="Search listings..." value={search} onChange={(e) => setSearch(e.target.value)} />
          <select
            aria-label="Filter by type"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="min-h-[44px] rounded-[8px] border border-[var(--border)] px-3 py-2 text-sm font-inter bg-[var(--surface)] text-[var(--text)]"
          >
            <option value="">All types</option>
            <option value="lend">Lend</option>
            <option value="borrow">Borrow</option>
            <option value="sell">Sell</option>
            <option value="free">Free</option>
          </select>
        </div>

        <Button variant={showAdd ? 'ghost' : 'primary'} size="sm" onClick={() => setShowAdd((v) => !v)}>
          {showAdd ? 'Cancel' : <><Plus className="w-4 h-4" aria-hidden="true" /> New Listing</>}
        </Button>
      </div>

      {showAdd && (
        <Card>
          <form onSubmit={handleCreate} className="flex flex-col gap-3">
            <div className="grid sm:grid-cols-2 gap-3">
              <div className="flex flex-col gap-1">
                <label htmlFor="mkt-type" className="text-xs font-semibold text-[var(--text-muted)] font-inter">Type</label>
                <select
                  id="mkt-type"
                  value={type}
                  onChange={(e) => setType(e.target.value)}
                  className="min-h-[44px] rounded-[8px] border border-[var(--border)] px-3 py-2 text-sm font-inter bg-[var(--surface)] text-[var(--text)]"
                >
                  <option value="lend">Lend</option>
                  <option value="borrow">Borrow</option>
                  <option value="sell">Sell</option>
                  <option value="free">Free</option>
                </select>
              </div>
              <Input label="Title" placeholder="e.g. Extension ladder" value={title} onChange={(e) => setTitle(e.target.value)} required />
            </div>
            {type === 'sell' && (
              <Input label={`Price (${baseCurrency})`} type="number" step="0.01" min="0" value={priceMajor} onChange={(e) => setPriceMajor(e.target.value)} />
            )}
            <Input label="Description" value={description} onChange={(e) => setDescription(e.target.value)} />
            <Button type="submit" variant="primary" size="sm" className="self-end">Post Listing</Button>
          </form>
        </Card>
      )}

      {posts.length === 0 ? (
        <Card><EmptyState icon={<ShoppingBag className="w-7 h-7" />} title="Marketplace is empty" description="Lend tools, borrow items, or give away extras within the colony." /></Card>
      ) : (
        <div className="grid sm:grid-cols-2 gap-3">
          {posts.map((p) => {
            const isMine = String(p.authorId?._id || p.authorId) === String(currentUserId);
            return (
              <Card key={p._id}>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <Badge variant="accent">{p.type}</Badge>
                      <Badge variant={p.status === 'closed' ? 'neutral' : p.status === 'requested' ? 'warning' : 'success'}>
                        {p.status}
                      </Badge>
                    </div>
                    <h3 className="text-base font-semibold text-[var(--text)] font-inter mt-1.5">{p.title}</h3>
                    {p.description && <p className="text-xs text-[var(--text-muted)] font-inter mt-1">{p.description}</p>}
                    <p className="text-xs text-[var(--text-muted)] font-inter mt-2">
                      {p.houseId?.houseName || 'House'} · {p.authorId?.name || 'Member'}
                      {p.priceMinor > 0 && (
                        <span className="font-space-mono font-bold text-[var(--text)] ml-2">
                          {formatMinor(p.priceMinor, p.currency || baseCurrency)}
                        </span>
                      )}
                    </p>
                  </div>
                </div>

                <div className="flex gap-2 mt-3 pt-2 border-t border-[var(--border)]">
                  {!isMine && p.status !== 'closed' && (
                    <Button size="sm" variant="primary" onClick={() => handleRequest(p._id)}>
                      Request
                    </Button>
                  )}
                  {(isMine || myRole === 'colony_admin') && p.status !== 'closed' && (
                    <Button size="sm" variant="secondary" onClick={() => handleClose(p._id)}>
                      Close
                    </Button>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default ColonyMarketplaceSection;
