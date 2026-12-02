import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import api from '../api';
import { AuthContext } from './AuthContext';
import {
  SUPPORTED_CURRENCIES,
  DEFAULT_CURRENCY,
  getCurrencyMeta,
  getRateBetween,
  toMinor,
  convertMinor,
  formatMoney,
} from '../utils/money';

const STATIC_RATES = {
  USD: 1,
  INR: 84.0,
  EUR: 0.92,
  GBP: 0.79,
  AED: 3.6725,
  SGD: 1.34,
  AUD: 1.53,
  CAD: 1.39,
  JPY: 153.0,
  SAR: 3.75,
  MYR: 4.42,
  LKR: 295.0,
};

const STORAGE_KEY = 'kin_currency';

export const CurrencyContext = createContext(null);

export const CurrencyProvider = ({ children }) => {
  const { user, setUser } = useContext(AuthContext);

  const [currency, setCurrency] = useState(() => {
    return user?.preferredCurrency || localStorage.getItem(STORAGE_KEY) || DEFAULT_CURRENCY;
  });
  const [rates, setRates] = useState(STATIC_RATES);
  const [ratesMeta, setRatesMeta] = useState({ source: 'fallback', fetchedAt: null });

  // Sync when user logs in or changes
  useEffect(() => {
    if (user?.preferredCurrency) {
      setCurrency(user.preferredCurrency);
      localStorage.setItem(STORAGE_KEY, user.preferredCurrency);
    }
  }, [user?.preferredCurrency]);

  const fetchRates = useCallback(async () => {
    try {
      const res = await api.get('/currency/rates');
      if (res.data?.rates) {
        setRates(res.data.rates);
        setRatesMeta({ source: res.data.source || 'api', fetchedAt: res.data.fetchedAt || null });
      }
    } catch {
      // Keep static fallback rates if offline or backend unavailable
    }
  }, []);

  useEffect(() => {
    fetchRates();
  }, [fetchRates]);

  const changeCurrency = useCallback(async (nextCode) => {
    const meta = getCurrencyMeta(nextCode);
    setCurrency(meta.code);
    localStorage.setItem(STORAGE_KEY, meta.code);

    if (user) {
      try {
        await api.patch('/currency/preference', { preferredCurrency: meta.code });
        const updatedUser = { ...user, preferredCurrency: meta.code };
        localStorage.setItem('user', JSON.stringify(updatedUser));
        setUser(updatedUser);
      } catch {
        // Local state already updated; caller can handle if desired
      }
    }
  }, [user, setUser]);

  const formatMinor = useCallback((minorAmount, baseCurrency = DEFAULT_CURRENCY) => {
    const base = String(baseCurrency || DEFAULT_CURRENCY).toUpperCase();
    if (base === currency) {
      return formatMoney(minorAmount, base);
    }
    const rate = getRateBetween(rates, base, currency);
    if (!rate) return formatMoney(minorAmount, base);
    const converted = convertMinor(minorAmount, base, currency, rate);
    return formatMoney(converted, currency, { approx: true });
  }, [currency, rates]);

  const formatMajor = useCallback((majorAmount, baseCurrency = DEFAULT_CURRENCY) => {
    const base = String(baseCurrency || DEFAULT_CURRENCY).toUpperCase();
    const minor = toMinor(majorAmount, base);
    return formatMinor(minor, base);
  }, [formatMinor]);

  const value = {
    currency,
    currencyMeta: getCurrencyMeta(currency),
    currencies: SUPPORTED_CURRENCIES,
    rates,
    ratesMeta,
    changeCurrency,
    formatMinor,
    formatMajor,
    refreshRates: fetchRates,
  };

  return (
    <CurrencyContext.Provider value={value}>
      {children}
    </CurrencyContext.Provider>
  );
};

export const useCurrency = () => {
  const ctx = useContext(CurrencyContext);
  if (!ctx) {
    throw new Error('useCurrency must be used within CurrencyProvider');
  }
  return ctx;
};
