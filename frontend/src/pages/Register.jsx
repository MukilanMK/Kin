import React, { useState, useContext, useEffect } from 'react';
import { useNavigate, Link, useSearchParams } from 'react-router-dom';
import { AuthContext } from '../context/AuthContext';
import { clearSessionStorage } from '../api';
import { Button, Input, Card, FormMessage } from '../components/ui/index.js';
import CurrencySelector from '../components/CurrencySelector';

const Register = () => {
  const [formData, setFormData] = useState({
    name: '', username: '', email: '', password: '', confirmPassword: '',
    dob: '', age: '', gender: 'Male',
  });
  // Default to any previously chosen currency stored in localStorage, else INR
  const [preferredCurrency, setPreferredCurrency] = useState(
    () => localStorage.getItem('kin_currency') || 'INR'
  );
  const [error, setError]     = useState('');
  const [loading, setLoading] = useState(false);
  const { register, setUser } = useContext(AuthContext);
  const navigate     = useNavigate();
  const [searchParams] = useSearchParams();
  const rawRedirect = searchParams.get('redirect') || '';
  const safeRedirect = rawRedirect.startsWith('/join/') ? rawRedirect : '/onboarding';
  const expired = searchParams.get('expired') === '1';

  useEffect(() => {
    clearSessionStorage();
    setUser(null);
  }, [setUser]);

  const set = (key) => (e) => setFormData((f) => ({ ...f, [key]: e.target.value }));

  const handleDobChange = (e) => {
    const dob = e.target.value;
    const diff = Date.now() - new Date(dob).getTime();
    const age  = Math.abs(new Date(diff).getUTCFullYear() - 1970);
    setFormData((f) => ({ ...f, dob, age }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (formData.password !== formData.confirmPassword) {
      return setError('Passwords do not match.');
    }
    setLoading(true);
    try {
      await register(
        formData.name, formData.username, formData.email,
        formData.password, formData.dob, formData.age, formData.gender,
        preferredCurrency,
      );
      navigate(safeRedirect);
    } catch (err) {
      setError(err.response?.data?.message || 'Registration failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-[var(--bg)] px-4 py-12">
      <div className="w-full max-w-md">
        {/* Logo */}
        <div className="text-center mb-8">
          <span className="font-caveat text-5xl font-bold text-[var(--accent)]">kin</span>
          <p className="text-sm text-[var(--text-muted)] font-inter mt-1">Create your account</p>
        </div>

        <Card>
          <h1 className="text-xl font-semibold text-[var(--text)] font-inter mb-6">
            Join Kin
          </h1>

          {expired && !error && (
            <FormMessage kind="warning" className="mb-4">
              Your session expired. Please log in or create an account.
            </FormMessage>
          )}
          {error && <FormMessage kind="error" className="mb-4">{error}</FormMessage>}

          <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
            <Input label="Full Name"  type="text"  autoComplete="name"     value={formData.name}     onChange={set('name')}     required />
            <Input label="Username"   type="text"  autoComplete="username" value={formData.username} onChange={set('username')} required />
            <Input label="Email"      type="email" autoComplete="email"    value={formData.email}    onChange={set('email')}    required />

            <div className="grid grid-cols-2 gap-4">
              <Input label="Date of Birth" type="date" value={formData.dob} onChange={handleDobChange} required />
              <Input label="Age" type="number" value={formData.age} readOnly helper="Auto-calculated" />
            </div>

            {/* Gender */}
            <div className="flex flex-col gap-1">
              <label htmlFor="gender" className="text-sm font-semibold text-[var(--text)] font-inter">
                Gender
              </label>
              <select
                id="gender"
                value={formData.gender}
                onChange={set('gender')}
                className="rounded-[8px] border border-[var(--border)] px-3 py-2 text-sm font-inter bg-[var(--surface)] text-[var(--text)] focus-visible:outline-2 focus-visible:outline-[var(--accent)] transition-base hover:border-[var(--text-muted)]"
              >
                <option value="Male">Male</option>
                <option value="Female">Female</option>
                <option value="Other">Other</option>
              </select>
            </div>

            {/* Display currency — chosen once at sign-up; changeable later in Profile */}
            <CurrencySelector
              label="Display currency"
              value={preferredCurrency}
              onChange={setPreferredCurrency}
              id="register-currency"
              helper="You can change this any time in your profile settings."
            />

            <Input label="Password"         type="password" autoComplete="new-password" value={formData.password}        onChange={set('password')}        required />
            <Input label="Confirm Password" type="password" autoComplete="new-password" value={formData.confirmPassword} onChange={set('confirmPassword')} required />

            <Button type="submit" variant="primary" size="md" loading={loading} className="mt-2 w-full">
              Create account
            </Button>
          </form>

          <p className="text-center mt-5 text-sm text-[var(--text-muted)] font-inter">
            Already have an account?{' '}
            <Link
              to={rawRedirect.startsWith('/join/') ? `/login?redirect=${encodeURIComponent(rawRedirect)}` : '/login'}
              className="text-[var(--accent)] font-semibold hover:text-[var(--accent-hover)]"
            >
              Log in
            </Link>
          </p>
        </Card>
      </div>
    </div>
  );
};

export default Register;
