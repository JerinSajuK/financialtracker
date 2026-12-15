// Wealth tab: net worth (savings types) and income sources for the selected month.
import { html, useState } from '../../vendor/preact-htm.mjs';
import { useApp, Donut, Sheet, AmountInput, Field, parseNumber, sliceColor } from './kit.js';
import { savingsBalances, incomeSources, transfersTo } from '../lib/calc.js';
import { monthName, todayISO, defaultDateFor, isValidISO, monthOf } from '../lib/dates.js';
import { pct, plural } from '../lib/format.js';
import * as S from '../lib/store.js';

/* ───────── Net worth ───────── */

function NetWorth({ s }) {
  const { fmt, state, openSheet } = useApp();
  const bal = savingsBalances(state);
  const types = [...state.savingsTypes].sort((a, b) => a.sortOrder - b.sortOrder);
  const positive = types.reduce((a, t) => a + Math.max(0, bal[t.id]), 0);
  const colorOf = Object.fromEntries(types.map((t, i) => [t.id, sliceColor(i)]));
  const addedThisMonth = {};
  for (const t of s.monthTx) if (t.category === 'Savings') addedThisMonth[t.savingsTypeId] = (addedThisMonth[t.savingsTypeId] || 0) + t.amount;
  const M = monthName(s.m);
  return html`<section class="panel">
    <h2>Net worth</h2>
    <${Donut} slices=${types.map((t) => ({ value: bal[t.id], color: colorOf[t.id] }))}
      value=${html`<span class=${s.netWorth < 0 ? 'warn' : ''}>${fmt(s.netWorth)}</span>`} label="Net worth" />
    <div class="rows">
      ${types.map((t) => html`<div class="row" key=${t.id}>
        <div class="row-main">
          <span class="swatch" style=${`background:${bal[t.id] > 0 ? colorOf[t.id] : 'var(--neutral)'}`}></span>
          <div class="grow">
            <div class="name ellipsis">${t.name}</div>
            ${addedThisMonth[t.id] > 0 && html`<div class="small positive">+${fmt(addedThisMonth[t.id])} added in ${M}</div>`}
          </div>
          <div class="right">
            <div class=${`strong${bal[t.id] < 0 ? ' warn' : ''}`}>${fmt(bal[t.id])}</div>
            <div class="small muted">${bal[t.id] > 0 && positive > 0 ? pct((bal[t.id] / positive) * 100) : '—'}</div>
          </div>
        </div>
        <div class="actions">
          <button class="link sm" onClick=${() => openSheet(AddSavingsMoney, { id: t.id })}>Add money</button>
          <button class="link sm" onClick=${() => openSheet(EditSavingsType, { id: t.id })}>Edit</button>
        </div>
      </div>`)}
    </div>
    ${!types.length && html`<p class="empty">No savings types yet.</p>`}
    <button class="btn block section-gap" onClick=${() => openSheet(NewSavingsType)}>Add savings type</button>
    <p class="panel-note">Transfers you log, add here or import from a statement are added to the right balance automatically. Enter a debt such as a loan as a negative amount.</p>
  </section>`;
}

function AddSavingsMoney({ id }) {
  const { state, act, closeSheet, toast, fmt, setMonth } = useApp();
  const type = state.savingsTypes.find((t) => t.id === id);
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(todayISO());
  const [error, setError] = useState('');
  if (!type) return null;
  const save = (e) => {
    e.preventDefault();
    const n = parseNumber(amount);
    if (!n || n <= 0 || !isValidISO(date)) { setError('Add a date and an amount to log this transfer.'); return; }
    act((st) => S.addTransactions(st, [S.makeTx({ date, place: type.name, category: 'Savings', amount: n, savingsTypeId: id })]));
    setMonth(monthOf(date));
    closeSheet();
    toast(`Added ${fmt(n)} to ${type.name}.`);
  };
  return html`<${Sheet} title=${`Add money to ${type.name}`} onClose=${closeSheet}>
    <form onSubmit=${save}>
      <${Field} label="Amount"><${AmountInput} value=${amount} onInput=${setAmount} autoFocus label="Amount" /><//>
      <${Field} label="Date"><input class="input" type="date" value=${date} onInput=${(e) => setDate(e.currentTarget.value)} /><//>
      ${error && html`<p class="form-error">${error}</p>`}
      <p class="form-hint">This logs a savings transfer. It counts as money moved to savings, not spending.</p>
      <div class="btn-row"><button class="btn primary" type="submit">Add money</button></div>
    </form>
  <//>`;
}

