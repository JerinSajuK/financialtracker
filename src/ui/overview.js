// Overview tab: income header, summary sentence, health snapshot, monthly budget, income split.
import { html } from '../../vendor/preact-htm.mjs';
import { useApp, Bar, CommitNumber } from './kit.js';
import { BUDGET_LINES, incomeSplit } from '../lib/calc.js';
import { monthName } from '../lib/dates.js';
import { pct, pctExact, plural } from '../lib/format.js';
import * as S from '../lib/store.js';

export function IncomeHeader({ s }) {
  const { fmt, month, today } = useApp();
  const label = month === today.slice(0, 7) ? 'Income this month' : `Income in ${monthName(month)}`;
  const note = s.usingExpected ? 'Expected, nothing logged yet' : `From ${plural(s.incomeTx.length, 'transaction', 'transactions')}`;
  return html`<div class="income-head">
    <div><div class="label">${label}</div><div class="amount">${fmt(s.income)}</div></div>
    <div class="note">${note}</div>
  </div>`;
}

function Summary({ s }) {
  const { fmt } = useApp();
  const M = monthName(s.m);
  const b = (n, warn) => html`<b class=${warn ? 'warn' : ''}>${fmt(n)}</b>`;
  if (!s.hasTx) {
    return html`<p class="summary">
      ${s.timing === 'future' ? `${M} hasn't started yet.` : `Nothing logged for ${M} yet.`}${' '}
      You've budgeted ${b(s.expenseBudgetTotal)} for spending and plan to save ${b(s.savingsTarget)}.
    </p>`;
  }
  const first = s.movedToSavings > 0
    ? html`You've spent ${b(s.spent)} of ${b(s.income)} in ${M} and moved ${b(s.movedToSavings)} to savings.`
    : html`You've spent ${b(s.spent)} of ${b(s.income)} in ${M}.`;
  let second;
  if (s.remaining < 0) second = html`That's ${b(-s.remaining, true)} more than came in.`;
  else if (s.movedToSavings > 0) second = html`${b(s.remaining)} is still in your account.`;
  else second = html`${b(s.remaining)} is left, and nothing has gone to savings yet.`;
  return html`<p class="summary">${first} ${second}</p>`;
}

function Tiles({ s }) {
  const { fmt, state } = useApp();
  const p = state.settings.budgetPercents;
  let usedNote = `of ${fmt(s.expenseBudgetTotal)}`;
  if (s.timing === 'current') usedNote += `, with ${plural(s.daysLeft, 'day', 'days')} left in the month`;
  else if (s.timing === 'past') usedNote += ' for the month';
  else usedNote += ', month not started';
  const months = s.safetyNet == null ? null : Math.max(0, s.safetyNet);
  const safety = months == null ? '—' : html`${months.toFixed(1)}<span class="t-unit"> ${months.toFixed(1) === '1.0' ? 'month' : 'months'}</span>`;
  const tiles = [
    {
      label: s.hasTx ? 'Savings rate' : 'Planned savings rate',
      value: s.hasTx ? pct(s.savingsRate) : pctExact(p.savings),
      note: `Your target is ${pctExact(p.savings)}, or ${fmt(s.savingsTarget)}`,
    },
    { label: 'Budget used', value: pct(s.budgetUsed), note: usedNote, warn: s.budgetUsed > 100 },
    {
      label: 'Over budget',
      value: String(s.overLines.length),
      note: s.overLines.length ? s.overLines.map((l) => l.label).join(', ') : 'Every category is within budget',
      warn: s.overLines.length > 0,
    },
    { label: 'Safety net', value: safety, note: "How long your net worth would cover this month's spending", warn: s.safetyNet != null && s.safetyNet <= 0 },
  ];
  return html`<div class="tiles">${tiles.map((t) => html`
    <div class="tile">
      <div class="t-label">${t.label}</div>
      <div class=${`t-value${t.warn ? ' warn' : ''}`}>${t.value}</div>
      <div class="t-note">${t.note}</div>
    </div>`)}</div>`;
}

function BudgetRow({ line, s }) {
  const { fmt, state, act } = useApp();
  const spent = s.spentByLine[line.key];
  const budget = s.budget[line.key];
  const over = spent > budget + 0.004;
  return html`<div class="row budget-row">
    <div class="row-main">
      <span class="swatch" style=${`background:${line.color}`}></span>
      <span class="grow name">${line.label}</span>
      <span class="pct-input">
        <${CommitNumber} value=${state.settings.budgetPercents[line.key]} min=${0} max=${100} label=${`${line.label}, percent of income`}
          onCommit=${(n) => act((st) => S.setPercent(st, line.key, n))} suffix=${html`<span>% of income</span>`} />
      </span>
    </div>
    <div class="figures"><span>Budget <b>${fmt(budget)}</b></span><span>Spent <b>${fmt(spent)}</b></span></div>
    <${Bar} value=${spent} max=${budget} over=${over} color=${line.color} />
    <div class=${`status ${over ? 'warn' : 'muted'}`}>${over ? `${fmt(spent - budget)} over budget` : `${fmt(budget - spent)} left`}</div>
  </div>`;
}

function SavingsRow({ s }) {
  const { fmt, state, act } = useApp();
  const p = state.settings.budgetPercents.savings;
  const target = s.savingsTarget;
  const moved = s.movedToSavings;
  let status;
  let warn = false;
  if (s.timing === 'future' && !s.hasTx) status = `Target of ${pctExact(p)} of income`;
  else if (moved >= target && target > 0) status = moved > target ? `${fmt(moved - target)} above target` : 'Target met';
  else if (s.timing === 'past') { status = `${fmt(target - moved)} short of target`; warn = true; }
  else status = `${fmt(Math.max(0, target - moved))} to go`;
  return html`<div class="row budget-row">
    <div class="row-main">
      <span class="swatch" style="background:var(--savings)"></span>
      <span class="grow name">Savings</span>
      <span class="pct-input">
        <${CommitNumber} value=${p} min=${0} max=${100} label="Savings, percent of income"
          onCommit=${(n) => act((st) => S.setPercent(st, 'savings', n))} suffix=${html`<span>% of income</span>`} />
      </span>
    </div>
    <div class="figures"><span>Target <b>${fmt(target)}</b></span><span>${s.timing === 'past' ? 'Moved to savings' : 'Moved so far'} <b>${fmt(moved)}</b></span></div>
    <${Bar} value=${moved} max=${target} color="var(--savings)" />
    <div class=${`status ${warn ? 'warn' : 'muted'}`}>${status}</div>
  </div>`;
}

function Budget({ s }) {
  const { fmt, state, act } = useApp();
  let note;
  let warn = false;
  if (Math.abs(s.percentTotal - 100) < 0.005) note = 'Your percentages add up to 100% of income.';
  else if (s.percentTotal < 100) note = `Your percentages add up to ${pctExact(s.percentTotal)}, so ${pctExact(s.unassignedPercent)} of income (${fmt((s.income * s.unassignedPercent) / 100)}) isn't assigned yet.`;
  else { note = `Your percentages add up to ${pctExact(s.percentTotal)}, which is ${pctExact(s.percentTotal - 100)} more than your income.`; warn = true; }
  return html`<section class="panel">
    <div class="panel-head"><h2>Monthly budget</h2></div>
    <label class="field">
      <span>Expected monthly income</span>
      <${CommitNumber} className="input" value=${state.settings.expectedMonthlyIncome} min=${0} label="Expected monthly income"
        onCommit=${(n) => act((st) => S.setSettings(st, { expectedMonthlyIncome: n }))} />
      <span class="form-hint" style="display:block">Used for any month with no income logged.${s.usingExpected ? ` ${monthName(s.m)} is using it now.` : ''}</span>
    </label>
    <div class="rows section-gap">
      ${BUDGET_LINES.map((l) => html`<${BudgetRow} key=${l.key} line=${l} s=${s} />`)}
      <${SavingsRow} s=${s} />
    </div>
    <div class="callout" style="margin-top:8px">
      <p>Spent <strong>${fmt(s.spent)}</strong> of ${fmt(s.expenseBudgetTotal)} budgeted.</p>
      <p class=${warn ? 'warn' : ''} style="margin-top:4px">${note}</p>
    </div>
    <p class="panel-note">Percentages apply to every month.</p>
  </section>`;
}

function IncomeSplit({ s }) {
  const { fmt } = useApp();
  const { segs, beyondIncome } = incomeSplit(s);
  const shown = segs.filter((x) => x.amount > 0);
  return html`<section class="panel">
    <h2>Where ${monthName(s.m)}'s income went</h2>
    ${shown.length === 0
      ? html`<p class="empty">Nothing has gone out yet. Spending and savings will show here.</p>`
      : html`
        <div class="stack" role="img" aria-label="Income split">${shown.map((x) => html`<i style=${`width:${(x.width * 100).toFixed(2)}%;background:${x.color}`}></i>`)}</div>
        <div class="legend rows">
          ${segs.map((x) => html`<div class="row">
            <span class="swatch" style=${`background:${x.color}`}></span>
            <span class="grow">${x.label}</span>
            <span class="strong">${fmt(x.amount)}</span>
            <span class="muted small" style="width:44px;text-align:right">${pct(x.share)}</span>
          </div>`)}
          ${beyondIncome > 0 && html`<div class="row warn"><span class="swatch" style="background:var(--warn-bar)"></span><span class="grow">Spent beyond income</span><span class="strong">${fmt(beyondIncome)}</span><span style="width:44px"></span></div>`}
        </div>`}
  </section>`;
}

export function Overview({ s }) {
  return html`<div>
    <${IncomeHeader} s=${s} />
    <${Summary} s=${s} />
    <${Tiles} s=${s} />
    <${Budget} s=${s} />
    <${IncomeSplit} s=${s} />
  </div>`;
}
