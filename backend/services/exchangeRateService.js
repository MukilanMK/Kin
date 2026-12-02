import ExchangeRate from '../models/ExchangeRate.js';
import { CURRENCY_CODES, STATIC_FALLBACK_RATES_USD } from '../config/currencies.js';

const DEFAULT_FX_API_URL = 'https://open.er-api.com/v6/latest/USD';

function extractSupportedRates(rawRates = {}) {
  const picked = {};
  for (const code of CURRENCY_CODES) {
    const val = Number(rawRates[code]);
    if (Number.isFinite(val) && val > 0) {
      picked[code] = val;
    } else if (STATIC_FALLBACK_RATES_USD[code]) {
      picked[code] = STATIC_FALLBACK_RATES_USD[code];
    }
  }
  picked.USD = picked.USD || 1;
  return picked;
}

/**
 * Refresh rates from FX_API_URL using native fetch, falling back to static table.
 * Never throws so cron or startup stays resilient.
 */
export async function refreshRates() {
  const apiUrl = process.env.FX_API_URL || DEFAULT_FX_API_URL;
  const fallbackEnabled = process.env.FX_FALLBACK_ENABLED !== 'false';

  try {
    const res = await fetch(apiUrl, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) {
      throw new Error(`FX API HTTP ${res.status}`);
    }
    const data = await res.json();
    const rawRates = data?.rates || data?.conversion_rates;
    if (!rawRates || typeof rawRates !== 'object') {
      throw new Error('FX API response missing rates object');
    }

    const rates = extractSupportedRates(rawRates);
    const doc = await ExchangeRate.findOneAndUpdate(
      { base: 'USD' },
      { base: 'USD', rates, fetchedAt: new Date(), source: 'api' },
      { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }
    );
    return doc;
  } catch (err) {
    if (!fallbackEnabled) {
      console.error('FX rate refresh failed:', err.message);
      return null;
    }

    const existing = await ExchangeRate.findOne({ base: 'USD' });
    if (existing) {
      return existing;
    }

    const doc = await ExchangeRate.findOneAndUpdate(
      { base: 'USD' },
      { base: 'USD', rates: STATIC_FALLBACK_RATES_USD, fetchedAt: new Date(), source: 'fallback' },
      { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }
    );
    return doc;
  }
}

/**
 * Return cached DB rates immediately without blocking on external network calls.
 * Seeds static fallback if the collection is empty.
 */
export async function getRates() {
  let doc = await ExchangeRate.findOne({ base: 'USD' }).lean();
  if (!doc) {
    doc = await ExchangeRate.findOneAndUpdate(
      { base: 'USD' },
      { base: 'USD', rates: STATIC_FALLBACK_RATES_USD, fetchedAt: new Date(), source: 'fallback' },
      { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }
    ).lean();
  }

  const ratesObj = doc.rates instanceof Map
    ? Object.fromEntries(doc.rates.entries())
    : { ...STATIC_FALLBACK_RATES_USD, ...(doc.rates || {}) };

  return {
    base: doc.base || 'USD',
    rates: ratesObj,
    fetchedAt: doc.fetchedAt || new Date(),
    source: doc.source || 'fallback',
  };
}
