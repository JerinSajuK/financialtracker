// Statement parsing and categorisation (spec §8). Pure functions, no DOM, no libraries.
// File reading (SheetJS, pdf.js) lives in importers.js and feeds plain rows/text items in here.
import { isoFromParts, daysInMonth } from './dates.js';
import { r2 } from './format.js';

/* ───────────────────────── Dates (§8.1) ───────────────────────── */

const MONTH_NAMES = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];

function monthFromName(name) {
  const n = name.toLowerCase();
  const i = MONTH_NAMES.findIndex((full) => full.startsWith(n.slice(0, 3)) && full.startsWith(n));
  return i < 0 ? 0 : i + 1;
}

function makeDate(y, m, d) {
  if (y < 100) y += 2000;
  if (y < 1990 || y > 2100 || m < 1 || m > 12 || d < 1) return null;
  if (d > daysInMonth(`${y}-${String(m).padStart(2, '0')}`)) return null;
  return isoFromParts(y, m, d);
}

const RE_YMD = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?!\d)/;
const RE_DMY = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})(?!\d)/;
const RE_D_MON_Y = /^(\d{1,2})[\s\-/.]?([a-z]{3,9})\.?[\s\-/.,]*(\d{4}|\d{2})(?!\d)/i;
const RE_MON_D_Y = /^([a-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})(?!\d)/i;

// Finds a date at the start of a string. Returns { iso, length } or null.
export function matchDate(str) {
  const s = String(str);
  let m;
  if ((m = RE_YMD.exec(s))) {
    const iso = makeDate(+m[1], +m[2], +m[3]);
    return iso && { iso, length: m[0].length };
  }
  if ((m = RE_DMY.exec(s))) {
    let d = +m[1];
    let mo = +m[2];
    if (mo > 12 && d <= 12) [d, mo] = [mo, d];
    const iso = makeDate(+m[3], mo, d);
    return iso && { iso, length: m[0].length };
  }
  if ((m = RE_D_MON_Y.exec(s))) {
    const mo = monthFromName(m[2]);
    const iso = mo && makeDate(+m[3], mo, +m[1]);
    return iso ? { iso, length: m[0].length } : null;
  }
  if ((m = RE_MON_D_Y.exec(s))) {
    const mo = monthFromName(m[1]);
    const iso = mo && makeDate(+m[3], mo, +m[2]);
    return iso ? { iso, length: m[0].length } : null;
  }
  return null;
}

export function excelSerialToISO(n, date1904 = false) {
  const days = Math.floor(n) + (date1904 ? 1462 : 0);
  const d = new Date(Date.UTC(1899, 11, 30) + days * 86400000);
  return makeDate(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
}

export function parseDate(v) {
  if (v == null || v === '') return null;
  if (v instanceof Date) {
    if (Number.isNaN(v.getTime())) return null;
    // Spreadsheet libraries sometimes land a few seconds before midnight; round those up.
    const d = v.getHours() === 23 && v.getMinutes() >= 59 ? new Date(v.getTime() + 60000) : v;
    return makeDate(d.getFullYear(), d.getMonth() + 1, d.getDate());
  }
  if (typeof v === 'number') {
    return v >= 20000 && v <= 80000 ? excelSerialToISO(v) : null;
  }
  const s = String(v).trim();
  if (/^\d{5}(\.\d+)?$/.test(s)) return parseDate(Number(s));
  const m = matchDate(s);
  return m ? m.iso : null;
}

/* ───────────────────────── Amounts (§8.2) ───────────────────────── */

// Returns { value, mark } where mark is 'CR', 'DR' or null. Returns null for non-amounts.
export function parseAmount(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? { value: v, mark: null } : null;
  if (v == null) return null;
  let s = String(v).trim().toUpperCase();
  if (!s) return null;
  let mark = null;
  const mm = /^(.*?[\d)\-\s])(CR|DR)\.?$/.exec(s);
  if (mm) { s = mm[1]; mark = mm[2]; }
  s = s.replace(/AED|DHS|DH|USD/g, '').replace(/[,\s ]/g, '');
  let neg = false;
  if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); }
  if (/^[-−]/.test(s)) { neg = true; s = s.slice(1); }
  if (/-$/.test(s)) { neg = true; s = s.slice(0, -1); }
  if (s.startsWith('+')) s = s.slice(1);
  if (!/^(\d+\.?\d*|\.\d+)$/.test(s)) return null;
  const n = Number(s);
  return { value: neg ? -n : n, mark };
}

