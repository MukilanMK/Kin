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

  const login = async (email, password, preferredCurrency) => {
    const payload = { email, password };
    if (preferredCurrency) payload.preferredCurrency = preferredCurrency;
    const response = await api.post('/auth/login', payload);
    localStorage.setItem('token', response.data.token);
    localStorage.setItem('user', JSON.stringify(response.data.user));
    if (response.data.user?.preferredCurrency) {
      localStorage.setItem('kin_currency', response.data.user.preferredCurrency);
    }
    setUser(response.data.user);
  };

  const register = async (name, username, email, password, dob, age, gender) => {
    await api.post('/auth/register', { name, username, email, password, dob, age, gender });
    // After register, auto login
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
