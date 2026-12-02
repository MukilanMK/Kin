/**
 * Supported currencies configuration.
 * Keep as a config array so more currencies can be added easily.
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

export const CURRENCY_CODES = SUPPORTED_CURRENCIES.map((c) => c.code);

export const DEFAULT_CURRENCY = (process.env.DEFAULT_CURRENCY || 'INR').toUpperCase();

/**
 * Static fallback FX rates relative to 1 USD.
 * Used when external FX API is unreachable or disabled.
 */
export const STATIC_FALLBACK_RATES_USD = {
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

export function getCurrencyMeta(code) {
  const normalized = String(code || DEFAULT_CURRENCY).toUpperCase();
  return SUPPORTED_CURRENCIES.find((c) => c.code === normalized)
    || SUPPORTED_CURRENCIES[0];
}

export function isSupportedCurrency(code) {
  return CURRENCY_CODES.includes(String(code || '').toUpperCase());
}