/* ───────────────────────── CSV ───────────────────────── */

export function parseCSV(text) {
  const src = text.replace(/^﻿/, '');
  const firstLine = src.split(/\r?\n/).find((l) => l.trim()) || '';
  const delim = [',', ';', '\t'].map((d) => [d, firstLine.split(d).length]).sort((a, b) => b[1] - a[1])[0][0];
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') { cell += '"'; i++; } else quoted = false;
      } else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === delim) { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.map((r) => r.map((c) => c.trim()));
}

/* ───────────────────────── Spreadsheets (§8.3) ───────────────────────── */

const norm = (c) => (c == null ? '' : String(c)).trim().toLowerCase();
const text = (c) => (c == null ? '' : String(c)).replace(/\s+/g, ' ').trim();

function findHeaderRow(rows) {
  for (let i = 0; i < Math.min(40, rows.length); i++) {
    const cells = (rows[i] || []).map(norm);
    if (cells.some((c) => /date/.test(c)) && cells.some((c) => /debit|withdraw|amount|money out|paid out|\bdr\b/.test(c))) return i;
  }
  return -1;
}

export function pickColumns(header) {
  const cells = header.map(norm);
  const cols = { date: -1, desc: -1, debit: -1, credit: -1, amount: -1, type: -1 };
  const used = new Set();
  const take = (key, test) => {
    for (let i = 0; i < cells.length; i++) {
      if (!used.has(i) && cells[i] && test(cells[i])) { cols[key] = i; used.add(i); return; }
    }
  };
  take('type', (c) => /^type$|dr\/cr|cr\/dr|debit\/credit/.test(c));
  take('date', (c) => /^(transaction|txn|trans|posting|post|booking)?\.? ?date/.test(c) && !/value date/.test(c));
  take('debit', (c) => /debit|withdraw|money out|paid out|^dr$|dr amount/.test(c));
  take('credit', (c) => /credit|deposit|money in|paid in|^cr$|cr amount/.test(c) && !/card/.test(c));
  take('amount', (c) => /amount/.test(c) && !/balance|debit|credit/.test(c));
  take('desc', (c) => /description|narration|details|particulars|remarks|merchant|payee|transaction$|beneficiary/.test(c));
  return cols;
}

const isDateCell = (c) => (c instanceof Date || typeof c === 'string') && !!parseDate(c);
const isNumberCell = (c) => typeof c === 'number' || (typeof c === 'string' && /\d/.test(c) && !!parseAmount(c));

function mostTextColumn(rows, width, skip) {
  let best = -1;
  let bestScore = 0;
  for (let c = 0; c < width; c++) {
    if (skip.includes(c)) continue;
    let score = 0;
    for (const r of rows) {
      const v = r[c];
      if (typeof v === 'string' && /[a-z]/i.test(v) && !parseDate(v)) score += v.length;
    }
    if (score > bestScore) { bestScore = score; best = c; }
  }
  return best;
}

function inferColumns(rows) {
  const sample = rows.slice(0, 300);
  const width = Math.max(0, ...sample.map((r) => r.length));
  const cols = { date: -1, desc: -1, debit: -1, credit: -1, amount: -1, type: -1 };
  let best = 0;
  for (let c = 0; c < width; c++) {
    const n = sample.filter((r) => isDateCell(r[c])).length;
    if (n > best) { best = n; cols.date = c; }
  }
  if (cols.date < 0) {
    for (let c = 0; c < width; c++) {
      const n = sample.filter((r) => typeof r[c] === 'number' && parseDate(r[c])).length;
      if (n > best) { best = n; cols.date = c; }
    }
  }
  if (cols.date < 0) return cols;
  const dated = sample.filter((r) => parseDate(r[cols.date]));
  cols.desc = mostTextColumn(dated, width, [cols.date]);
  for (let c = 0; c < width; c++) {
    if (c === cols.date || c === cols.desc) continue;
    const n = dated.filter((r) => isNumberCell(r[c])).length;
    if (dated.length && n / dated.length > 0.3) { cols.amount = c; break; }
  }
  return cols;
}

