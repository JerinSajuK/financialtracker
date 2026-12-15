// State changes. Each action takes the current state and returns a new one (no mutation).
import { r2 } from './format.js';
import { transfersTo, incomeSources } from './calc.js';

export function uid(prefix = 'id') {
  const rand = (crypto.randomUUID && crypto.randomUUID()) || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}-${rand}`;
}

const now = () => new Date().toISOString();

export function makeTx(fields) {
  const tx = {
    id: uid('tx'),
    date: fields.date,
    place: fields.place.trim(),
    category: fields.category,
    amount: r2(fields.amount),
    source: fields.source || 'manual',
    createdAt: now(),
  };
  if (fields.description) tx.description = fields.description;
  if (fields.category === 'Savings') tx.savingsTypeId = fields.savingsTypeId;
  if (fields.category === 'Income' && fields.incomeTypeId) tx.incomeTypeId = fields.incomeTypeId;
  if (fields.importBatchId) tx.importBatchId = fields.importBatchId;
  return tx;
}

export const addTransactions = (state, list) => ({ ...state, transactions: [...state.transactions, ...list] });
export const deleteTransaction = (state, id) => ({ ...state, transactions: state.transactions.filter((t) => t.id !== id) });

export const setSettings = (state, patch) => ({ ...state, settings: { ...state.settings, ...patch } });
export const setPercent = (state, key, value) => setSettings(state, { budgetPercents: { ...state.settings.budgetPercents, [key]: value } });

/* Savings types */

export function addSavingsType(state, name, amount) {
  const sortOrder = Math.max(-1, ...state.savingsTypes.map((t) => t.sortOrder)) + 1;
  return { ...state, savingsTypes: [...state.savingsTypes, { id: uid('st'), name: name.trim(), openingBalance: r2(amount), sortOrder }] };
}

// The entered balance is what the user sees; later transfers still add on top.
export function editSavingsType(state, id, name, balance) {
  const old = state.savingsTypes.find((t) => t.id === id);
  const newName = name.trim();
  const openingBalance = r2(balance - transfersTo(state, id));
  return {
    ...state,
    savingsTypes: state.savingsTypes.map((t) => (t.id === id ? { ...t, name: newName, openingBalance } : t)),
    transactions: old.name === newName ? state.transactions : state.transactions.map((t) => (t.category === 'Savings' && t.savingsTypeId === id ? { ...t, place: newName } : t)),
  };
}

export const deleteSavingsType = (state, id) => ({ ...state, savingsTypes: state.savingsTypes.filter((t) => t.id !== id) });

/* Income types */

export function addIncomeType(state, name, amount, date) {
  const sortOrder = Math.max(-1, ...state.incomeTypes.map((t) => t.sortOrder)) + 1;
  const type = { id: uid('it'), name: name.trim(), sortOrder };
  let next = { ...state, incomeTypes: [...state.incomeTypes, type] };
  if (amount) next = addTransactions(next, [makeTx({ date, place: type.name, category: 'Income', amount, incomeTypeId: type.id })]);
  return next;
}

// Changing the month's amount adds a "{Type} correction" for the difference rather than rewriting history.
export function editIncomeType(state, id, name, amount, month, date) {
  const old = state.incomeTypes.find((t) => t.id === id);
  const newName = name.trim();
  let next = {
    ...state,
    incomeTypes: state.incomeTypes.map((t) => (t.id === id ? { ...t, name: newName } : t)),
    transactions: old.name === newName ? state.transactions : state.transactions.map((t) => (t.category === 'Income' && t.incomeTypeId === id && t.place === old.name ? { ...t, place: newName } : t)),
  };
  if (amount != null) {
    const current = (incomeSources(state, month).rows.find((r) => r.id === id) || { amount: 0 }).amount;
    const diff = r2(amount - current);
    if (diff !== 0) next = addTransactions(next, [makeTx({ date, place: `${newName} correction`, category: 'Income', amount: diff, incomeTypeId: id })]);
  }
  return next;
}

export const deleteIncomeType = (state, id) => ({ ...state, incomeTypes: state.incomeTypes.filter((t) => t.id !== id) });

/* Goals */

export function saveGoal(state, goal) {
  const clean = { id: goal.id || uid('goal'), name: goal.name.trim(), target: r2(goal.target), saved: r2(goal.saved || 0) };
  if (goal.targetMonth) clean.targetMonth = goal.targetMonth;
  const exists = state.goals.some((g) => g.id === clean.id);
  return { ...state, goals: exists ? state.goals.map((g) => (g.id === clean.id ? clean : g)) : [...state.goals, clean] };
}

export const addToGoal = (state, id, amount) => ({ ...state, goals: state.goals.map((g) => (g.id === id ? { ...g, saved: r2(g.saved + amount) } : g)) });
export const deleteGoal = (state, id) => ({ ...state, goals: state.goals.filter((g) => g.id !== id) });
