// Money and date formatting. Pure functions, no DOM.

export const CURRENCIES = [
  ['AED', 'UAE dirham'],
  ['USD', 'US dollar'],
  ['EUR', 'Euro'],
  ['GBP', 'British pound'],
  ['INR', 'Indian rupee'],
  ['SAR', 'Saudi riyal'],
  ['JPY', 'Japanese yen'],
  ['CNY', 'Chinese yuan'],
  ['CAD', 'Canadian dollar'],
  ['AUD', 'Australian dollar'],
];

const formatters = new Map();
function formatter(currency, digits) {
  const key = currency + digits;
  if (!formatters.has(key)) {
    formatters.set(key, new Intl.NumberFormat(currency === 'INR' ? 'en-IN' : 'en-US', {
      style: 'currency',
      currency,
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    }));
  }
  return formatters.get(key);
}

export const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

// "AED 1,500", "AED 12.50", "−AED 3,000". Whole numbers except amounts under 100 with cents.
export function money(n, currency) {
  if (n == null || !Number.isFinite(n)) return '—';
  const abs = r2(Math.abs(n));
  const hasCents = Math.abs(abs - Math.round(abs)) > 0.004;
  const digits = currency !== 'JPY' && abs < 100 && hasCents ? 2 : 0;
  const text = formatter(currency, digits).format(abs);
  const shown = digits === 0 ? Math.round(abs) : abs;
  return (n < 0 && shown !== 0 ? '−' : '') + text;
}

export function pct(n) {
  if (n == null || !Number.isFinite(n)) return '—';
  return `${Math.round(n)}%`;
}

// Percent that keeps one decimal when needed (for budget percentages like 12.5%).
export function pctExact(n) {
  if (!Number.isFinite(n)) return '—';
  return `${Math.round(n * 10) / 10}%`;
}

export const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