function extractRows(rows, cols) {
  const out = [];
  const hasNegatives = cols.amount >= 0 && rows.some((r) => {
    const a = parseAmount(r[cols.amount]);
    return a && a.value < 0;
  });
  for (const r of rows) {
    const date = parseDate(r[cols.date]);
    if (!date) continue;
    let amount = 0;
    let isCredit = false;
    const deb = cols.debit >= 0 ? parseAmount(r[cols.debit]) : null;
    const cre = cols.credit >= 0 ? parseAmount(r[cols.credit]) : null;
    if (deb && deb.value !== 0) {
      amount = Math.abs(deb.value);
    } else if (cre && cre.value !== 0) {
      amount = Math.abs(cre.value);
      isCredit = true;
    } else if (cols.amount >= 0) {
      const a = parseAmount(r[cols.amount]);
      if (a && a.value !== 0) {
        amount = Math.abs(a.value);
        const type = cols.type >= 0 ? norm(r[cols.type]) : '';
        if (a.mark) isCredit = a.mark === 'CR';
        else if (type && (/^c/.test(type) || /credit/.test(type))) isCredit = true;
        else if (type && (/^d/.test(type) || /debit/.test(type))) isCredit = false;
        else isCredit = hasNegatives && a.value > 0;
      }
    }
    if (!amount) continue;
    out.push({ date, description: cols.desc >= 0 ? text(r[cols.desc]) : '', amount: r2(amount), isCredit });
  }
  return out;
}

// rows: array of arrays of cell values (string | number | Date). Returns raw transactions.
export function parseSheetRows(rows) {
  const clean = rows.filter((r) => Array.isArray(r) && r.some((c) => c !== '' && c != null));
  const h = findHeaderRow(clean);
  if (h >= 0) {
    const cols = pickColumns(clean[h]);
    const body = clean.slice(h + 1);
    if (cols.date >= 0) {
      if (cols.desc < 0) {
        const width = Math.max(0, ...body.map((r) => r.length));
        cols.desc = mostTextColumn(body, width, Object.values(cols).filter((c) => c >= 0));
      }
      const res = extractRows(body, cols);
      if (res.length) return res;
    }
  }
  const cols = inferColumns(clean);
  if (cols.date < 0 || cols.amount < 0) return [];
  return extractRows(clean, cols);
}

// Use the first sheet that yields transactions.
export function parseWorkbookSheets(sheets) {
  for (const rows of sheets) {
    const res = parseSheetRows(rows);
    if (res.length) return res;
  }
  return [];
}

/* ───────────────────────── PDFs (§8.4) ───────────────────────── */

export const AMOUNT_TOKEN = /^\(?-?(AED\s?)?\d{1,3}(,\d{3})*\.\d{2}\)?(\s?(CR|DR))?-?$/i;

// Splits text items into word tokens, estimating each token's x from its character offset.
function tokenize(items) {
  const tokens = [];
  for (const it of items) {
    const str = it.str;
    const re = /\S+/g;
    let m;
    while ((m = re.exec(str))) {
      const len = str.length || 1;
      tokens.push({ text: m[0], x: it.x + (it.w * m.index) / len, w: (it.w * m[0].length) / len });
    }
  }
  // Glue "AED" onto a following number and "CR"/"DR" onto a preceding amount.
  const out = [];
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    const next = tokens[i + 1];
    if (/^AED$/i.test(t.text) && next && AMOUNT_TOKEN.test(next.text)) {
      out.push({ text: `${t.text} ${next.text}`, x: next.x, w: next.w });
      i++;
      continue;
    }
    const prev = out[out.length - 1];
    if (/^(CR|DR)\.?$/i.test(t.text) && prev && AMOUNT_TOKEN.test(prev.text) && !/(CR|DR)$/i.test(prev.text)) {
      prev.text = `${prev.text} ${t.text.replace('.', '')}`;
      continue;
    }
    out.push({ ...t });
  }
  return out;
}

