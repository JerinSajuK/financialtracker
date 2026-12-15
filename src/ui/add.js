// "+" sheet: add one by hand, or import a statement and review it.
import { html, useState, useEffect, useRef } from '../../vendor/preact-htm.mjs';
import { useApp, Sheet, AmountInput, Field, parseNumber, Icon } from './kit.js';
import { CATEGORIES, categoryOptionLabel } from '../lib/calc.js';
import { todayISO, isValidISO, monthOf, dayMonth } from '../lib/dates.js';
import { readStatement, fileKind } from '../lib/importers.js';
import { buildReviewRows } from '../lib/parser.js';
import { plural } from '../lib/format.js';
import * as S from '../lib/store.js';

const ACCEPT = '.pdf,.xlsx,.xls,.csv,application/pdf,text/csv,text/comma-separated-values,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export function AddSheet() {
  const { state, act, closeSheet, openSheet, toast, setMonth, fmt } = useApp();
  const [place, setPlace] = useState('');
  const [category, setCategory] = useState('Groceries');
  const [date, setDate] = useState(todayISO());
  const [amount, setAmount] = useState('');
  const [savingsTypeId, setSavingsTypeId] = useState(state.savingsTypes[0] ? state.savingsTypes[0].id : '');
  const [incomeTypeId, setIncomeTypeId] = useState(state.incomeTypes[0] ? state.incomeTypes[0].id : '');
  const [error, setError] = useState('');
  const fileRef = useRef();

  const isSavings = category === 'Savings';
  const isIncome = category === 'Income';
  const savingsType = state.savingsTypes.find((t) => t.id === savingsTypeId);
  const incomeType = state.incomeTypes.find((t) => t.id === incomeTypeId);

  const save = (e) => {
    e.preventDefault();
    const n = parseNumber(amount);
    const okAmount = n != null && n > 0;
    const okDate = isValidISO(date);
    let finalPlace = place.trim();
    if (isSavings) {
      if (!savingsType) { setError('Add a savings type in Net worth first.'); return; }
      if (!okAmount || !okDate) { setError('Add a date and an amount to log this transfer.'); return; }
      finalPlace ||= savingsType.name;
    } else if (isIncome) {
      if (!finalPlace && incomeType) finalPlace = incomeType.name;
      if (!finalPlace || !okAmount || !okDate) { setError('Add where the money came from, a date and an amount.'); return; }
    } else if (!finalPlace || !okAmount || !okDate) {
      setError('Add a place, a date and an amount to log this expense.');
      return;
    }
    act((st) => S.addTransactions(st, [S.makeTx({ date, place: finalPlace, category, amount: n, savingsTypeId: isSavings ? savingsTypeId : undefined, incomeTypeId: isIncome ? incomeTypeId : undefined })]));
    setMonth(monthOf(date));
    closeSheet();
    toast(`Added ${finalPlace}, ${fmt(n)}, on ${dayMonth(date)}.`);
  };

  const onFile = (e) => {
    const file = e.currentTarget.files && e.currentTarget.files[0];
    e.currentTarget.value = '';
    if (!file) return;
    if (!fileKind(file.name)) { setError('Use a PDF, Excel (.xlsx or .xls) or CSV statement.'); return; }
    openSheet(ImportSheet, { file });
  };

  return html`<${Sheet} title="Add" onClose=${closeSheet}>
    <button class="btn primary block" type="button" onClick=${() => fileRef.current.click()}>${Icon.upload()} Import a statement</button>
    <input ref=${fileRef} type="file" accept=${ACCEPT} class="sr-only" tabindex="-1" onChange=${onFile} />
    <p class="form-hint" style="text-align:center">PDF, Excel or CSV from your bank. It's read on this phone and never uploaded.</p>

    <h3 style="font-size:17px;margin-top:22px">Add one by hand</h3>
    <form onSubmit=${save} onInput=${() => error && setError('')}>
      <${Field} label="Category">
        <select class="input" value=${category} onChange=${(e) => { setCategory(e.currentTarget.value); setError(''); }}>
          ${CATEGORIES.map((c) => html`<option value=${c}>${categoryOptionLabel(c)}</option>`)}
        </select>
      <//>
      ${isSavings && (state.savingsTypes.length
        ? html`<${Field} label="Savings type">
            <select class="input" value=${savingsTypeId} onChange=${(e) => setSavingsTypeId(e.currentTarget.value)}>
              ${state.savingsTypes.map((t) => html`<option value=${t.id}>${t.name}</option>`)}
            </select><//>`
        : html`<p class="form-error">Add a savings type in Net worth first.</p>`)}
      ${isIncome && html`<${Field} label="Income type">
        <select class="input" value=${incomeTypeId} onChange=${(e) => setIncomeTypeId(e.currentTarget.value)}>
          ${state.incomeTypes.map((t) => html`<option value=${t.id}>${t.name}</option>`)}
          ${!state.incomeTypes.length && html`<option value="">Unassigned</option>`}
        </select><//>`}
      <${Field} label=${isIncome ? 'Where it came from' : 'Place'}>
        <input class="input" autocomplete="off" value=${place} onInput=${(e) => setPlace(e.currentTarget.value)}
          placeholder=${isSavings ? (savingsType ? savingsType.name : '') : isIncome ? (incomeType ? incomeType.name : 'Salary, client…') : 'Cash taxi, corner shop…'} />
      <//>
      <div class="form-row">
        <${Field} label="Date"><input class="input" type="date" value=${date} onInput=${(e) => setDate(e.currentTarget.value)} /><//>
        <${Field} label="Amount"><${AmountInput} value=${amount} onInput=${setAmount} label="Amount" /><//>
      </div>
      ${error && html`<p class="form-error">${error}</p>`}
      <div class="btn-row"><button class="btn primary" type="submit">Add ${isSavings ? 'transfer' : isIncome ? 'income' : 'expense'}</button></div>
    </form>
  <//>`;
}

