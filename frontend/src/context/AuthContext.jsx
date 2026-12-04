import React, { createContext, useState, useEffect } from 'react';
import api from '../api';

export const AuthContext = createContext();

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const storedUser = localStorage.getItem('user');
    const token = localStorage.getItem('token');
    if (storedUser && token) {
      setUser(JSON.parse(storedUser));
    }
    setLoading(false);
  }, []);

  const login = async (email, password) => {
    // Send only email and password — preferredCurrency is never sent at login.
    const response = await api.post('/auth/login', { email, password });
    localStorage.setItem('token', response.data.token);
    localStorage.setItem('user', JSON.stringify(response.data.user));
    // Mirror the server-stored currency to localStorage so CurrencyContext picks it up.
    const serverCurrency = response.data.user?.preferredCurrency || 'INR';
    localStorage.setItem('kin_currency', serverCurrency);
    setUser(response.data.user);
  };

  const register = async (name, username, email, password, dob, age, gender, preferredCurrency) => {
    await api.post('/auth/register', { name, username, email, password, dob, age, gender, preferredCurrency });
    // Auto-login after registration; currency already saved on the user record.
    await login(email, password);
  };

  const logout = () => {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, setUser, login, register, logout, loading }}>
      {!loading && children}
    </AuthContext.Provider>
  );
};