// pages: array of arrays of { str, x, y, w }. Returns lines top to bottom, page by page.
export function groupLines(pages, tolerance = 3) {
  const lines = [];
  for (const items of pages) {
    const sorted = items.filter((i) => i.str && i.str.trim()).sort((a, b) => b.y - a.y || a.x - b.x);
    const pageLines = [];
    for (const it of sorted) {
      const last = pageLines[pageLines.length - 1];
      if (last && Math.abs(last.y - it.y) <= tolerance) last.items.push(it);
      else pageLines.push({ y: it.y, items: [it] });
    }
    for (const l of pageLines) {
      l.items.sort((a, b) => a.x - b.x);
      l.text = l.items.map((i) => i.str.trim()).filter(Boolean).join(' ').replace(/\s+/g, ' ');
      l.tokens = tokenize(l.items);
      lines.push(l);
    }
  }
  return lines;
}

function headerColumns(line) {
  const lower = line.text.toLowerCase();
  if (!(lower.includes('date') && /debit|withdraw|amount|money out/.test(lower) && line.items.length >= 3)) return null;
  const cols = {};
  const items = line.items;
  let prevKind = null;
  let prevEnd = -Infinity;
  for (let i = 0; i < items.length; i++) {
    const t = items[i].str.trim().toLowerCase();
    const pair = i + 1 < items.length ? `${t} ${items[i + 1].str.trim().toLowerCase()}` : '';
    const center = items[i].x + items[i].w / 2;
    let kind = null;
    let c = center;
    if (/^(money out|paid out)$/.test(pair)) { kind = 'debit'; c = (items[i].x + items[i + 1].x + items[i + 1].w) / 2; i++; }
    else if (/^(money in|paid in)$/.test(pair)) { kind = 'credit'; c = (items[i].x + items[i + 1].x + items[i + 1].w) / 2; i++; }
    else if (/debit|withdraw|money out|paid out/.test(t)) kind = 'debit';
    else if (/credit|deposit|money in|paid in/.test(t)) kind = 'credit';
    else if (/balance/.test(t)) kind = 'balance';
    else if (/amount/.test(t)) {
      // "Debit" + "Amount" split into two items belongs to the debit column.
      const glued = (prevKind === 'debit' || prevKind === 'credit') && items[i].x - prevEnd < 15;
      if (!glued) kind = 'amount';
    }
    if (kind && cols[kind] == null) cols[kind] = c;
    prevKind = kind || (/amount/.test(t) ? prevKind : null);
    prevEnd = items[i].x + items[i].w;
  }
  return Object.keys(cols).length ? cols : null;
}

const NOT_CONTINUATION = /page \d|balance|statement|total/i;
const BALANCE_LINE = /opening balance|closing balance|brought forward|carried forward|balance b\/f|balance c\/f|\bb\/f\b|\bc\/f\b/i;

function stripLeadingDates(s) {
  let out = s.trim();
  for (let m = matchDate(out); m; m = matchDate(out)) out = out.slice(m.length).trim();
  return out;
}

const signed = (a) => (a.mark === 'DR' ? -Math.abs(a.value) : a.value);