/* ───────── Import ───────── */

const ERRORS = {
  unsupported: () => 'Use a PDF, Excel (.xlsx or .xls) or CSV statement.',
  scan: () => 'This PDF has no readable text, so it may be a scanned image. Try the Excel or CSV version of the statement from your bank.',
  empty: (name) => `No transactions were found in ${name}. If your bank offers an Excel or CSV download, try that instead.`,
};

export function ImportSheet({ file }) {
  const { state, act, closeSheet, toast, setMonth, fmt } = useApp();
  const [phase, setPhase] = useState('reading'); // reading | password | review | error
  const [error, setError] = useState('');
  const [password, setPassword] = useState('');
  const [rows, setRows] = useState([]);
  const bytes = useRef(null);
  const batch = useRef(S.uid('import'));

  const read = async (pw) => {
    setPhase('reading');
    try {
      if (!bytes.current) bytes.current = new Uint8Array(await file.arrayBuffer());
      const raw = await readStatement(file.name, bytes.current, pw);
      bytes.current = null; // parsed: let the file go
      setRows(buildReviewRows(raw, state));
      setPassword('');
      setPhase('review');
    } catch (e) {
      if (e.code === 'password' || e.code === 'wrong-password') {
        setError(e.code === 'wrong-password' ? "That password didn't open the file. Check it and try again." : '');
        setPhase('password');
        return;
      }
      bytes.current = null;
      setError(ERRORS[e.code] ? ERRORS[e.code](file.name) : `${e.message || 'Something went wrong reading this file.'} If your bank offers an Excel or CSV download, try that instead.`);
      setPhase('error');
    }
  };
  useEffect(() => { read(); return () => { bytes.current = null; }; }, []);

  const update = (key, patch) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const selected = rows.filter((r) => r.include);
  const total = selected.reduce((a, r) => a + r.amount, 0);

  const commit = () => {
    const txs = selected.map((r) => S.makeTx({
      date: r.date, place: r.place.trim() || r.description || 'Unknown', description: r.description, category: r.category, amount: r.amount,
      savingsTypeId: r.category === 'Savings' ? r.savingsTypeId || (state.savingsTypes[0] && state.savingsTypes[0].id) : undefined,
      incomeTypeId: r.category === 'Income' ? r.incomeTypeId : undefined,
      source: 'import', importBatchId: batch.current,
    }));
    const bad = txs.find((t) => t.category === 'Savings' && !t.savingsTypeId);
    if (bad) { toast('Add a savings type in Net worth before importing savings transfers.'); return; }
    act((st) => S.addTransactions(st, txs));
    const latest = txs.reduce((m, t) => (t.date > m ? t.date : m), '');
    if (latest) setMonth(monthOf(latest));
    closeSheet();
    toast(`Added ${plural(txs.length, 'transaction', 'transactions')} from ${file.name}.`);
  };
  const discard = () => { bytes.current = null; closeSheet(); };

  if (phase === 'reading') {
    return html`<${Sheet} title="Import a statement" onClose=${discard}>
      <div style="padding:30px 0;text-align:center" class="muted"><div class="spinner"></div>Reading ${file.name}…</div>
    <//>`;
  }
  if (phase === 'password') {
    return html`<${Sheet} title="This file is locked" onClose=${discard}>
      <form onSubmit=${(e) => { e.preventDefault(); if (password) read(password); }}>
        <p class="muted">${file.name} is password-protected. Enter the password your bank gave you. It's only used to open the file and is never saved.</p>
        <${Field} label="Password"><input class="input" type="password" autocomplete="off" autocapitalize="off" value=${password} onInput=${(e) => setPassword(e.currentTarget.value)} /><//>
        ${error && html`<p class="form-error">${error}</p>`}
        <div class="btn-row"><button class="btn" type="button" onClick=${discard}>Cancel</button><button class="btn primary" type="submit" disabled=${!password}>Open</button></div>
      </form>
    <//>`;
  }
  if (phase === 'error') {
    return html`<${Sheet} title="Import a statement" onClose=${discard}>
      <p class="callout warn">${error}</p>
      <div class="btn-row"><button class="btn" onClick=${discard}>Close</button></div>
    <//>`;
  }

  const footer = html`
    <div class="btn-row" style="margin-top:0">
      <button class="btn" onClick=${discard}>Discard</button>
      <button class="btn primary" disabled=${!selected.length} onClick=${commit}>Add ${plural(selected.length, 'transaction', 'transactions')}</button>
    </div>
    <p class="form-hint" style="text-align:center;margin-top:6px">Transfers and anything already logged start unticked.</p>`;

  return html`<${Sheet} title="Review import" onClose=${discard} full footer=${footer}>
    <p class="small">${plural(rows.length, 'transaction', 'transactions')} found in <b>${file.name}</b>. ${selected.length} selected, ${fmt(total)} in total.</p>
    <div class="actions" style="margin:4px 0 2px">
      <button class="link sm" onClick=${() => setRows((rs) => rs.map((r) => ({ ...r, include: true })))}>Select all</button>
      <button class="link sm" onClick=${() => setRows((rs) => rs.map((r) => ({ ...r, include: false })))}>Clear</button>
    </div>
    <div class="rows">${rows.map((r) => html`<${ReviewRow} key=${r.key} r=${r} update=${update} />`)}</div>
  <//>`;
}

