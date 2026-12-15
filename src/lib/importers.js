// Reads statement files into raw rows. Libraries are loaded on demand and run on the device.
import { parseCSV, parseWorkbookSheets, parsePdfPages, excelSerialToISO } from './parser.js';

export class ImportError extends Error {
  constructor(code, message) { super(message || code); this.code = code; }
}

const base = new URL('../../vendor/', import.meta.url);

let xlsxPromise;
export function loadXLSX() {
  if (window.XLSX) return Promise.resolve(window.XLSX);
  xlsxPromise ||= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = new URL('xlsx.full.min.js', base).href;
    s.onload = () => resolve(window.XLSX);
    s.onerror = () => { xlsxPromise = null; reject(new Error('Could not load the spreadsheet reader.')); };
    document.head.appendChild(s);
  });
  return xlsxPromise;
}

let pdfjsPromise;
async function loadPdfjs() {
  pdfjsPromise ||= import(new URL('pdf.min.mjs', base).href).then((lib) => {
    lib.GlobalWorkerOptions.workerSrc = new URL('pdf.worker.min.mjs', base).href;
    return lib;
  });
  return pdfjsPromise;
}

export function fileKind(name) {
  const ext = String(name).toLowerCase().split('.').pop();
  if (ext === 'pdf') return 'pdf';
  if (ext === 'csv') return 'csv';
  if (ext === 'xlsx' || ext === 'xls') return 'sheet';
  return null;
}

function sheetToRows(XLSX, ws, date1904) {
  if (!ws || !ws['!ref']) return [];
  const range = XLSX.utils.decode_range(ws['!ref']);
  const rows = [];
  for (let r = range.s.r; r <= range.e.r; r++) {
    const row = [];
    for (let c = range.s.c; c <= range.e.c; c++) {
      const cell = ws[XLSX.utils.encode_cell({ r, c })];
      let v = '';
      if (cell) {
        if (cell.t === 'n' && cell.z && XLSX.SSF.is_date(cell.z)) v = excelSerialToISO(cell.v, date1904) || '';
        else if (cell.t === 'd') v = cell.v;
        else if (cell.t === 'n') v = cell.v;
        else if (cell.t === 's') v = cell.v;
        else if (cell.v != null) v = String(cell.v);
      }
      row.push(v);
    }
    rows.push(row);
  }
  return rows;
}

async function readSheet(bytes) {
  const XLSX = await loadXLSX();
  const wb = XLSX.read(bytes, { type: 'array', cellNF: true, cellDates: false });
  const date1904 = !!(wb.Workbook && wb.Workbook.WBProps && wb.Workbook.WBProps.date1904);
  return parseWorkbookSheets(wb.SheetNames.map((n) => sheetToRows(XLSX, wb.Sheets[n], date1904)));
}

function readCSV(bytes) {
  let textContent = new TextDecoder('utf-8').decode(bytes);
  if (textContent.includes('�')) textContent = new TextDecoder('windows-1252').decode(bytes);
  return parseWorkbookSheets([parseCSV(textContent)]);
}

export async function pdfTextPages(bytes, password) {
  const pdfjs = await loadPdfjs();
  // pdf.js takes ownership of the buffer it is given, so hand it a copy each time.
  const task = pdfjs.getDocument({ data: bytes.slice(), password: password || undefined, isEvalSupported: false, disableFontFace: true, verbosity: 0 });
  let doc;
  try {
    doc = await task.promise;
  } catch (e) {
    if (e && e.name === 'PasswordException') throw new ImportError(e.code === 2 ? 'wrong-password' : 'password');
    throw new ImportError('unreadable', 'This file could not be opened as a PDF.');
  }
  const pages = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const content = await page.getTextContent();
    pages.push(content.items.filter((i) => typeof i.str === 'string').map((i) => ({ str: i.str, x: i.transform[4], y: i.transform[5], w: i.width })));
  }
  await doc.destroy();
  return pages;
}

async function readPdf(bytes, password) {
  const pages = await pdfTextPages(bytes, password);
  const chars = pages.reduce((n, items) => n + items.reduce((m, i) => m + i.str.replace(/\s/g, '').length, 0), 0);
  if (chars < 20) throw new ImportError('scan');
  return parsePdfPages(pages);
}

// Returns raw rows { date, description, amount, isCredit }. Throws ImportError.
export async function readStatement(name, bytes, password) {
  const kind = fileKind(name);
  if (!kind) throw new ImportError('unsupported');
  let rows;
  if (kind === 'pdf') rows = await readPdf(bytes, password);
  else if (kind === 'csv') rows = readCSV(bytes);
  else {
    try { rows = await readSheet(bytes); } catch (e) { throw new ImportError('unreadable', 'This spreadsheet could not be read.'); }
  }
  if (!rows.length) throw new ImportError('empty');
  return rows;
}
