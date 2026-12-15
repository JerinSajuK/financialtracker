// Shared UI pieces: context, icons, charts, sheets and inputs.
import { html, createContext, useContext, useState, useEffect, useRef } from '../../vendor/preact-htm.mjs';
import { SLICE_PALETTE } from '../lib/calc.js';

export const AppCtx = createContext(null);
export const useApp = () => useContext(AppCtx);

/* Icons (24×24, stroke) */
const svg = (d, extra = '') => html`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" ...${extra ? { class: extra } : {}}>${d}</svg>`;
export const Icon = {
  overview: () => svg(html`<path d="M4 13h4v7H4zM10 8h4v12h-4zM16 4h4v16h-4z"/>`),
  spending: () => svg(html`<path d="M5 6h14M5 12h14M5 18h9"/>`),
  wealth: () => svg(html`<path d="M12 3a9 9 0 1 0 9 9h-9z"/><path d="M15 3.5A9 9 0 0 1 20.5 9H15z"/>`),
  goals: () => svg(html`<path d="M5 21V4"/><path d="M5 4h12l-2.5 4L17 12H5"/>`),
  plus: () => svg(html`<path d="M12 5v14M5 12h14"/>`),
  left: () => svg(html`<path d="M15 5l-7 7 7 7"/>`),
  right: () => svg(html`<path d="M9 5l7 7-7 7"/>`),
  down: () => svg(html`<path d="M7 10l5 5 5-5"/>`),
  gear: () => svg(html`<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>`),
  close: () => svg(html`<path d="M6 6l12 12M18 6L6 18"/>`),
  trash: () => svg(html`<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>`),
  upload: () => svg(html`<path d="M12 16V4M7 9l5-5 5 5M5 20h14"/>`),
  share: () => svg(html`<path d="M12 3v12M7 8l5-5 5 5M5 13v7h14v-7"/>`),
};

/* Progress bar */
export function Bar({ value, max, over, color, thin }) {
  const w = max > 0 ? Math.max(0, Math.min(1, value / max)) : value > 0 ? 1 : 0;
  return html`<div class=${`bar${over ? ' over' : ''}${thin ? ' thin' : ''}`} role="presentation"><i style=${`width:${(w * 100).toFixed(2)}%;${color ? `background:${color}` : ''}`}></i></div>`;
}

/* Donut with centre label. slices: [{ value, color, label }] */
export function Donut({ slices, size = 168, thickness = 22, value, label }) {
  const r = (size - thickness) / 2;
  const c = 2 * Math.PI * r;
  const total = slices.reduce((a, s) => a + Math.max(0, s.value), 0);
  let offset = 0;
  const arcs = total > 0 ? slices.filter((s) => s.value > 0).map((s) => {
    const len = (s.value / total) * c;
    const gap = slices.filter((x) => x.value > 0).length > 1 ? Math.min(2, len / 3) : 0;
    const el = html`<circle r=${r} cx=${size / 2} cy=${size / 2} fill="none" stroke=${s.color} stroke-width=${thickness}
      stroke-dasharray=${`${Math.max(0, len - gap)} ${c}`} stroke-dashoffset=${-offset} />`;
    offset += len;
    return el;
  }) : [];
  return html`<div class="donut-wrap">
    <svg width=${size} height=${size} viewBox=${`0 0 ${size} ${size}`} style="transform:rotate(-90deg)" aria-hidden="true">
      <circle r=${r} cx=${size / 2} cy=${size / 2} fill="none" stroke="var(--track)" stroke-width=${thickness} />
      ${arcs}
    </svg>
    <div class="donut-center"><div><div class="v">${value}</div><div class="l">${label}</div></div></div>
  </div>`;
}
// Palette values live in styles.css (--s1…--s8) so dark mode can brighten them.
export const sliceColor = (i) => `var(--s${(i % SLICE_PALETTE.length) + 1})`;

/* Bottom sheet */
export function Sheet({ title, onClose, children, full, footer }) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = ''; };
  }, []);
  return html`
    <div class="scrim" onClick=${onClose}></div>
    <section class=${`sheet${full ? ' full' : ''}`} role="dialog" aria-modal="true" aria-label=${title}>
      <div class="grabber"></div>
      <div class="sheet-head"><h2>${title}</h2><button class="icon-btn" onClick=${onClose} aria-label="Close">${Icon.close()}</button></div>
      <div class="sheet-body">${children}</div>
      ${footer && html`<div class="sheet-foot">${footer}</div>`}
    </section>`;
}

/* Amount input: number keypad, optional ± toggle (the iPhone decimal pad has no minus key). */
export function parseNumber(text) {
  const s = String(text ?? '').replace(/[,\s]/g, '').replace('−', '-');
  if (!s || s === '-' || s === '.') return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export function AmountInput({ value, onInput, allowNegative, placeholder = '0', id, autoFocus, label }) {
  const negative = String(value).startsWith('-');
  const flip = () => {
    const v = String(value || '');
    onInput(negative ? v.slice(1) : `-${v}`);
  };
  const ref = useRef();
  useEffect(() => { if (autoFocus && ref.current) ref.current.focus(); }, []);
  return html`<div class="amount-wrap">
    ${allowNegative && html`<button type="button" class="sign-btn" aria-pressed=${negative} aria-label=${negative ? 'Negative amount, tap to make positive' : 'Make negative'} onClick=${flip}>${negative ? '−' : '+'}</button>`}
    <input ref=${ref} id=${id} class="input" inputmode="decimal" autocomplete="off" placeholder=${placeholder} aria-label=${label}
      value=${negative ? String(value).slice(1) : value}
      onInput=${(e) => onInput((negative ? '-' : '') + e.currentTarget.value.replace(/[^\d.,]/g, ''))} />
  </div>`;
}

// A number field that edits locally and commits on blur or Enter (for budget % and expected income).
export function CommitNumber({ value, onCommit, min, max, className = 'input sm', label, suffix }) {
  const [text, setText] = useState(String(value));
  const focused = useRef(false);
  useEffect(() => { if (!focused.current) setText(String(value)); }, [value]);
  const commit = () => {
    focused.current = false;
    let n = parseNumber(text);
    if (n == null) { setText(String(value)); return; }
    if (min != null) n = Math.max(min, n);
    if (max != null) n = Math.min(max, n);
    n = Math.round(n * 100) / 100;
    setText(String(n));
    if (n !== value) onCommit(n);
  };
  return html`<input class=${className} inputmode="decimal" aria-label=${label} value=${text}
    onFocus=${(e) => { focused.current = true; e.currentTarget.select(); }}
    onInput=${(e) => setText(e.currentTarget.value)} onBlur=${commit}
    onKeyDown=${(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} />${suffix}`;
}

export function Field({ label, children, hint }) {
  return html`<label class="field"><span>${label}</span>${children}${hint && html`<span class="form-hint" style="display:block">${hint}</span>`}</label>`;
}