function EditSavingsType({ id }) {
  const { state, act, closeSheet, toast } = useApp();
  const type = state.savingsTypes.find((t) => t.id === id);
  const bal = type ? savingsBalances(state)[id] : 0;
  const [name, setName] = useState(type ? type.name : '');
  const [balance, setBalance] = useState(String(bal));
  const [error, setError] = useState('');
  if (!type) return null;
  const save = (e) => {
    e.preventDefault();
    const n = parseNumber(balance);
    if (!name.trim() || n == null) { setError('Add a name and the current balance.'); return; }
    act((st) => S.editSavingsType(st, id, name, n));
    closeSheet();
    toast(`Updated ${name.trim()}.`);
  };
  const remove = () => {
    const count = state.transactions.filter((t) => t.category === 'Savings' && t.savingsTypeId === id).length;
    const msg = count
      ? `Delete ${type.name}? Its ${plural(count, 'transfer', 'transfers')} will still count as money moved to savings, but no longer add to any balance.`
      : `Delete ${type.name}?`;
    if (!window.confirm(msg)) return;
    act((st) => S.deleteSavingsType(st, id));
    closeSheet();
    toast(`Deleted ${type.name}.`);
  };
  const transfers = transfersTo(state, id);
  return html`<${Sheet} title=${`Edit ${type.name}`} onClose=${closeSheet}>
    <form onSubmit=${save}>
      <${Field} label="Name"><input class="input" value=${name} onInput=${(e) => setName(e.currentTarget.value)} /><//>
      <${Field} label="Current balance" hint=${transfers ? 'The balance will show exactly this amount. Future transfers still add on top.' : 'Use − for a debt such as a loan.'}>
        <${AmountInput} value=${balance} onInput=${setBalance} allowNegative label="Current balance" />
      <//>
      ${error && html`<p class="form-error">${error}</p>`}
      <div class="btn-row">
        <button class="btn danger" type="button" onClick=${remove}>Delete</button>
        <button class="btn primary" type="submit">Save</button>
      </div>
    </form>
  <//>`;
}

function NewSavingsType() {
  const { act, closeSheet, toast } = useApp();
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [error, setError] = useState('');
  const save = (e) => {
    e.preventDefault();
    const n = amount === '' ? 0 : parseNumber(amount);
    if (!name.trim() || n == null) { setError('Add a name and the current amount.'); return; }
    act((st) => S.addSavingsType(st, name, n));
    closeSheet();
    toast(`Added ${name.trim()}.`);
  };
  return html`<${Sheet} title="Add savings type" onClose=${closeSheet}>
    <form onSubmit=${save}>
      <${Field} label="Name"><input class="input" placeholder="Emergency fund, Investments, Car loan…" value=${name} onInput=${(e) => setName(e.currentTarget.value)} /><//>
      <${Field} label="Current amount" hint="Enter a debt such as a loan as a negative amount with the − button.">
        <${AmountInput} value=${amount} onInput=${setAmount} allowNegative label="Current amount" />
      <//>
      ${error && html`<p class="form-error">${error}</p>`}
      <div class="btn-row"><button class="btn primary" type="submit">Add savings type</button></div>
    </form>
  <//>`;
}

/* ───────── Income sources ───────── */

function IncomeSourcesPanel({ s }) {
  const { fmt, state, openSheet } = useApp();
  const { rows, total } = incomeSources(state, s.m);
  const M = monthName(s.m);
  const colorOf = (r, i) => (r.unassigned ? 'var(--neutral)' : sliceColor(i));
  return html`<section class="panel">
    <h2>Income sources</h2>
    <p class="panel-note">What came in during ${M}.</p>
    <${Donut} slices=${rows.map((r, i) => ({ value: r.amount, color: colorOf(r, i) }))} value=${fmt(total)} label=${`Income in ${M}`} />
    <div class="rows">
      ${rows.map((r, i) => html`<div class="row" key=${r.id || 'unassigned'}>
        <div class="row-main">
          <span class="swatch" style=${`background:${r.amount > 0 ? colorOf(r, i) : 'var(--neutral)'}`}></span>
          <div class="grow">
            <div class="name ellipsis">${r.name}</div>
            <div class="small muted">${plural(r.count, 'transaction', 'transactions')} in ${M}</div>
          </div>
          <div class="right">
            <div class="strong">${fmt(r.amount)}</div>
            <div class="small muted">${pct(r.share)}</div>
          </div>
        </div>
        ${!r.unassigned && html`<div class="actions">
          <button class="link sm" onClick=${() => openSheet(AddIncome, { id: r.id })}>Add income</button>
          <button class="link sm" onClick=${() => openSheet(EditIncomeType, { id: r.id })}>Edit</button>
        </div>`}
      </div>`)}
    </div>
    <button class="btn block section-gap" onClick=${() => openSheet(NewIncomeType)}>Add income type</button>
  </section>`;
}