export function parsePdfLines(lines) {
  const out = [];
  let cols = null;
  let prevBalance = null;
  let last = null;
  let continuation = 0;

  for (const line of lines) {
    const header = headerColumns(line);
    if (header) { cols = header; last = null; continue; }

    const date = matchDate(line.text);
    const amountTokens = line.tokens.filter((t) => AMOUNT_TOKEN.test(t.text));

    if (!date && !amountTokens.length) {
      if (last && continuation < 2 && line.text.length < 80 && !NOT_CONTINUATION.test(line.text)) {
        last.description = `${last.description} ${line.text}`.trim();
        continuation++;
      } else last = null;
      continue;
    }

    const vals = amountTokens.map((t) => ({ ...parseAmount(t.text), cx: t.x + t.w / 2 }));
    let txn = null;
    let isCredit = false;
    let balance = null;

    if (cols) {
      let amountCol = null;
      const keys = Object.keys(cols);
      for (const v of vals) {
        const nearest = keys.reduce((a, k) => (Math.abs(cols[k] - v.cx) < Math.abs(cols[a] - v.cx) ? k : a), keys[0]);
        if (nearest === 'debit' && txn == null) { txn = v; isCredit = false; }
        else if (nearest === 'credit' && txn == null) { txn = v; isCredit = true; }
        else if (nearest === 'balance') balance = signed(v);
        else if (nearest === 'amount') amountCol = v;
      }
      if (txn == null && amountCol) {
        txn = amountCol;
        if (amountCol.mark) isCredit = amountCol.mark === 'CR';
        else if (cols.debit == null && balance != null && prevBalance != null) isCredit = balance > prevBalance;
        else isCredit = false;
      }
    } else if (vals.length >= 2) {
      const bal = vals[vals.length - 1];
      txn = vals[vals.length - 2];
      balance = signed(bal);
      isCredit = txn.mark === 'CR' || (prevBalance != null && balance > prevBalance);
    } else if (vals.length === 1) {
      txn = vals[0];
      isCredit = txn.mark === 'CR';
    }

    const description = stripLeadingDates(line.tokens.filter((t) => !AMOUNT_TOKEN.test(t.text)).map((t) => t.text).join(' '));

    if (!date || BALANCE_LINE.test(line.text)) {
      // Opening balances and similar: remember the balance, don't log a transaction.
      if (balance == null && BALANCE_LINE.test(line.text) && vals.length) balance = signed(vals[vals.length - 1]);
      if (balance != null) prevBalance = balance;
      last = null;
      continue;
    }
    if (balance != null) prevBalance = balance;
    if (!txn || !txn.value) { last = null; continue; }

    last = { date: date.iso, description, amount: r2(Math.abs(txn.value)), isCredit };
    continuation = 0;
    out.push(last);
  }
  return out;
}

export function parsePdfPages(pages) {
  return parsePdfLines(groupLines(pages));
}

/* ───────────────────────── Categorisation (§8.6) ───────────────────────── */

