// Backup, restore and spreadsheet export (spec §10).
import { CATEGORIES, SCHEMA_VERSION } from './calc.js';
import { CURRENCIES } from './format.js';
import { isValidISO, todayISO } from './dates.js';
import { loadXLSX } from './importers.js';

export function backupFile(state) {
  const payload = { app: 'personal-finance', schemaVersion: SCHEMA_VERSION, exportedAt: new Date().toISOString(), data: state };
  return new File([JSON.stringify(payload, null, 2)], `finance-backup-${todayISO()}.json`, { type: 'application/json' });
}

const fail = (msg) => { throw new Error(msg); };
const isStr = (v) => typeof v === 'string';
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

function ids(list, what) {
  const seen = new Set();
  for (const x of list) {
    if (!isStr(x.id) || !x.id) fail(`A ${what} is missing its id.`);
    if (seen.has(x.id)) fail(`Two ${what}s share the id ${x.id}.`);
    seen.add(x.id);
  }
}

// Validates everything first and returns a clean state. Throws with a readable message.
export function parseBackup(textContent) {
  let json;
  try { json = JSON.parse(textContent); } catch { fail("This file isn't a backup from this app (it isn't valid JSON)."); }
  if (!json || json.app !== 'personal-finance' || !json.data) fail("This file isn't a backup from this app.");
  if (!isNum(json.schemaVersion) || json.schemaVersion > SCHEMA_VERSION) fail('This backup was made by a newer version of the app.');
  const d = json.data;

  const s = d.settings || fail('The backup has no settings.');
  if (!CURRENCIES.some(([c]) => c === s.currency)) fail('The backup has an unknown currency.');
  if (!isNum(s.expectedMonthlyIncome)) fail('The expected monthly income is not a number.');
  const bp = s.budgetPercents || fail('The budget percentages are missing.');
  const budgetPercents = {};
  for (const k of ['rent', 'food', 'transport', 'bills', 'lifestyle', 'savings']) {
    if (!isNum(bp[k]) || bp[k] < 0 || bp[k] > 100) fail(`The ${k} percentage is not between 0 and 100.`);
    budgetPercents[k] = bp[k];
  }

  for (const key of ['savingsTypes', 'incomeTypes', 'goals', 'transactions']) if (!Array.isArray(d[key])) fail(`The backup is missing ${key}.`);
  ids(d.savingsTypes, 'savings type');
  ids(d.incomeTypes, 'income type');
  ids(d.goals, 'goal');
  ids(d.transactions, 'transaction');

  const savingsTypes = d.savingsTypes.map((t, i) => {
    if (!isStr(t.name) || !t.name.trim() || !isNum(t.openingBalance)) fail(`Savings type ${i + 1} is incomplete.`);
    return { id: t.id, name: t.name, openingBalance: t.openingBalance, sortOrder: isNum(t.sortOrder) ? t.sortOrder : i };
  });
  const incomeTypes = d.incomeTypes.map((t, i) => {
    if (!isStr(t.name) || !t.name.trim()) fail(`Income type ${i + 1} has no name.`);
    return { id: t.id, name: t.name, sortOrder: isNum(t.sortOrder) ? t.sortOrder : i };
  });
  const goals = d.goals.map((g, i) => {
    if (!isStr(g.name) || !isNum(g.target) || g.target <= 0 || !isNum(g.saved) || g.saved < 0) fail(`Goal ${i + 1} is incomplete.`);
    if (g.targetMonth != null && !/^\d{4}-\d{2}$/.test(g.targetMonth)) fail(`Goal ${i + 1} has an invalid target month.`);
    const out = { id: g.id, name: g.name, target: g.target, saved: g.saved };
    if (g.targetMonth) out.targetMonth = g.targetMonth;
    return out;
  });
  const transactions = d.transactions.map((t, i) => {
    const where = `Transaction ${i + 1}`;
    if (!isValidISO(t.date)) fail(`${where} has an invalid date.`);
    if (!isStr(t.place)) fail(`${where} has no place.`);
    if (!CATEGORIES.includes(t.category)) fail(`${where} has an unknown category.`);
    if (!isNum(t.amount)) fail(`${where} has an invalid amount.`);
    if (t.source !== 'manual' && t.source !== 'import') fail(`${where} has an unknown source.`);
    if (t.category === 'Savings' && !isStr(t.savingsTypeId)) fail(`${where} is a savings transfer without a savings type.`);
    const out = { id: t.id, date: t.date, place: t.place, category: t.category, amount: t.amount, source: t.source, createdAt: isStr(t.createdAt) ? t.createdAt : new Date(0).toISOString() };
    if (isStr(t.description)) out.description = t.description;
    if (t.category === 'Savings') out.savingsTypeId = t.savingsTypeId;
    if (t.category === 'Income' && isStr(t.incomeTypeId)) out.incomeTypeId = t.incomeTypeId;
    if (isStr(t.importBatchId)) out.importBatchId = t.importBatchId;
    return out;
  });

  return {
    schemaVersion: SCHEMA_VERSION,
    settings: { currency: s.currency, expectedMonthlyIncome: s.expectedMonthlyIncome, budgetPercents },
    savingsTypes, incomeTypes, goals, transactions,
  };
}

function excelSerial(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return (Date.UTC(y, m - 1, d) - Date.UTC(1899, 11, 30)) / 86400000;
}

export async function transactionsXlsx(state) {
  const XLSX = await loadXLSX();
  const st = Object.fromEntries(state.savingsTypes.map((t) => [t.id, t.name]));
  const it = Object.fromEntries(state.incomeTypes.map((t) => [t.id, t.name]));
  const header = ['Date', 'Place', 'Category', 'Savings or income type', 'Money in', 'Money out', 'Currency', 'Source'];
  const rows = [...state.transactions]
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.createdAt < b.createdAt ? -1 : 1))
    .map((t) => [
      { t: 'n', v: excelSerial(t.date), z: 'yyyy-mm-dd' },
      t.place,
      t.category === 'Savings' ? 'Savings transfer' : t.category,
      t.category === 'Savings' ? (st[t.savingsTypeId] || 'Deleted type') : t.category === 'Income' ? (it[t.incomeTypeId] || 'Unassigned') : null,
      t.category === 'Income' ? t.amount : null,
      t.category === 'Income' ? null : t.amount,
      state.settings.currency,
      t.source === 'manual' ? 'Added by hand' : 'Bank statement',
    ]);
  const ws = XLSX.utils.aoa_to_sheet([header, ...rows]);
  ws['!cols'] = [{ wch: 11 }, { wch: 28 }, { wch: 18 }, { wch: 22 }, { wch: 11 }, { wch: 11 }, { wch: 9 }, { wch: 15 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Transactions');
  const out = XLSX.write(wb, { type: 'array', bookType: 'xlsx' });
  return new File([out], `transactions-${todayISO()}.xlsx`, { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

// Opens the share sheet (Save to Files, Drive, Mail…) or falls back to a download.
// Returns 'shared' | 'downloaded' | 'cancelled' | 'needs-tap' (the browser wants a fresh tap first).
export async function shareFile(file) {
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: file.name });
      return 'shared';
    } catch (e) {
      if (e && e.name === 'AbortError') return 'cancelled';
      if (e && e.name === 'NotAllowedError') return 'needs-tap';
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  return 'downloaded';
}