function AddIncome({ id }) {
  const { state, act, closeSheet, toast, fmt, month, setMonth } = useApp();
  const type = state.incomeTypes.find((t) => t.id === id);
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(defaultDateFor(month));
  const [error, setError] = useState('');
  if (!type) return null;
  const save = (e) => {
    e.preventDefault();
    const n = parseNumber(amount);
    if (!n || n <= 0 || !isValidISO(date)) { setError('Add a date and an amount.'); return; }
    act((st) => S.addTransactions(st, [S.makeTx({ date, place: type.name, category: 'Income', amount: n, incomeTypeId: id })]));
    setMonth(monthOf(date));
    closeSheet();
    toast(`Added ${fmt(n)} of ${type.name}.`);
  };
  return html`<${Sheet} title=${`Add ${type.name}`} onClose=${closeSheet}>
    <form onSubmit=${save}>
      <${Field} label="Amount"><${AmountInput} value=${amount} onInput=${setAmount} autoFocus label="Amount" /><//>
      <${Field} label="Date"><input class="input" type="date" value=${date} onInput=${(e) => setDate(e.currentTarget.value)} /><//>
      ${error && html`<p class="form-error">${error}</p>`}
      <div class="btn-row"><button class="btn primary" type="submit">Add income</button></div>
    </form>
  <//>`;
}

function EditIncomeType({ id }) {
  const { state, act, closeSheet, toast, fmt, month } = useApp();
  const type = state.incomeTypes.find((t) => t.id === id);
  const current = (incomeSources(state, month).rows.find((r) => r.id === id) || { amount: 0 }).amount;
  const [name, setName] = useState(type ? type.name : '');
  const [amount, setAmount] = useState(String(current));
  const [error, setError] = useState('');
  if (!type) return null;
  const M = monthName(month);
  const n = parseNumber(amount);
  const diff = n == null ? 0 : Math.round((n - current) * 100) / 100;
  const save = (e) => {
    e.preventDefault();
    if (!name.trim() || n == null) { setError('Add a name and an amount.'); return; }
    act((st) => S.editIncomeType(st, id, name, n, month, defaultDateFor(month)));
    closeSheet();
    toast(diff ? `Added a ${name.trim()} correction of ${diff > 0 ? '+' : ''}${fmt(diff)}.` : `Updated ${name.trim()}.`);
  };
  const remove = () => {
    if (!window.confirm(`Delete ${type.name}? Its transactions will show as Unassigned.`)) return;
    act((st) => S.deleteIncomeType(st, id));
    closeSheet();
    toast(`Deleted ${type.name}.`);
  };
  return html`<${Sheet} title=${`Edit ${type.name}`} onClose=${closeSheet}>
    <form onSubmit=${save}>
      <${Field} label="Name"><input class="input" value=${name} onInput=${(e) => setName(e.currentTarget.value)} /><//>
      <${Field} label=${`Amount for ${M}`}><${AmountInput} value=${amount} onInput=${setAmount} label=${`Amount for ${M}`} /><//>
      <p class="form-hint">${diff
        ? `Your logged transactions stay as they are. A "${name.trim() || type.name} correction" of ${diff > 0 ? '+' : ''}${fmt(diff)} will be added so the total matches.`
        : 'Changing the amount adds a correction for the difference, so your logged transactions stay traceable.'}</p>
      ${error && html`<p class="form-error">${error}</p>`}
      <div class="btn-row">
        <button class="btn danger" type="button" onClick=${remove}>Delete</button>
        <button class="btn primary" type="submit">Save</button>
      </div>
    </form>
  <//>`;
}

function NewIncomeType() {
  const { act, closeSheet, toast, month } = useApp();
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [error, setError] = useState('');
  const save = (e) => {
    e.preventDefault();
    const n = amount === '' ? 0 : parseNumber(amount);
    if (!name.trim() || n == null || n < 0) { setError('Add a name. The amount is optional.'); return; }
    act((st) => S.addIncomeType(st, name, n, defaultDateFor(month)));
    closeSheet();
    toast(`Added ${name.trim()}.`);
  };
  return html`<${Sheet} title="Add income type" onClose=${closeSheet}>
    <form onSubmit=${save}>
      <${Field} label="Name"><input class="input" placeholder="Freelance, Rental income…" value=${name} onInput=${(e) => setName(e.currentTarget.value)} /><//>
      <${Field} label=${`Amount for ${monthName(month)} (optional)`}><${AmountInput} value=${amount} onInput=${setAmount} label="Amount" /><//>
      ${error && html`<p class="form-error">${error}</p>`}
      <div class="btn-row"><button class="btn primary" type="submit">Add income type</button></div>
    </form>
  <//>`;
}

export function Wealth({ s }) {
  return html`<div>
    <${NetWorth} s=${s} />
    <${IncomeSourcesPanel} s=${s} />
  </div>`;
}
