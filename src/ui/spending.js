// Spending tab: lifestyle analysis ("Where it goes") and the month's transactions.
import { html, useState } from '../../vendor/preact-htm.mjs';
import { useApp, Bar, Icon } from './kit.js';
import { IncomeHeader } from './overview.js';
import { spendingAnalysis, txSort } from '../lib/calc.js';
import { monthName, dayMonth } from '../lib/dates.js';
import { plural } from '../lib/format.js';
import { transactionsXlsx, shareFile } from '../lib/backup.js';
import * as S from '../lib/store.js';

const times = (n) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);

function WhereItGoes({ s }) {
  const { fmt } = useApp();
  const [filter, setFilter] = useState(null);
  const a = spendingAnalysis(s);
  const M = monthName(s.m);
  const active = filter && a.categories.some((c) => c.name === filter) ? filter : null;
  const places = a.places.filter((p) => !active || p.category === active);
  const max = a.categories[0] ? a.categories[0].total : 0;
  return html`<section class="panel">
    <h2>Where it goes</h2>
    <p class="panel-note">Lifestyle spending in ${M}: cafés, dining out, shopping and the rest.</p>
    ${!a.categories.length
      ? html`<p class="empty">No lifestyle spending logged for ${M} yet.</p>`
      : html`
        <p class="insight">You went to <b>${a.topPlace.place}</b> ${times(a.topPlace.visits)} in ${M} and spent ${fmt(a.topPlace.total)} there. ${a.topCategory.name} is your biggest lifestyle category at ${fmt(a.topCategory.total)}.</p>
        <div class="rows section-gap">
          ${a.categories.map((c) => html`<button class="cat-row" aria-pressed=${active === c.name} onClick=${() => setFilter(active === c.name ? null : c.name)}>
            <div class="line1"><span class="name">${c.name}</span><span class="strong">${fmt(c.total)}</span></div>
            <${Bar} value=${c.total} max=${max} thin />
            <div class="line1 small muted"><span>${plural(c.visits, 'visit', 'visits')}, ${c.freq}</span><span>${fmt(c.avg)} a visit</span></div>
          </button>`)}
        </div>
        <div class="panel-head section-gap" style="align-items:center">
          <h3 style="font-size:17px">Top places</h3>
          ${active
            ? html`<span class="filter-chip">${active}<button class="link sm" onClick=${() => setFilter(null)}>Show all</button></span>`
            : html`<span class="muted small">Tap a category to filter</span>`}
        </div>
        <div class="rows">
          ${places.slice(0, 8).map((p) => html`<div class="place-row">
            <div class="line1"><span class="name ellipsis">${p.place}</span><span class="strong">${fmt(p.total)}</span></div>
            <div class="small muted">${p.category}, last on ${dayMonth(p.last)}</div>
            <div class="place-stats">
              <span>Visits<b>${p.visits}</b></span>
              <span>How often<b>${p.freq}</b></span>
              <span>Per visit<b>${fmt(p.avg)}</b></span>
            </div>
          </div>`)}
        </div>`}
  </section>`;
}

function TxRow({ t }) {
  const { fmt, state, act, toast } = useApp();
  let cat = t.category;
  if (t.category === 'Savings') cat = `Savings: ${(state.savingsTypes.find((x) => x.id === t.savingsTypeId) || { name: 'Deleted type' }).name}`;
  if (t.category === 'Income') cat = `Income: ${(state.incomeTypes.find((x) => x.id === t.incomeTypeId) || { name: 'Unassigned' }).name}`;
  const isIncome = t.category === 'Income';
  const remove = () => {
    act((st) => S.deleteTransaction(st, t.id));
    toast(`Deleted ${t.place}.`, { label: 'Undo', fn: () => act((st) => (st.transactions.some((x) => x.id === t.id) ? st : S.addTransactions(st, [t]))) });
  };
  return html`<div class="tx">
    <div class="date">${dayMonth(t.date)}</div>
    <div class="mid">
      <div class="name ellipsis">${t.place}</div>
      <div class="cat ellipsis">${cat}${t.source === 'manual' ? ' · Added by hand' : ''}</div>
    </div>
    <div class=${`amt${isIncome && t.amount >= 0 ? ' positive' : ''}`}>${isIncome && t.amount > 0 ? '+' : ''}${fmt(t.amount)}</div>
    <button class="icon-btn del" aria-label=${`Delete ${t.place}, ${fmt(t.amount)}`} onClick=${remove}>${Icon.trash()}</button>
  </div>`;
}

export function ExportButton() {
  const { state, toast } = useApp();
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(null);
  const n = state.transactions.length;
  const run = async () => {
    if (ready) {
      const r = await shareFile(ready);
      setReady(null);
      if (r === 'downloaded') toast(`Saved ${ready.name}.`);
      return;
    }
    setBusy(true);
    try {
      const file = await transactionsXlsx(state);
      const r = await shareFile(file);
      if (r === 'needs-tap') setReady(file);
      else if (r === 'downloaded') toast(`Saved ${file.name}.`);
    } catch (e) {
      toast(`Couldn't export: ${e.message}`);
    } finally { setBusy(false); }
  };
  return html`<button class="btn block" disabled=${!n || busy} onClick=${run}>${Icon.share()}${busy ? 'Preparing…' : ready ? 'Your file is ready. Tap to share' : `Export all transactions (${n})`}</button>`;
}

function Transactions({ s }) {
  const [all, setAll] = useState(false);
  const list = [...s.monthTx].sort(txSort);
  const shown = all ? list : list.slice(0, 10);
  return html`<section class="panel">
    <div class="panel-head"><h2>Transactions</h2><span class="muted small">${monthName(s.m)}</span></div>
    ${!list.length
      ? html`<p class="empty">Nothing logged for this month yet. Import a statement or add expenses by hand.</p>`
      : html`<div class="rows">${shown.map((t) => html`<${TxRow} key=${t.id} t=${t} />`)}</div>
        ${list.length > 10 && html`<button class="link" onClick=${() => setAll(!all)}>${all ? 'Show fewer' : `Show all ${list.length}`}</button>`}`}
    <div class="section-gap"><${ExportButton} /></div>
  </section>`;
}

export function Spending({ s }) {
  return html`<div>
    <${IncomeHeader} s=${s} />
    <${WhereItGoes} key=${s.m} s=${s} />
    <${Transactions} key=${`tx-${s.m}`} s=${s} />
  </div>`;
}
