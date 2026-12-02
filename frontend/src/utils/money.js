/**
 * Frontend currency config and money formatting/conversion utilities.
 * Mirrors backend/config/currencies.js and backend/utils/money.js so
 * minor-unit integer math and formatting match identically.
 */

export const SUPPORTED_CURRENCIES = [
  { code: 'INR', symbol: '₹', name: 'Indian Rupee', decimals: 2 },
  { code: 'USD', symbol: '$', name: 'US Dollar', decimals: 2 },
  { code: 'EUR', symbol: '€', name: 'Euro', decimals: 2 },
  { code: 'GBP', symbol: '£', name: 'British Pound', decimals: 2 },
  { code: 'AED', symbol: 'د.إ', name: 'UAE Dirham', decimals: 2 },
  { code: 'SGD', symbol: 'S$', name: 'Singapore Dollar', decimals: 2 },
  { code: 'AUD', symbol: 'A$', name: 'Australian Dollar', decimals: 2 },
  { code: 'CAD', symbol: 'C$', name: 'Canadian Dollar', decimals: 2 },
  { code: 'JPY', symbol: '¥', name: 'Japanese Yen', decimals: 0 },
  { code: 'SAR', symbol: '﷼', name: 'Saudi Riyal', decimals: 2 },
  { code: 'MYR', symbol: 'RM', name: 'Malaysian Ringgit', decimals: 2 },
  { code: 'LKR', symbol: 'Rs', name: 'Sri Lankan Rupee', decimals: 2 },
];

export const DEFAULT_CURRENCY = 'INR';

export function getCurrencyMeta(code) {
  const normalized = String(code || DEFAULT_CURRENCY).toUpperCase();
  return SUPPORTED_CURRENCIES.find((c) => c.code === normalized)
    || SUPPORTED_CURRENCIES[0];
}

export function toMinor(majorAmount, currency = DEFAULT_CURRENCY) {
  const num = Number(majorAmount);
  if (!Number.isFinite(num)) return 0;
  const { decimals } = getCurrencyMeta(currency);
  return Math.round(num * (10 ** decimals));
}

export function fromMinor(minorAmount, currency = DEFAULT_CURRENCY) {
  const num = Number(minorAmount);
  if (!Number.isFinite(num)) return 0;
  const { decimals } = getCurrencyMeta(currency);
  return num / (10 ** decimals);
}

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

export function convertMinor(minorAmount, fromCurrency, toCurrency, fxRate) {
  const from = String(fromCurrency || DEFAULT_CURRENCY).toUpperCase();
  const to = String(toCurrency || DEFAULT_CURRENCY).toUpperCase();
  const safeMinor = Math.round(Number(minorAmount) || 0);
  if (from === to) return safeMinor;
  const rate = Number(fxRate);
  if (!Number.isFinite(rate) || rate <= 0) return safeMinor;

  const fromDec = getCurrencyMeta(from).decimals;
  const toDec = getCurrencyMeta(to).decimals;
  const majorFrom = safeMinor / (10 ** fromDec);
  return Math.round(majorFrom * rate * (10 ** toDec));
}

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
 * Format a major-unit number (used by legacy Expense docs until Phase 2 minor-unit migration)
 * converted from baseCurrency into displayCurrency using rates map.
 */
export function formatDisplayAmount(majorAmount, baseCurrency, displayCurrency, rates) {
  const base = String(baseCurrency || DEFAULT_CURRENCY).toUpperCase();
  const display = String(displayCurrency || base).toUpperCase();
  const minor = toMinor(majorAmount, base);
  if (base === display) {
    return formatMoney(minor, base);
  }
  const rate = getRateBetween(rates, base, display);
  if (!rate) return formatMoney(minor, base);
  const converted = convertMinor(minor, base, display, rate);
  return formatMoney(converted, display, { approx: true });
}
