import React, { useState, useEffect, useCallback } from 'react';
import { Package, Plus, Trash2 } from 'lucide-react';
import api from '../../api';
import { useCurrency } from '../../context/CurrencyContext';
import { toMinor } from '../../utils/money';
import {
  Card, Button, Input, Badge, IconButton, EmptyState, useToast,
} from '../ui/index.js';

const AssetsInventorySection = ({ houseId, baseCurrency = 'INR', myRole = 'member' }) => {
  const { formatMinor } = useCurrency();
  const toast = useToast();
  const [assets, setAssets] = useState([]);
  const [roomFilter, setRoomFilter] = useState('');
  const [catFilter, setCatFilter] = useState('');
  const [showAdd, setShowAdd] = useState(false);

  const [name, setName] = useState('');
  const [category, setCategory] = useState('appliance');
  const [room, setRoom] = useState('kitchen');
  const [priceMajor, setPriceMajor] = useState('');
  const [serialNumber, setSerialNumber] = useState('');
  const [warrantyExpiry, setWarrantyExpiry] = useState('');

  const isGuest = myRole === 'guest';

  const load = useCallback(async () => {
    if (!houseId) return;
    try {
      const params = {};
      if (roomFilter) params.room = roomFilter;
      if (catFilter) params.category = catFilter;
      const res = await api.get(`/houses/${houseId}/assets`, { params });
      setAssets(res.data?.assets || []);
    } catch {
      // ignore
    }
  }, [houseId, roomFilter, catFilter]);

  useEffect(() => {
    load();
  }, [load]);

  const handleAdd = async (e) => {
    e.preventDefault();
    if (!name.trim()) return;
    try {
      await api.post(`/houses/${houseId}/assets`, {
        name: name.trim(),
        category: category.trim() || 'appliance',
        room: room.trim() || 'common',
        priceMinor: priceMajor ? toMinor(Number(priceMajor), baseCurrency) : 0,
        serialNumber: serialNumber.trim(),
        warrantyExpiry: warrantyExpiry || null,
      });
      toast.push('Item added to inventory', 'success');
      setShowAdd(false);
      setName('');
      setPriceMajor('');
      setSerialNumber('');
      setWarrantyExpiry('');
      await load();
    } catch (err) {
      toast.push(err.response?.data?.message || 'Could not add item', 'error');
    }
  };

  const handleDelete = async (assetId) => {
    try {
      await api.delete(`/houses/${houseId}/assets/${assetId}`);
      toast.push('Item removed', 'info');
      await load();
    } catch {
      toast.push('Could not remove item', 'error');
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-2">
          <Input placeholder="Filter room..." value={roomFilter} onChange={(e) => setRoomFilter(e.target.value)} />
          <Input placeholder="Filter category..." value={catFilter} onChange={(e) => setCatFilter(e.target.value)} />
        </div>
        {!isGuest && (
          <Button variant={showAdd ? 'ghost' : 'primary'} size="sm" onClick={() => setShowAdd((v) => !v)}>
            {showAdd ? 'Cancel' : <><Plus className="w-4 h-4" aria-hidden="true" /> Add Item</>}
          </Button>
        )}
      </div>

      {showAdd && (
        <Card>
          <form onSubmit={handleAdd} className="flex flex-col gap-3">
            <Input label="Item name" placeholder="e.g. LG Washing Machine" value={name} onChange={(e) => setName(e.target.value)} required />
            <div className="grid sm:grid-cols-2 gap-3">
              <Input label="Room" value={room} onChange={(e) => setRoom(e.target.value)} />
              <Input label="Category" value={category} onChange={(e) => setCategory(e.target.value)} />
            </div>
            <div className="grid sm:grid-cols-3 gap-3">
              <Input label={`Price (${baseCurrency})`} type="number" step="0.01" min="0" value={priceMajor} onChange={(e) => setPriceMajor(e.target.value)} />
              <Input label="Serial number" value={serialNumber} onChange={(e) => setSerialNumber(e.target.value)} />
              <Input label="Warranty expiry" type="date" value={warrantyExpiry} onChange={(e) => setWarrantyExpiry(e.target.value)} />
            </div>
            <Button type="submit" variant="primary" size="sm" className="self-end">Save Item</Button>
          </form>
        </Card>
      )}

      {assets.length === 0 ? (
        <Card>
          <EmptyState icon={<Package className="w-7 h-7" />} title="No household assets tracked" description="Track appliances, furniture, serial numbers, and warranty expirations." />
        </Card>
      ) : (
        <div className="grid sm:grid-cols-2 gap-3">
          {assets.map((a) => {
            const daysLeft = a.warrantyExpiry
              ? Math.ceil((new Date(a.warrantyExpiry).getTime() - Date.now()) / (24 * 60 * 60 * 1000))
              : null;
            return (
              <Card key={a._id}>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-base font-semibold text-[var(--text)] font-inter">{a.name}</h3>
                      <Badge variant="neutral">{a.room}</Badge>
                      <Badge variant="accent">{a.category}</Badge>
                    </div>
                    {a.serialNumber && (
                      <p className="text-xs font-space-mono text-[var(--text-muted)] mt-1">S/N: {a.serialNumber}</p>
                    )}
                    {a.priceMinor > 0 && (
                      <p className="text-xs font-space-mono text-[var(--text)] mt-1">
                        {formatMinor(a.priceMinor, a.currency || baseCurrency)}
                      </p>
                    )}
                    {a.warrantyExpiry && (
                      <div className="mt-2">
                        <Badge variant={daysLeft !== null && daysLeft <= 30 ? 'warning' : 'neutral'}>
                          Warranty: {new Date(a.warrantyExpiry).toLocaleDateString()}
                        </Badge>
                      </div>
                    )}
                  </div>
                  {!isGuest && (
                    <IconButton label={`Remove ${a.name}`} variant="danger" size="sm" onClick={() => handleDelete(a._id)}>
                      <Trash2 className="w-4 h-4" />
                    </IconButton>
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

export default AssetsInventorySection;
