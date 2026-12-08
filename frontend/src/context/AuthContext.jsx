import React, { createContext, useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { WifiOff, RefreshCw, LogOut } from 'lucide-react';
import api, { clearSessionStorage } from '../api';
import { Button } from '../components/ui/index.js';

export const AuthContext = createContext();

function readStoredUser() {
  try {
    const raw = localStorage.getItem('user');
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export const AuthProvider = ({ children }) => {
  const navigate = useNavigate();
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [serverUnreachable, setServerUnreachable] = useState(false);

  const logout = useCallback(() => {
    clearSessionStorage();
    setUser(null);
    setServerUnreachable(false);
    navigate('/login', { replace: true });
  }, [navigate]);

  const validateSession = useCallback(async () => {
    const token = localStorage.getItem('token');
    if (!token) {
      setUser(null);
      setServerUnreachable(false);
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      const res = await api.get('/auth/profile');
      const profile = res.data;
      const normalizedUser = {
        ...profile,
        houseId: profile.houseId?._id || profile.houseId || null,
      };
      localStorage.setItem('user', JSON.stringify(normalizedUser));
      if (normalizedUser.preferredCurrency) {
        localStorage.setItem('kin_currency', normalizedUser.preferredCurrency);
      }
      setUser(normalizedUser);
      setServerUnreachable(false);
    } catch (err) {
      const status = err.response?.status;
      if (status === 401 || (status === 404 && /user not found/i.test(err.response?.data?.message || ''))) {
        clearSessionStorage();
        setUser(null);
        setServerUnreachable(false);
      } else {
        // Server unreachable or transient network failure — keep local session
        const cached = readStoredUser();
        if (cached) {
          setUser(cached);
        }
        setServerUnreachable(true);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    validateSession();
  }, [validateSession]);

  const login = async (email, password) => {
    // Send only email and password — preferredCurrency is never sent at login.
    const response = await api.post('/auth/login', { email, password });
    localStorage.setItem('token', response.data.token);
    localStorage.setItem('user', JSON.stringify(response.data.user));
    // Mirror the server-stored currency to localStorage so CurrencyContext picks it up.
    const serverCurrency = response.data.user?.preferredCurrency || 'INR';
    localStorage.setItem('kin_currency', serverCurrency);
    setUser(response.data.user);
    setServerUnreachable(false);
  };

  const register = async (name, username, email, password, dob, age, gender, preferredCurrency) => {
    await api.post('/auth/register', { name, username, email, password, dob, age, gender, preferredCurrency });
    // Auto-login after registration; currency already saved on the user record.
    await login(email, password);
  };

  return (
    <AuthContext.Provider value={{ user, setUser, login, register, logout, loading }}>
      {serverUnreachable && (
        <div
          role="alert"
          className="sticky top-0 z-50 flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 bg-[color-mix(in_srgb,var(--warning)_14%,var(--surface))] border-b border-[var(--warning)] text-sm font-inter text-[var(--text)]"
        >
          <div className="flex items-center gap-2">
            <WifiOff className="w-4 h-4 text-[var(--warning)] shrink-0" aria-hidden="true" />
            <span>Cannot reach the server. Showing cached session.</span>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="secondary" size="sm" onClick={validateSession}>
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              Retry
            </Button>
            <Button variant="ghost" size="sm" onClick={logout}>
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              Log out
            </Button>
          </div>
        </div>
      )}
      {!loading && children}
    </AuthContext.Provider>
  );
};
