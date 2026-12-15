// Settings: currency, backup and restore, export, demo data, delete everything.
import { html, useState, useRef } from '../../vendor/preact-htm.mjs';
import { useApp, Sheet, Field } from './kit.js';
import { ExportButton } from './spending.js';
import { CURRENCIES } from '../lib/format.js';
import { initialState } from '../lib/calc.js';
import { backupFile, parseBackup, shareFile } from '../lib/backup.js';
import { demoState } from '../lib/demo.js';
import * as S from '../lib/store.js';

const fmtWhen = (iso) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

export function SettingsSheet() {
  const { state, act, replaceState, closeSheet, openSheet, toast, meta, setMeta, persisted } = useApp();
  const restoreRef = useRef();
  const [pendingBackup, setPendingBackup] = useState(null);
  const standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone;

  const backup = async () => {
    const file = pendingBackup || backupFile(state);
    const r = await shareFile(file);
    if (r === 'needs-tap') { setPendingBackup(file); return; }
    setPendingBackup(null);
    if (r === 'shared' || r === 'downloaded') {
      setMeta({ lastBackupAt: new Date().toISOString() });
      toast(r === 'downloaded' ? `Saved ${file.name}.` : 'Backup ready.');
    }
  };

  const onRestore = async (e) => {
    const file = e.currentTarget.files && e.currentTarget.files[0];
    e.currentTarget.value = '';
    if (!file) return;
    let next;
    try {
      next = parseBackup(await file.text());
    } catch (err) {
      toast(`Couldn't restore: ${err.message} Nothing was changed.`);
      return;
    }
    const msg = `Replace everything in the app with this backup?\n\n${next.transactions.length} transactions, ${next.savingsTypes.length} savings types, ${next.goals.length} goals.\n\nYour current data will be overwritten.`;
    if (!window.confirm(msg)) return;
    replaceState(next);
    closeSheet();
    toast('Restored from backup.');
  };

  const loadDemo = () => {
    if (!window.confirm('Replace your data with demo data? Anything you have entered will be overwritten.')) return;
    replaceState(demoState());
    closeSheet();
    toast('Demo data loaded. Delete all data in Settings to start fresh.');
  };

  return html`<${Sheet} title="Settings" onClose=${closeSheet}>
    <${Field} label="Currency" hint="Changing the currency only changes the label. It doesn't convert any amounts.">
      <select class="input" value=${state.settings.currency} onChange=${(e) => act((st) => S.setSettings(st, { currency: e.currentTarget.value }))}>
        ${CURRENCIES.map(([code, name]) => html`<option value=${code}>${code}, ${name}</option>`)}
      </select>
    <//>

    <div class="setting-group">
      <h3>Your data</h3>
      <p class="small muted">Everything is stored only on this phone. There's no account and nothing is sent anywhere.${persisted ? '' : ' Back up now and then so a lost phone or a cleared browser doesn\'t take your records with it.'}</p>
      <div class="btn-row">
        <button class="btn primary" onClick=${backup}>${pendingBackup ? 'Backup ready. Tap to save' : 'Back up data'}</button>
        <button class="btn" onClick=${() => restoreRef.current.click()}>Restore from backup</button>
      </div>
      <input ref=${restoreRef} type="file" accept=".json,application/json" class="sr-only" tabindex="-1" onChange=${onRestore} />
      <p class="form-hint">Last backup: ${meta.lastBackupAt ? fmtWhen(meta.lastBackupAt) : 'never'}. Save the file to Files or iCloud Drive, or email it to yourself.</p>
      <div class="section-gap"><${ExportButton} /></div>
    </div>

    ${!standalone && html`<div class="callout">
      <strong>Install on your iPhone:</strong> open this page in Safari, tap the Share button, then <em>Add to Home Screen</em>. It then opens like an app and works offline.
    </div>`}

    <div class="setting-group">
      <h3>Prototype</h3>
      <p class="small muted">Fill the app with three months of made-up data to see how everything looks.</p>
      <div class="btn-row"><button class="btn" onClick=${loadDemo}>Load demo data</button></div>
    </div>

    <div class="setting-group">
      <h3>Start over</h3>
      <div class="btn-row"><button class="btn danger" onClick=${() => openSheet(DeleteAllSheet)}>Delete all data</button></div>
    </div>
  <//>`;
}

function DeleteAllSheet() {
  const { replaceState, closeSheet, toast } = useApp();
  const [typed, setTyped] = useState('');
  const ok = typed.trim().toUpperCase() === 'DELETE';
  const run = (e) => {
    e.preventDefault();
    if (!ok) return;
    replaceState(initialState());
    closeSheet();
    toast('All data deleted. The app is back to its starting state.');
  };
  return html`<${Sheet} title="Delete all data" onClose=${closeSheet}>
    <form onSubmit=${run}>
      <p class="callout warn">This removes every transaction, savings type, income type and goal from this phone. It can't be undone. Back up first if you might want them again.</p>
      <${Field} label="Type DELETE to confirm"><input class="input" autocapitalize="characters" autocomplete="off" value=${typed} onInput=${(e) => setTyped(e.currentTarget.value)} /><//>
      <div class="btn-row"><button class="btn" type="button" onClick=${closeSheet}>Cancel</button><button class="btn danger" type="submit" disabled=${!ok}>Delete everything</button></div>
    </form>
  <//>`;
}
