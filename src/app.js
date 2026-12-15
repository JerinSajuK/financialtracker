// App shell: loads state from the device, holds the selected month and tab, and renders the screens.
import { html, render, useState, useEffect, useRef, useMemo } from '../vendor/preact-htm.mjs';
import { AppCtx, Icon } from './ui/kit.js';
import { Overview } from './ui/overview.js';
import { Spending } from './ui/spending.js';
import { Wealth } from './ui/wealth.js';
import { Goals } from './ui/goals.js';
import { AddSheet } from './ui/add.js';
import { SettingsSheet } from './ui/settings.js';
import { initialState, monthStats } from './lib/calc.js';
import { addMonths, monthLabel, monthOf, todayISO } from './lib/dates.js';
import { money } from './lib/format.js';
import { loadState, saveState, loadKey, saveKey, requestPersistence } from './lib/db.js';

const TABS = [
  { id: 'overview', label: 'Overview', icon: Icon.overview },
  { id: 'spending', label: 'Spending', icon: Icon.spending },
  { id: 'add' },
  { id: 'wealth', label: 'Wealth', icon: Icon.wealth },
  { id: 'goals', label: 'Goals', icon: Icon.goals },
];

function MonthBar({ month, setMonth, today, openSettings }) {
  const current = monthOf(today);
  return html`<header class="topbar">
    <span style="width:44px"></span>
    <div class="month">
      <button class="icon-btn" aria-label="Previous month" onClick=${() => setMonth(addMonths(month, -1))}>${Icon.left()}</button>
      <div class="month-label">
        <span class="name">${monthLabel(month)}${Icon.down()}</span>
        ${month !== current && html`<span class="sub">${month < current ? 'Past month' : 'Future month'}</span>`}
        <input type="month" aria-label="Pick a month" value=${month} onChange=${(e) => { if (/^\d{4}-\d{2}$/.test(e.currentTarget.value)) setMonth(e.currentTarget.value); }} />
      </div>
      <button class="icon-btn" aria-label="Next month" onClick=${() => setMonth(addMonths(month, 1))}>${Icon.right()}</button>
    </div>
    <button class="icon-btn" aria-label="Settings" onClick=${openSettings}>${Icon.gear()}</button>
  </header>`;
}

function App() {
  const [state, setState] = useState(null);
  const [meta, setMetaState] = useState({});
  const [persisted, setPersisted] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [today, setToday] = useState(todayISO());
  const [month, setMonthRaw] = useState(monthOf(todayISO()));
  const [tab, setTab] = useState('overview');
  const [sheet, setSheet] = useState(null);
  const [toastMsg, setToastMsg] = useState(null);
  const stateRef = useRef(null);
  const toastTimer = useRef();

  useEffect(() => {
    (async () => {
      try {
        const saved = await loadState();
        const st = saved || initialState();
        if (!saved) await saveState(st);
        stateRef.current = st;
        setState(st);
        setMetaState((await loadKey('meta')) || {});
      } catch (e) {
        setLoadError(`Your data couldn't be opened on this device (${e.message || e}). Private browsing can block storage.`);
      }
      setPersisted(await requestPersistence());
    })();
    // Keep "today" right if the app stays open past midnight.
    const tick = setInterval(() => setToday(todayISO()), 60000);
    return () => clearInterval(tick);
  }, []);

  const toast = (text, action) => {
    clearTimeout(toastTimer.current);
    setToastMsg({ text, action, id: Date.now() });
    toastTimer.current = setTimeout(() => setToastMsg(null), action ? 6000 : 3500);
  };

  const commit = (next) => {
    stateRef.current = next;
    setState(next);
    saveState(next).catch(() => toast("Couldn't save that change on this device. Try again, or back up your data."));
  };
  const act = (fn) => commit(fn(stateRef.current));
  const setMonth = (m) => { setMonthRaw(m); window.scrollTo({ top: 0 }); };

  const ctx = useMemo(() => state && {
    state, act, today, month, setMonth, toast, meta, persisted,
    replaceState: commit,
    setMeta: (patch) => { const next = { ...meta, ...patch }; setMetaState(next); saveKey('meta', next); },
    fmt: (n) => money(n, state.settings.currency),
    openSheet: (C, props = {}) => setSheet({ C, props, key: Date.now() }),
    closeSheet: () => setSheet(null),
  }, [state, today, month, meta, persisted]);

  if (loadError) return html`<div class="loading"><p class="callout warn" style="margin:16px">${loadError}</p></div>`;
  if (!state) return html`<div class="loading"><div><div class="spinner"></div>Opening…</div></div>`;

  const s = monthStats(state, month, today);
  const View = { overview: Overview, spending: Spending, wealth: Wealth, goals: Goals }[tab];

  return html`<${AppCtx.Provider} value=${ctx}>
    <div class="app">
      <${MonthBar} month=${month} setMonth=${setMonth} today=${today} openSettings=${() => ctx.openSheet(SettingsSheet)} />
      ${month !== monthOf(today) && html`<div style="text-align:center;margin-top:-4px"><button class="today-chip" onClick=${() => setMonth(monthOf(today))}>Back to this month</button></div>`}
      <main class="content"><${View} s=${s} /></main>
    </div>
    <footer class="tabbar"><nav aria-label="Sections">
      ${TABS.map((t) => (t.id === 'add'
        ? html`<div class="tab-add"><button aria-label="Add a transaction or import a statement" onClick=${() => ctx.openSheet(AddSheet)}>${Icon.plus()}</button></div>`
        : html`<button class="tab" aria-current=${tab === t.id ? 'page' : undefined} onClick=${() => { setTab(t.id); window.scrollTo({ top: 0 }); }}>${t.icon()}<span>${t.label}</span></button>`))}
    </nav></footer>
    ${sheet && html`<${sheet.C} key=${sheet.key} ...${sheet.props} />`}
    ${toastMsg && html`<div class="toast" role="status" key=${toastMsg.id}>
      <span class="grow">${toastMsg.text}</span>
      ${toastMsg.action && html`<button onClick=${() => { toastMsg.action.fn(); setToastMsg(null); }}>${toastMsg.action.label}</button>`}
    </div>`}
  <//>`;
}

render(html`<${App} />`, document.getElementById('app'));

if ('serviceWorker' in navigator && window.isSecureContext) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
