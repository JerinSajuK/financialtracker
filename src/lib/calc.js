// All figures shown in the app come from here (spec §5). Pure functions, no DOM.
import { r2 } from './format.js';
import { daysInMonth, monthOf, monthTiming, todayISO, monthDiff } from './dates.js';

export const ESSENTIALS = ['Rent', 'Groceries', 'Transport', 'Bills & utilities'];
export const LIFESTYLE = ['Cafés', 'Dining out', 'Salon & grooming', 'Entertainment', 'Shopping', 'Subscriptions', 'Health & fitness', 'Travel', 'Gifts', 'Cash withdrawals', 'Other'];
export const CATEGORIES = [...ESSENTIALS, ...LIFESTYLE, 'Income', 'Savings'];

export const BUDGET_LINES = [
  { key: 'rent', label: 'Rent', cats: ['Rent'], color: 'var(--c-rent)' },
  { key: 'food', label: 'Food & groceries', cats: ['Groceries'], color: 'var(--c-food)' },
  { key: 'transport', label: 'Transport', cats: ['Transport'], color: 'var(--c-transport)' },
  { key: 'bills', label: 'Bills & utilities', cats: ['Bills & utilities'], color: 'var(--c-bills)' },
  { key: 'lifestyle', label: 'Lifestyle', cats: LIFESTYLE, color: 'var(--c-lifestyle)' },
];
const LINE_OF = Object.fromEntries(BUDGET_LINES.flatMap((l) => l.cats.map((c) => [c, l.key])));

export const SLICE_PALETTE = ['#1E5A8A', '#D69A33', '#3E9C74', '#8FB8D6', '#7A4A12', '#C9B27C', '#5F7F73', '#B7D3C4'];

export function categoryOptionLabel(cat) {
  if (cat === 'Income') return 'Income (money in)';
  if (cat === 'Savings') return 'Savings transfer';
  return cat;
}

export const SCHEMA_VERSION = 1;

export function initialState() {
  return {
    schemaVersion: SCHEMA_VERSION,
    settings: {
      currency: 'AED',
      expectedMonthlyIncome: 5000,
      budgetPercents: { rent: 30, food: 20, transport: 10, bills: 10, lifestyle: 10, savings: 20 },
    },
    savingsTypes: [{ id: 'st-bank', name: 'Bank savings', openingBalance: 10000, sortOrder: 0 }],
    incomeTypes: [
      { id: 'it-salary', name: 'Salary', sortOrder: 0 },
      { id: 'it-other', name: 'Other income', sortOrder: 1 },
    ],
    goals: [],
    transactions: [],
  };
}

const sum = (list, f = (t) => t.amount) => r2(list.reduce((a, t) => a + f(t), 0));

export function savingsBalances(state) {
  const out = {};
  for (const t of state.savingsTypes) out[t.id] = t.openingBalance;
  for (const tx of state.transactions) {
    if (tx.category === 'Savings' && tx.savingsTypeId in out) out[tx.savingsTypeId] += tx.amount;
  }
  for (const id in out) out[id] = r2(out[id]);
  return out;
}

export function transfersTo(state, savingsTypeId) {
  return sum(state.transactions.filter((t) => t.category === 'Savings' && t.savingsTypeId === savingsTypeId));
}

export function netWorth(state) {
  return r2(Object.values(savingsBalances(state)).reduce((a, b) => a + b, 0));
}

export function monthStats(state, m, today = todayISO()) {
  const { settings } = state;
  const p = settings.budgetPercents;
  const monthTx = state.transactions.filter((t) => t.date.startsWith(m));
  const incomeTx = monthTx.filter((t) => t.category === 'Income');
  const loggedIncome = sum(incomeTx);
  const usingExpected = incomeTx.length === 0;
  const income = usingExpected ? settings.expectedMonthlyIncome : loggedIncome;
  const spendTx = monthTx.filter((t) => t.category !== 'Income' && t.category !== 'Savings');
  const spent = sum(spendTx);
  const movedToSavings = sum(monthTx.filter((t) => t.category === 'Savings'));
  const remaining = r2(income - spent - movedToSavings);

  const spentByLine = Object.fromEntries(BUDGET_LINES.map((l) => [l.key, 0]));
  for (const t of spendTx) spentByLine[LINE_OF[t.category] || 'lifestyle'] += t.amount;
  for (const k in spentByLine) spentByLine[k] = r2(spentByLine[k]);

  const budget = {};
  for (const k of ['rent', 'food', 'transport', 'bills', 'lifestyle', 'savings']) budget[k] = r2((income * (p[k] || 0)) / 100);
  const expenseBudgetTotal = r2(BUDGET_LINES.reduce((a, l) => a + budget[l.key], 0));
  const percentTotal = Math.round(Object.values(p).reduce((a, b) => a + (b || 0), 0) * 100) / 100;

  const timing = monthTiming(m, today);
  const dim = daysInMonth(m);
  const todayDay = Number(today.slice(8, 10));
  const daysElapsed = Math.max(1, timing === 'current' ? todayDay : dim);
  const daysLeft = timing === 'current' ? dim - todayDay : null;

  const overLines = BUDGET_LINES.filter((l) => spentByLine[l.key] > budget[l.key] + 0.004);
  const nw = netWorth(state);
  let safetyNet = null;
  if (spent > 0) safetyNet = nw / spent;
  else if (expenseBudgetTotal > 0) safetyNet = nw / expenseBudgetTotal;

  return {
    m, timing, monthTx, hasTx: monthTx.length > 0,
    incomeTx, loggedIncome, usingExpected, income,
    spendTx, spent, spentByLine, movedToSavings, remaining,
    savingsRate: income > 0 ? (movedToSavings / income) * 100 : null,
    budget, savingsTarget: budget.savings, expenseBudgetTotal,
    percentTotal, unassignedPercent: Math.round((100 - percentTotal) * 100) / 100,
    budgetUsed: expenseBudgetTotal > 0 ? (spent / expenseBudgetTotal) * 100 : null,
    overLines, netWorth: nw, safetyNet,
    daysElapsed, daysLeft,
  };
}

