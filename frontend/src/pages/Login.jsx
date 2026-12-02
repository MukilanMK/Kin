import React, { useState, useContext } from 'react';
import { useNavigate, Link, useSearchParams } from 'react-router-dom';
import { AuthContext } from '../context/AuthContext';
import { useCurrency } from '../context/CurrencyContext';
import { Button, Input, Card, FormMessage } from '../components/ui/index.js';
import CurrencySelector from '../components/CurrencySelector';

const Login = () => {
  const [email, setEmail]       = useState('');
  const [password, setPassword] = useState('');
  const { currency, changeCurrency } = useCurrency();
  const [selectedCurrency, setSelectedCurrency] = useState(
    () => localStorage.getItem('kin_currency') || currency || 'INR'
  );
  const [error, setError]       = useState('');
  const [loading, setLoading]   = useState(false);
  const { login } = useContext(AuthContext);
  const navigate  = useNavigate();
  const [searchParams] = useSearchParams();
  const rawRedirect = searchParams.get('redirect') || '';
  const safeRedirect = rawRedirect.startsWith('/join/') ? rawRedirect : '/';

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await changeCurrency(selectedCurrency);
      await login(email, password, selectedCurrency);
      navigate(safeRedirect);
    } catch (err) {
      setError(err.response?.data?.message || 'Login failed. Check your credentials.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-[var(--bg)] px-4 py-12">
      <div className="w-full max-w-sm">
        {/* Logo */}
        <div className="text-center mb-8">
          <span className="font-caveat text-5xl font-bold text-[var(--accent)]">kin</span>
          <p className="text-sm text-[var(--text-muted)] font-inter mt-1">Your home, together.</p>
        </div>

        <Card>
          <h1 className="text-xl font-semibold text-[var(--text)] font-inter mb-6">
            Welcome back
          </h1>

          {error && <FormMessage kind="error" className="mb-4">{error}</FormMessage>}

          <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
            <Input
              label="Email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
            <Input
              label="Password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
            <CurrencySelector
              label="Display currency"
              value={selectedCurrency}
              onChange={setSelectedCurrency}
            />
            <Button type="submit" variant="primary" size="md" loading={loading} className="mt-2 w-full">
              Log in
            </Button>
          </form>

          <p className="text-center mt-5 text-sm text-[var(--text-muted)] font-inter">
            No account?{' '}
            <Link
              to={safeRedirect !== '/' ? `/register?redirect=${encodeURIComponent(safeRedirect)}` : '/register'}
              className="text-[var(--accent)] font-semibold hover:text-[var(--accent-hover)]"
            >
              Register
            </Link>
          </p>
        </Card>
      </div>
    </div>
  );
};

export default Login;