const RULES = [
  ['Rent', /\brent\b|ejari|real estate|properties|property management|landlord|tenancy/],
  ['Transfer', /transfer|\btrf\b|\bift\b|own account|card payment|credit card pay|cc payment|\bpayment to\b|remittance|exchange house|standing order/],
  ['Income', /salary|\bsal\b|payroll|refund|reversal|cashback|interest credit|inward|deposit/],
  ['Bills & utilities', /\bdewa\b|\bsewa\b|\baddc\b|\bfewa\b|etisalat|(^|\s)e&(\s|$)|\bdu\b|empower|district cooling|internet|mobile bill|insurance/],
  ['Groceries', /carrefour|lulu|spinneys|union coop|waitrose|choithrams|west zone|grandiose|al maya|nesto|viva supermarket|kibsons|grocery|supermarket|hypermarket|minimart|baqala|mini mart|noon minutes|instashop/],
  ['Transport', /careem|uber|\brta\b|\bnol\b|salik|enoc|adnoc|emarat|eppco|petrol|fuel|parking|taxi|metro card|hala|yango|zoomcar|valet/],
  ['Cafés', /starbucks|costa|tim hortons|caribou|%arabica|arabica|cafe|café|coffee|karak|chai|espresso|roastery|dunkin|nespresso|bakery|\bbrew/],
  ['Dining out', /talabat|deliveroo|zomato|noon food|careem food|restaurant|grill|kitchen|mcdonald|\bkfc\b|burger|pizza|shawarma|biryani|sushi|diner|bistro|eatery|dine|food/],
  ['Salon & grooming', /salon|barber|barbershop|spa\b|grooming|nail|beauty|hair/],
  ['Entertainment', /cinema|vox|reel|novo|bowling|theme park|dubai parks|img worlds|ticket|platinumlist|concert|arcade|game|playstation|steam/],
  ['Subscriptions', /netflix|spotify|anghami|shahid|osn|apple\.com|itunes|icloud|google|youtube|amazon prime|prime video|disney|chatgpt|openai|anthropic|subscription|membership/],
  ['Health & fitness', /gym|fitness|fitness first|gold's|pharmacy|aster|life pharmacy|boots|clinic|hospital|medical|dental|physio|yoga/],
  ['Travel', /emirates|flydubai|air arabia|etihad|airline|airways|booking\.com|airbnb|agoda|hotel|expedia|travel/],
  ['Shopping', /amazon|\bnoon\b|namshi|ikea|h&m|zara|centrepoint|max fashion|mall|store|shop|trading|mart/],
  ['Cash withdrawals', /\batm\b|cash withdrawal|cash wdl/],
];

// Returns a Category, or the internal markers 'Transfer' / 'Income'.
export function guessCategory(description) {
  const d = String(description || '').toLowerCase();
  // Food delivery from ride-hailing brands would otherwise be caught by the Transport rule first.
  if (/careem food|noon food/.test(d)) return 'Dining out';
  for (const [cat, re] of RULES) if (re.test(d)) return cat;
  return 'Other';
}

/* ───────────────────────── Place names (§8.7) ───────────────────────── */

const BRANDS = [
  ['Carrefour', /carrefour/], ['Lulu', /\blulu\b/], ['Spinneys', /spinneys/], ['Union Coop', /union co-?op/],
  ['Waitrose', /waitrose/], ['Choithrams', /choithram/], ['Careem', /careem/], ['Uber', /\buber\b/],
  ['Salik', /salik/], ['ENOC', /\benoc\b/], ['ADNOC', /\badnoc\b/], ['Emarat', /\bemarat\b/],
  ['Starbucks', /starbucks/], ['Costa', /\bcosta\b/], ['Tim Hortons', /tim hortons?/], ['Caribou', /caribou/],
  ['Talabat', /talabat/], ['Deliveroo', /deliveroo/], ['Zomato', /zomato/], ["McDonald's", /mc ?donald/],
  ['KFC', /\bkfc\b/], ['DEWA', /\bdewa\b/], ['Etisalat', /etisalat/], ['du', /\bdu\b/],
  ['Netflix', /netflix/], ['Spotify', /spotify/], ['Anghami', /anghami/], ['Shahid', /shahid/],
  ['OSN', /\bosn\b/], ['Apple', /\bapple\b|apple\.com|itunes/], ['Google', /\bgoogle\b/], ['YouTube', /youtube/],
  ['Amazon', /amazon|\bamzn\b/], ['noon', /\bnoon\b/], ['Namshi', /namshi/], ['IKEA', /\bikea\b/],
  ['Zara', /\bzara\b/], ['Centrepoint', /centrepoint|centerpoint/], ['VOX', /\bvox\b/], ['Reel Cinemas', /\breel\b/],
  ['Novo', /\bnovo\b/], ['Emirates', /\bemirates\b/], ['flydubai', /fly ?dubai/], ['Air Arabia', /air ?arabia/],
  ['Etihad', /etihad/], ['Airbnb', /airbnb/], ['Booking.com', /booking\.com/], ['Fitness First', /fitness first/],
  ['Aster', /\baster\b/], ['Life Pharmacy', /life pharmacy/], ['Boots', /\bboots\b/],
];

const NOISE = /\b(pos|purchase|debit card|credit card|card no|txn|transaction|apple pay|google pay|samsung pay|visa|mastercard|ecom|online|contactless|payment|ref|auth|branch|llc|fzco|fze|fz|co|est|dubai|abu dhabi|sharjah|ajman|al ain|uae|are|ae|aed|dxb)\b/gi;

function titleWord(w) {
  if (w.length <= 3 && w === w.toUpperCase() && /[A-Z]/.test(w)) return w;
  return w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
}

export function cleanPlace(description) {
  const raw = String(description || '');
  const forBrands = raw.toLowerCase().replace(/(apple|google|samsung) pay/g, ' ');
  for (const [name, re] of BRANDS) if (re.test(forBrands)) return name;

  let s = raw.replace(/\bL\.L\.C\.?/gi, ' ').replace(/[*#_|]/g, ' ');
  s = s.split(/\s+/).filter((tok) => tok && !/\d/.test(tok)).join(' ');
  s = s.replace(NOISE, ' ');
  const words = s.split(/\s+/)
    .map((w) => w.replace(/^[^\p{L}&']+|[^\p{L}&'.]+$/gu, '').replace(/\.$/, ''))
    .filter((w) => /\p{L}/u.test(w));
  if (!words.length) {
    const fallback = raw.replace(/\s+/g, ' ').trim();
    return fallback ? fallback.slice(0, 30) : 'Unknown';
  }
  return words.slice(0, 3).map(titleWord).join(' ');
}

/* ───────────────────────── Review rows (§8.7) ───────────────────────── */

const STOP = new Set(['fund', 'account', 'acc', 'bank', 'the', 'and', 'my', 'for']);
const stem = (w) => w.replace(/(ments|ment|ings|ing|es|s)$/, '');
const words = (s) => String(s).toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);

function wordMatches(typeWord, descWords) {
  return descWords.some((d) =>
    d === typeWord
    || (stem(d).length >= 3 && stem(d) === stem(typeWord))
    || (d.length >= 4 && typeWord.startsWith(d))
    || (typeWord.length >= 4 && d.startsWith(typeWord)));
}

// Best-scoring type by name words found in the description. Ties go to the first type.
export function bestTypeMatch(description, types) {
  const dw = words(description);
  let best = null;
  let bestScore = 0;
  for (const t of types) {
    const score = words(t.name).filter((w) => !STOP.has(w)).filter((w) => wordMatches(w, dw)).length;
    if (score > bestScore) { best = t; bestScore = score; }
  }
  return best;
}

const SAVINGS_RE = /saving|emergency|invest|fixed deposit|\bfd\b|sarwa|stashaway|ibkr|interactive brokers|etoro|baraka|pension|wio save|money pot|vault/;
const SAVINGS_MOVE_RE = /transfer|\btrf\b|\bift\b|\bto\b|deposit|move|sweep|standing order/;
const SALARY_RE = /salary|payroll|\bsal\b|wages|\bwps\b/;
const REFUND_RE = /refund|reversal|reversed|cashback|chargeback/;
const TRANSFER_IN_RE = /transfer from|trf from|from own|own account|from savings|internal transfer|sweep/;

export function pickIncomeType(description, incomeTypes) {
  const d = String(description).toLowerCase();
  if (SALARY_RE.test(d)) {
    const t = incomeTypes.find((x) => /salar|payroll|wage/i.test(x.name));
    if (t) return t.id;
  }
  const best = bestTypeMatch(d, incomeTypes);
  if (best) return best.id;
  const other = incomeTypes.find((x) => /other/i.test(x.name));
  if (other) return other.id;
  return incomeTypes[0] ? incomeTypes[0].id : undefined;
}

export const dupKey = (date, amount, place) => `${date}|${Number(amount).toFixed(2)}|${String(place).trim().toLowerCase()}`;

export function buildReviewRows(raw, { savingsTypes = [], incomeTypes = [], transactions = [] }) {
  const existing = new Set(transactions.map((t) => dupKey(t.date, t.amount, t.place)));
  return raw.map((r, i) => {
    const low = String(r.description || '').toLowerCase();
    let category = guessCategory(low);
    let place = cleanPlace(r.description);
    let savingsTypeId;
    let incomeTypeId;
    let include = true;
    let reason = '';

    if (!r.isCredit && savingsTypes.length) {
      const best = bestTypeMatch(low, savingsTypes);
      if (SAVINGS_RE.test(low) || (best && SAVINGS_MOVE_RE.test(low))) {
        const type = best || savingsTypes[0];
        category = 'Savings';
        savingsTypeId = type.id;
        place = type.name;
      }
    }

    if (r.isCredit) {
      category = 'Income';
      incomeTypeId = pickIncomeType(low, incomeTypes);
      if (REFUND_RE.test(low)) { include = false; reason = 'Refund. Tick to count it as income'; }
      else if (TRANSFER_IN_RE.test(low)) { include = false; reason = 'Transfer in. Tick to count it as income'; }
    } else if (category === 'Income') {
      category = 'Other';
    }

    if (existing.has(dupKey(r.date, r.amount, place))) { include = false; reason = 'Already logged'; }
    if (category === 'Transfer') {
      category = 'Other';
      if (include) { include = false; reason = 'Looks like a transfer'; }
    }

    return { key: `row-${i}`, date: r.date, description: r.description, place, category, savingsTypeId, incomeTypeId, amount: r.amount, include, reason };
  });
}