function ReviewRow({ r, update }) {
  const { state, fmt } = useApp();
  const st = state.savingsTypes.find((t) => t.id === r.savingsTypeId);
  const it = state.incomeTypes.find((t) => t.id === r.incomeTypeId);
  let note = null;
  if (!r.include && r.reason) note = html`<p class="note warn">${r.reason}</p>`;
  else if (r.category === 'Savings') note = html`<p class="note positive">Adds to ${st ? st.name : 'a savings type'}</p>`;
  else if (r.category === 'Income') note = html`<p class="note positive">Counts as ${it ? it.name : 'Unassigned'}</p>`;
  const setCategory = (category) => {
    const patch = { category };
    if (category === 'Savings' && !r.savingsTypeId && state.savingsTypes[0]) patch.savingsTypeId = state.savingsTypes[0].id;
    if (category === 'Income' && !r.incomeTypeId && state.incomeTypes[0]) patch.incomeTypeId = (state.incomeTypes.find((t) => /other/i.test(t.name)) || state.incomeTypes[0]).id;
    update(r.key, patch);
  };
  const extra = r.category === 'Savings' || r.category === 'Income';
  return html`<div class=${`review-row${r.include ? '' : ' off'}`}>
    <label class="check"><input type="checkbox" checked=${r.include} aria-label=${`Include ${r.place}`} onChange=${(e) => update(r.key, { include: e.currentTarget.checked })} /></label>
    <div class="body">
      <div class="line1">
        <input class="input sm" value=${r.place} aria-label="Place" onInput=${(e) => update(r.key, { place: e.currentTarget.value })} />
      </div>
      <div class="desc">${dayMonth(r.date)} · ${r.description}</div>
      <div class=${`selects${extra ? ' two' : ''}`}>
        <select class="input sm" value=${r.category} aria-label="Category" onChange=${(e) => setCategory(e.currentTarget.value)}>
          ${CATEGORIES.map((c) => html`<option value=${c}>${c === 'Savings' ? 'Savings transfer' : c}</option>`)}
        </select>
        ${r.category === 'Savings' && html`<select class="input sm" value=${r.savingsTypeId} aria-label="Savings type" onChange=${(e) => update(r.key, { savingsTypeId: e.currentTarget.value })}>
          ${state.savingsTypes.map((t) => html`<option value=${t.id}>${t.name}</option>`)}
        </select>`}
        ${r.category === 'Income' && html`<select class="input sm" value=${r.incomeTypeId || ''} aria-label="Income type" onChange=${(e) => update(r.key, { incomeTypeId: e.currentTarget.value })}>
          ${state.incomeTypes.map((t) => html`<option value=${t.id}>${t.name}</option>`)}
          ${!it && html`<option value="">Unassigned</option>`}
        </select>`}
      </div>
      <div style="display:flex;justify-content:space-between;align-items:baseline;gap:8px">
        ${note || html`<span></span>`}
        <span class=${`strong${r.category === 'Income' ? ' positive' : ''}`} style="margin-top:6px">${r.category === 'Income' ? '+' : ''}${fmt(r.amount)}</span>
      </div>
    </div>
  </div>`;
}