// §6.4 segments for "Where this month's income went".
export function incomeSplit(s) {
  const segs = BUDGET_LINES.map((l) => ({ key: l.key, label: l.label, color: l.color, amount: s.spentByLine[l.key] }));
  segs.push({ key: 'savings', label: 'Savings', color: 'var(--savings)', amount: s.movedToSavings });
  if (s.remaining > 0) segs.push({ key: 'left', label: 'Still in your account', color: 'var(--neutral)', amount: s.remaining });
  const denom = Math.max(s.income, s.spent + s.movedToSavings + Math.max(0, s.remaining));
  for (const seg of segs) {
    seg.width = denom > 0 ? seg.amount / denom : 0;
    seg.share = s.income > 0 ? (seg.amount / s.income) * 100 : null;
  }
  const beyond = r2(s.spent + s.movedToSavings - s.income);
  return { segs, beyondIncome: beyond > 0 ? beyond : 0 };
}

// §6.6 income for the selected month, grouped by type.
export function incomeSources(state, m) {
  const tx = state.transactions.filter((t) => t.category === 'Income' && t.date.startsWith(m));
  const known = new Set(state.incomeTypes.map((t) => t.id));
  const rows = state.incomeTypes.map((type) => {
    const list = tx.filter((t) => t.incomeTypeId === type.id);
    return { id: type.id, name: type.name, amount: sum(list), count: list.length };
  });
  const orphan = tx.filter((t) => !known.has(t.incomeTypeId));
  if (orphan.length) rows.push({ id: null, name: 'Unassigned', amount: sum(orphan), count: orphan.length, unassigned: true });
  const total = sum(tx);
  const positive = rows.reduce((a, r) => a + Math.max(0, r.amount), 0);
  for (const r of rows) r.share = r.amount > 0 && positive > 0 ? (r.amount / positive) * 100 : null;
  return { rows, total };
}

// §6.8 frequency text.
export function frequencyText(daysElapsed, visits) {
  if (visits === 1) return 'once this month';
  const every = daysElapsed / visits;
  if (every < 0.75) return `${(visits / daysElapsed).toFixed(1)} times a day`;
  if (every < 1.5) return 'about daily';
  return `every ${Math.round(every)} days or so`;
}

// §6.8 lifestyle spending analysis.
export function spendingAnalysis(s) {
  const tx = s.spendTx.filter((t) => LIFESTYLE.includes(t.category));
  const byCat = new Map();
  const byPlace = new Map();
  for (const t of tx) {
    const c = byCat.get(t.category) || { name: t.category, total: 0, visits: 0 };
    c.total += t.amount; c.visits++;
    byCat.set(t.category, c);
    const p = byPlace.get(t.place) || { place: t.place, total: 0, visits: 0, last: '', category: t.category };
    p.total += t.amount; p.visits++;
    if (t.date >= p.last) { p.last = t.date; p.category = t.category; }
    byPlace.set(t.place, p);
  }
  const finish = (o) => ({ ...o, total: r2(o.total), avg: r2(o.total / o.visits), freq: frequencyText(s.daysElapsed, o.visits) });
  const categories = [...byCat.values()].map(finish).sort((a, b) => b.total - a.total);
  const places = [...byPlace.values()].map(finish).sort((a, b) => b.total - a.total);
  const topPlace = [...places].sort((a, b) => b.visits - a.visits || b.total - a.total)[0] || null;
  return { categories, places, topPlace, topCategory: categories[0] || null, total: sum(tx) };
}

// §6.7 goal progress. Months are counted from the current month, inclusive of the target month.
export function goalStatus(goal, today = todayISO()) {
  const remaining = r2(goal.target - goal.saved);
  const percent = goal.target > 0 ? Math.min(100, (goal.saved / goal.target) * 100) : 0;
  if (remaining <= 0) return { remaining: 0, percent: 100, kind: 'reached', monthly: 0 };
  if (!goal.targetMonth) return { remaining, percent, kind: 'nodate', monthly: 0 };
  const left = monthDiff(monthOf(today), goal.targetMonth) + 1;
  if (left <= 0) return { remaining, percent, kind: 'passed', monthly: 0 };
  return { remaining, percent, kind: 'ontrack', monthly: r2(remaining / left), monthsLeft: left };
}

export function txSort(a, b) {
  if (a.date !== b.date) return a.date < b.date ? 1 : -1;
  return a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0;
}
