import React, { useState, useContext } from 'react';
import { useNavigate } from 'react-router-dom';
import { QrCode } from 'lucide-react';
import api from '../api';
import { AuthContext } from '../context/AuthContext';
import { useCurrency } from '../context/CurrencyContext';
import CurrencySelector from '../components/CurrencySelector';
import QrScannerModal from '../components/QrScannerModal';
import { Button, Input, Card, FormMessage } from '../components/ui/index.js';

const Onboarding = () => {
  const { currency } = useCurrency();
  const [tab, setTab]           = useState('setup'); // 'setup' | 'join'
  const [houseName, setHouseName] = useState('');
  const [address, setAddress]   = useState('');
  const [baseCurrency, setBaseCurrency] = useState(currency || 'INR');
  const [houseCode, setHouseCode] = useState('');
  const [error, setError]       = useState('');
  const [msg, setMsg]           = useState('');
  const [loading, setLoading]   = useState(false);
  const [showScanner, setShowScanner] = useState(false);
  const { user, setUser, logout } = useContext(AuthContext);
  const navigate = useNavigate();

  const switchTab = (t) => { setTab(t); setError(''); setMsg(''); };

  const handleSetup = async (e) => {
    e.preventDefault();
    setError(''); setLoading(true);
    try {
      const res = await api.post('/house', { houseName, address, baseCurrency });
      const updatedUser = { ...user, houseId: res.data._id, role: 'Admin' };
      localStorage.setItem('user', JSON.stringify(updatedUser));
      setUser(updatedUser);
      navigate('/');
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to create home.');
    } finally {
      setLoading(false);
    }
  };

  const handleJoin = async (e) => {
    e.preventDefault();
    setError(''); setMsg(''); setLoading(true);
    try {
      await api.post('/house/join-request', { houseName, uniqueCode: houseCode });
      setMsg('Join request sent! Wait for the Home Admin to approve you.');
      setHouseName(''); setHouseCode('');
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to send join request.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-[var(--bg)] px-4 py-12 gap-6">
      {/* Logo */}
      <div className="text-center">
        <span className="font-caveat text-5xl font-bold text-[var(--accent)]">kin</span>
        <p className="text-sm text-[var(--text-muted)] font-inter mt-1">Set up your home to continue</p>
      </div>

      <Card className="w-full max-w-sm">
        {/* Tab switcher */}
        <div className="flex border-b border-[var(--border)] mb-6">
          {['setup', 'join'].map((t) => (
            <button
              key={t}
              onClick={() => switchTab(t)}
              className={[
                'flex-1 pb-2.5 text-sm font-semibold font-inter capitalize transition-base',
                tab === t
                  ? 'text-[var(--accent)] border-b-2 border-[var(--accent)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text)]',
              ].join(' ')}
            >
              {t === 'setup' ? 'Setup Home' : 'Join Home'}
            </button>
          ))}
        </div>

        {error && <FormMessage kind="error" className="mb-4">{error}</FormMessage>}
        {msg   && <FormMessage kind="success" className="mb-4">{msg}</FormMessage>}

        {tab === 'setup' ? (
          <form onSubmit={handleSetup} className="flex flex-col gap-4" noValidate>
            <Input label="Home Name" type="text" placeholder="e.g. The Hive" value={houseName} onChange={(e) => setHouseName(e.target.value)} required />
            <Input label="Address"   type="text" placeholder="123 Main St…"  value={address}   onChange={(e) => setAddress(e.target.value)}   required />
            <CurrencySelector label="Home base currency" value={baseCurrency} onChange={setBaseCurrency} id="onboarding-currency" />
            <Button type="submit" variant="primary" loading={loading} className="w-full mt-2">
              Create Home
            </Button>
          </form>
        ) : (
          <div className="flex flex-col gap-4">
            <form onSubmit={handleJoin} className="flex flex-col gap-4" noValidate>
              <Input label="Home Name"       type="text" placeholder="e.g. The Hive"      value={houseName}  onChange={(e) => setHouseName(e.target.value)}  required />
              <Input label="Unique Join Code" type="text" placeholder="6-digit code"      value={houseCode}  onChange={(e) => setHouseCode(e.target.value)}  required />
              <Button type="submit" variant="secondary" loading={loading} className="w-full mt-2">
                Request to Join
              </Button>
            </form>
            <div className="pt-3 border-t border-[var(--border)]">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setShowScanner(true)}
                className="w-full"
              >
                <QrCode className="w-4 h-4" aria-hidden="true" />
                Scan QR
              </Button>
            </div>
          </div>
        )}
      </Card>
      {showScanner && <QrScannerModal onClose={() => setShowScanner(false)} />}

      <button
        onClick={() => { logout(); navigate('/login'); }}
        className="text-sm text-[var(--text-muted)] hover:text-[var(--text)] font-inter hover:underline transition-base"
      >
        Log out and return to login
      </button>
    </div>
  );
};

export default Onboarding;
