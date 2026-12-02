import { getCurrencyMeta, DEFAULT_CURRENCY } from '../config/currencies.js';

/**
 * Convert a major unit value (e.g. 125.50 INR) to integer minor units (12550 paise).
 */
export function toMinor(majorAmount, currency = DEFAULT_CURRENCY) {
  const num = Number(majorAmount);
  if (!Number.isFinite(num)) {
    throw new Error(`Invalid monetary amount: ${majorAmount}`);
  }
  const { decimals } = getCurrencyMeta(currency);
  const factor = 10 ** decimals;
  return Math.round(num * factor);
}

/**
 * Convert integer minor units to major unit number.
 */
export function fromMinor(minorAmount, currency = DEFAULT_CURRENCY) {
  const num = Number(minorAmount);
  if (!Number.isFinite(num)) return 0;
  const { decimals } = getCurrencyMeta(currency);
  return num / (10 ** decimals);
}

/**
 * Compute major-to-major FX rate (1 unit of `from` = X units of `to`)
 * from a rates dictionary keyed by currency code sharing a common base.
 */
export function getRateBetween(rates, fromCurrency, toCurrency) {
  const from = String(fromCurrency || DEFAULT_CURRENCY).toUpperCase();
  const to = String(toCurrency || DEFAULT_CURRENCY).toUpperCase();
  if (from === to) return 1;
  const fromRate = Number(rates?.[from]);
  const toRate = Number(rates?.[to]);
  if (!Number.isFinite(fromRate) || fromRate <= 0 || !Number.isFinite(toRate) || toRate <= 0) {
    return null;
  }
  return toRate / fromRate;
}

/**
 * Convert integer minor units from one currency to integer minor units of another.
 */
export function convertMinor(minorAmount, fromCurrency, toCurrency, fxRate) {
  const from = String(fromCurrency || DEFAULT_CURRENCY).toUpperCase();
  const to = String(toCurrency || DEFAULT_CURRENCY).toUpperCase();
  const safeMinor = Math.round(Number(minorAmount) || 0);
  if (from === to) return safeMinor;

  const rate = Number(fxRate);
  if (!Number.isFinite(rate) || rate <= 0) {
    throw new Error(`Invalid FX rate: ${fxRate}`);
  }

  const fromDec = getCurrencyMeta(from).decimals;
  const toDec = getCurrencyMeta(to).decimals;
  const majorFrom = safeMinor / (10 ** fromDec);
  const majorTo = majorFrom * rate;
  return Math.round(majorTo * (10 ** toDec));
}

/**
 * Format integer minor units using Intl.NumberFormat.
 */
export function formatMoney(minorAmount, currency = DEFAULT_CURRENCY, { approx = false, locale } = {}) {
  const meta = getCurrencyMeta(currency);
  const major = fromMinor(minorAmount, meta.code);
  const formatted = new Intl.NumberFormat(locale || (meta.code === 'INR' ? 'en-IN' : 'en-US'), {
    style: 'currency',
    currency: meta.code,
    minimumFractionDigits: meta.decimals,
    maximumFractionDigits: meta.decimals,
  }).format(major);

  return approx ? `approx. ${formatted}` : formatted;
}

/**
 * Deterministically distribute an integer minor total across N equal parts
 * or proportional weights so parts sum strictly to totalMinor.
 */
export function distributeMinor(totalMinor, countOrWeights) {
  const total = Math.round(Number(totalMinor) || 0);
  const weights = Array.isArray(countOrWeights)
    ? countOrWeights.map((w) => Math.max(0, Number(w) || 0))
    : Array.from({ length: Math.max(0, Number(countOrWeights) || 0) }, () => 1);

  if (weights.length === 0) return [];
  const weightSum = weights.reduce((acc, w) => acc + w, 0);
  if (weightSum <= 0) return weights.map(() => 0);

  const exact = weights.map((w) => (total * w) / weightSum);
  const floors = exact.map((val) => Math.trunc(val));
  let remainder = total - floors.reduce((acc, v) => acc + v, 0);

  const step = remainder >= 0 ? 1 : -1;
  const order = exact
    .map((val, idx) => ({ idx, frac: Math.abs(val - floors[idx]) }))
    .sort((a, b) => b.frac - a.frac || a.idx - b.idx);

  let i = 0;
  while (remainder !== 0) {
    floors[order[i % order.length].idx] += step;
    remainder -= step;
    i += 1;
  }

  return floors;
}
