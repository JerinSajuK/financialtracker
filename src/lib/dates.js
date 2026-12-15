// Date helpers. ISO dates are "YYYY-MM-DD", months are "YYYY-MM". All local time.

const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const MONTHS_SHORT = MONTHS_LONG.map((m) => m.slice(0, 3));

const pad = (n) => String(n).padStart(2, '0');

export function isoFromParts(y, m, d) {
  return `${y}-${pad(m)}-${pad(d)}`;
}

export function todayISO(now = new Date()) {
  return isoFromParts(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

export const monthOf = (iso) => iso.slice(0, 7);

export function daysInMonth(ym) {
  const [y, m] = ym.split('-').map(Number);
  return new Date(y, m, 0).getDate();
}

export function addMonths(ym, n) {
  const [y, m] = ym.split('-').map(Number);
  const total = y * 12 + (m - 1) + n;
  return `${Math.floor(total / 12)}-${pad((total % 12) + 1)}`;
}

// Whole months from a to b (b - a). "2026-10" → "2026-12" is 2.
export function monthDiff(a, b) {
  const [ay, am] = a.split('-').map(Number);
  const [by, bm] = b.split('-').map(Number);
  return (by - ay) * 12 + (bm - am);
}

export const monthName = (ym) => MONTHS_LONG[Number(ym.slice(5, 7)) - 1];
export const monthLabel = (ym) => `${monthName(ym)} ${ym.slice(0, 4)}`;
export const monthShort = (ym) => `${MONTHS_SHORT[Number(ym.slice(5, 7)) - 1]} ${ym.slice(0, 4)}`;

// "27 Sep"
export function dayMonth(iso) {
  return `${Number(iso.slice(8, 10))} ${MONTHS_SHORT[Number(iso.slice(5, 7)) - 1]}`;
}

export function isValidISO(iso) {
  if (typeof iso !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
  const [y, m, d] = iso.split('-').map(Number);
  return m >= 1 && m <= 12 && d >= 1 && d <= daysInMonth(`${y}-${pad(m)}`);
}

// 'past' | 'current' | 'future' relative to today.
export function monthTiming(ym, today = todayISO()) {
  const cur = monthOf(today);
  if (ym === cur) return 'current';
  return ym < cur ? 'past' : 'future';
}

// Default date for something logged "in" a month: today in the current month, else the last day.
export function defaultDateFor(ym, today = todayISO()) {
  if (monthOf(today) === ym) return today;
  return `${ym}-${pad(daysInMonth(ym))}`;
}

export const MONTH_INDEX = Object.fromEntries(MONTHS_SHORT.map((m, i) => [m.toLowerCase(), i + 1]));
