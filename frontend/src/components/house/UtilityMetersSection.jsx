import React, { useState, useEffect, useCallback } from 'react';
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid,
} from 'recharts';
import { Gauge, Plus, Receipt } from 'lucide-react';
import api from '../../api';
import { useCurrency } from '../../context/CurrencyContext';
import { toMinor } from '../../utils/money';
import {
  Card, Button, Input, Badge, EmptyState, useToast,
} from '../ui/index.js';

const UtilityMetersSection = ({ houseId, baseCurrency = 'INR', myRole = 'member' }) => {
  const { formatMinor } = useCurrency();
  const toast = useToast();
  const [meters, setMeters] = useState([]);
  const [showAddMeter, setShowAddMeter] = useState(false);
  const [mName, setMName] = useState('');
  const [mType, setMType] = useState('electricity');
  const [mUnit, setMUnit] = useState('kWh');
  const [mRateMajor, setMRateMajor] = useState('');

  const [readingVals, setReadingVals] = useState({});
  const isGuest = myRole === 'guest';

  const load = useCallback(async () => {
    if (!houseId) return;
    try {
      const res = await api.get(`/houses/${houseId}/meters`);
      setMeters(res.data?.meters || []);
    } catch {
      // ignore
    }
  }, [houseId]);

  useEffect(() => {
    load();
  }, [load]);

  const handleAddMeter = async (e) => {
    e.preventDefault();
    if (!mName.trim()) return;
    try {
      await api.post(`/houses/${houseId}/meters`, {
        name: mName.trim(),
        type: mType,
        unit: mUnit.trim() || 'units',
        rateMinorPerUnit: mRateMajor ? toMinor(Number(mRateMajor), baseCurrency) : 0,
      });
      toast.push('Utility meter added', 'success');
      setShowAddMeter(false);
      setMName('');
      setMRateMajor('');
      await load();
    } catch {
      toast.push('Could not add meter', 'error');
    }
  };

  const handleAddReading = async (meterId) => {
    const val = Number(readingVals[meterId]);
    if (!Number.isFinite(val) || val < 0) return;
    try {
      await api.post(`/houses/${houseId}/meters/${meterId}/readings`, { value: val });
      setReadingVals((p) => ({ ...p, [meterId]: '' }));
      toast.push('Reading logged', 'success');
      await load();
    } catch {
      toast.push('Could not log reading', 'error');
    }
  };

  const handleCreateExpenseFromReading = async (meter) => {
    const latest = meter.latestReading;
    if (!latest || latest.estimatedCostMinor <= 0) {
      toast.push('Need a positive estimated cost from two readings first', 'info');
      return;
    }
    try {
      await api.post(`/houses/${houseId}/expenses`, {
        title: `${meter.name} (${latest.consumption} ${meter.unit})`,
        amountMinor: latest.estimatedCostMinor,
        currency: meter.currency || baseCurrency,
        category: 'utilities',
      });
      toast.push('Added utility bill to Ledger expenses!', 'success');
    } catch (err) {
      toast.push(err.response?.data?.message || 'Could not add expense', 'error');
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center justify-between">
        <p className="text-sm text-[var(--text-muted)] font-inter">
          Log meter readings to track consumption and create utility expenses.
        </p>
        {!isGuest && (
          <Button variant={showAddMeter ? 'ghost' : 'primary'} size="sm" onClick={() => setShowAddMeter((v) => !v)}>
            {showAddMeter ? 'Cancel' : <><Plus className="w-4 h-4" aria-hidden="true" /> Add Meter</>}
          </Button>
        )}
      </div>

      {showAddMeter && (
        <Card>
          <form onSubmit={handleAddMeter} className="flex flex-col gap-3">
            <Input label="Meter name" placeholder="e.g. Main EB Meter" value={mName} onChange={(e) => setMName(e.target.value)} required />
            <div className="grid sm:grid-cols-3 gap-3">
              <div className="flex flex-col gap-1">
                <label htmlFor="meter-type" className="text-xs font-semibold text-[var(--text-muted)] font-inter">Type</label>
                <select
                  id="meter-type"
                  value={mType}
                  onChange={(e) => setMType(e.target.value)}
                  className="min-h-[44px] rounded-[8px] border border-[var(--border)] px-3 py-2 text-sm font-inter bg-[var(--surface)] text-[var(--text)]"
                >
                  <option value="electricity">Electricity</option>
                  <option value="water">Water</option>
                  <option value="gas">Gas</option>
                  <option value="other">Other</option>
                </select>
              </div>
              <Input label="Unit" placeholder="kWh" value={mUnit} onChange={(e) => setMUnit(e.target.value)} />
              <Input label={`Rate per unit (${baseCurrency})`} type="number" step="0.01" min="0" value={mRateMajor} onChange={(e) => setMRateMajor(e.target.value)} />
            </div>
            <Button type="submit" variant="primary" size="sm" className="self-end">Save Meter</Button>
          </form>
        </Card>
      )}

      {meters.length === 0 ? (
        <Card>
          <EmptyState icon={<Gauge className="w-7 h-7" />} title="No utility meters yet" description="Add electricity, water, or gas meters to track readings." />
        </Card>
      ) : (
        <div className="flex flex-col gap-4">
          {meters.map((m) => {
            const chartData = (m.history || []).slice(1).map((h) => ({
              date: new Date(h.date).toLocaleDateString(),
              consumption: h.consumption,
            }));
            return (
              <Card key={m._id}>
                <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-base font-semibold text-[var(--text)] font-inter">{m.name}</h3>
                      <Badge variant="neutral">{m.type}</Badge>
                      {m.momChangePct !== null && (
                        <Badge variant={m.momChangePct > 0 ? 'warning' : 'success'}>
                          {m.momChangePct > 0 ? `+${m.momChangePct}%` : `${m.momChangePct}%`} vs prev
                        </Badge>
                      )}
                    </div>
                    {m.latestReading && (
                      <p className="text-xs font-space-mono text-[var(--text-muted)] mt-1">
                        Latest: {m.latestReading.value} {m.unit} · Delta: {m.latestReading.consumption} {m.unit}
                        {m.latestReading.estimatedCostMinor > 0 && ` (${formatMinor(m.latestReading.estimatedCostMinor, m.currency || baseCurrency)})`}
                      </p>
                    )}
                  </div>

                  {!isGuest && m.latestReading?.estimatedCostMinor > 0 && (
                    <Button size="sm" variant="secondary" onClick={() => handleCreateExpenseFromReading(m)}>
                      <Receipt className="w-3.5 h-3.5" aria-hidden="true" /> Add as Expense
                    </Button>
                  )}
                </div>

                {chartData.length > 0 && (
                  <div className="h-44 w-full mb-4">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={chartData}>
                        <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                        <XAxis dataKey="date" tick={{ fontSize: 11, fill: 'var(--text-muted)' }} />
                        <YAxis tick={{ fontSize: 11, fill: 'var(--text-muted)' }} />
                        <Tooltip />
                        <Bar dataKey="consumption" fill="var(--accent)" radius={[6, 6, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}

                {!isGuest && (
                  <div className="flex items-end gap-2">
                    <Input
                      label={`New reading (${m.unit})`}
                      type="number"
                      step="0.01"
                      min="0"
                      value={readingVals[m._id] ?? ''}
                      onChange={(e) => setReadingVals((p) => ({ ...p, [m._id]: e.target.value }))}
                    />
                    <Button variant="primary" size="md" onClick={() => handleAddReading(m._id)}>
                      Log
                    </Button>
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default UtilityMetersSection;
