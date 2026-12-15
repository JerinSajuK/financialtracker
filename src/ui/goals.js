// Goals tab.
import { html, useState } from '../../vendor/preact-htm.mjs';
import { useApp, Bar, Sheet, AmountInput, Field, parseNumber } from './kit.js';
import { goalStatus } from '../lib/calc.js';
import { monthName, monthShort, todayISO } from '../lib/dates.js';
import * as S from '../lib/store.js';

function GoalCard({ goal }) {
  const { fmt, act, openSheet, toast } = useApp();
  const [adding, setAdding] = useState(false);
  const [amount, setAmount] = useState('');
  const g = goalStatus(goal, todayISO());
  let note;
  let warn = false;
  if (g.kind === 'reached') note = 'Goal reached';
  else if (g.kind === 'nodate') note = 'Add a target date to see how much to save each month.';
  else if (g.kind === 'passed') { note = 'The target date has passed'; warn = true; }
  else note = `Save ${fmt(g.monthly)} a month to reach it by ${monthShort(goal.targetMonth)}`;
  const add = (e) => {
    e.preventDefault();
    const n = parseNumber(amount);
    if (!n || n <= 0) return;
    act((st) => S.addToGoal(st, goal.id, n));
    setAmount('');
    setAdding(false);
    toast(`Added ${fmt(n)} to ${goal.name}.`);
  };
  return html`<article class="goal">
    <div class="top">
      <div style="min-width:0">
        <h3 style="font-size:18px" class="ellipsis">${goal.name}</h3>
        <div class="small muted" style="margin-top:2px">${fmt(goal.saved)} of ${fmt(goal.target)}</div>
      </div>
      <div class="pct">${Math.floor(g.percent)}%</div>
    </div>
    <${Bar} value=${goal.saved} max=${goal.target} />
    <div class="strong">${g.remaining > 0 ? `${fmt(g.remaining)} to go` : 'Fully funded'}</div>
    <p class=${`small ${warn ? 'warn' : 'muted'}`} style="margin-top:2px">${note}</p>
    ${adding
      ? html`<form class="inline-form" onSubmit=${add}>
          <${Field} label="Amount to add"><${AmountInput} value=${amount} onInput=${setAmount} autoFocus label="Amount to add" /><//>
          <div class="btn-row"><button class="btn" type="button" onClick=${() => setAdding(false)}>Cancel</button><button class="btn primary" type="submit">Add</button></div>
        </form>`
      : html`<div class="actions">
          <button class="link sm" onClick=${() => setAdding(true)}>Add money</button>
          <button class="link sm" onClick=${() => openSheet(GoalSheet, { id: goal.id })}>Edit</button>
        </div>`}
  </article>`;
}

export function GoalSheet({ id }) {
  const { state, act, closeSheet, toast } = useApp();
  const existing = id ? state.goals.find((g) => g.id === id) : null;
  const [name, setName] = useState(existing ? existing.name : '');
  const [target, setTarget] = useState(existing ? String(existing.target) : '');
  const [saved, setSaved] = useState(existing ? String(existing.saved) : '');
  const [targetMonth, setTargetMonth] = useState(existing && existing.targetMonth ? existing.targetMonth : '');
  const [error, setError] = useState('');
  const save = (e) => {
    e.preventDefault();
    const t = parseNumber(target);
    const sv = saved === '' ? 0 : parseNumber(saved);
    if (!name.trim() || !t || t <= 0) { setError('Add a name and a target greater than 0.'); return; }
    if (sv == null || sv < 0) { setError("Saved so far can't be negative."); return; }
    if (targetMonth && !/^\d{4}-\d{2}$/.test(targetMonth)) { setError('Pick a target month.'); return; }
    act((st) => S.saveGoal(st, { id, name, target: t, saved: sv, targetMonth: targetMonth || undefined }));
    closeSheet();
    toast(existing ? `Updated ${name.trim()}.` : `Added ${name.trim()}.`);
  };
  const remove = () => {
    if (!window.confirm(`Delete the goal ${existing.name}?`)) return;
    act((st) => S.deleteGoal(st, id));
    closeSheet();
    toast(`Deleted ${existing.name}.`);
  };
  return html`<${Sheet} title=${existing ? `Edit ${existing.name}` : 'Add goal'} onClose=${closeSheet}>
    <form onSubmit=${save}>
      <${Field} label="Name"><input class="input" placeholder="Emergency fund, Trip to Japan…" value=${name} onInput=${(e) => setName(e.currentTarget.value)} /><//>
      <div class="form-row">
        <${Field} label="Target"><${AmountInput} value=${target} onInput=${setTarget} label="Target" /><//>
        <${Field} label="Saved so far"><${AmountInput} value=${saved} onInput=${setSaved} label="Saved so far" /><//>
      </div>
      <${Field} label="Target month (optional)"><input class="input" type="month" value=${targetMonth} onInput=${(e) => setTargetMonth(e.currentTarget.value)} /><//>
      ${error && html`<p class="form-error">${error}</p>`}
      <div class="btn-row">
        ${existing && html`<button class="btn danger" type="button" onClick=${remove}>Delete</button>`}
        <button class="btn primary" type="submit">${existing ? 'Save' : 'Add goal'}</button>
      </div>
    </form>
  <//>`;
}

function GoalsSummary({ s }) {
  const { fmt, state, today } = useApp();
  const need = Math.round(state.goals.map((g) => goalStatus(g, today)).reduce((a, g) => a + g.monthly, 0) * 100) / 100;
  if (!state.goals.length || need <= 0) return null;
  const isCurrent = s.timing === 'current';
  const base = s.hasTx ? s.movedToSavings : s.savingsTarget;
  const diff = Math.round((base - need) * 100) / 100;
  const lead = s.hasTx
    ? `${isCurrent ? 'This month' : `In ${monthName(s.m)}`} you saved ${fmt(base)}`
    : `Your planned savings of ${fmt(base)}`;
  const tail = diff >= 0 ? `${s.hasTx ? ', which covers' : ' covers'} it with ${fmt(diff)} to spare.` : `${s.hasTx ? ', which leaves' : ' leaves'} you ${fmt(-diff)} short.`;
  return html`<p class="summary" style="font-size:20px">
    To hit every deadline you need to set aside <b>${fmt(need)}</b> a month. ${lead}${diff >= 0 ? tail : html`<span class="warn">${tail}</span>`}
  </p>`;
}

export function Goals({ s }) {
  const { state, openSheet } = useApp();
  return html`<div>
    <h1 style="font-size:28px;margin:10px 2px 0">Goals</h1>
    <${GoalsSummary} s=${s} />
    ${!state.goals.length && html`<div class="panel"><p class="muted">Add a goal, such as an emergency fund or a trip, and see how much to put aside each month to reach it on time.</p></div>`}
    ${state.goals.map((g) => html`<${GoalCard} key=${g.id} goal=${g} />`)}
    <button class="btn primary block section-gap" onClick=${() => openSheet(GoalSheet, {})}>Add goal</button>
  </div>`;
}
