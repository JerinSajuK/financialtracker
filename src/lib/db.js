// On-device storage in IndexedDB. The whole app state is one record, so every save is atomic.
const DB_NAME = 'personal-finance';
const STORE = 'kv';

let dbPromise;
function open() {
  dbPromise ||= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

function run(mode, fn) {
  return open().then((db) => new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const req = fn(tx.objectStore(STORE));
    tx.oncomplete = () => resolve(req && req.result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  }));
}

export const loadKey = (key) => run('readonly', (s) => s.get(key));
export const saveKey = (key, value) => run('readwrite', (s) => s.put(value, key));

// Saves are queued so they land in order even if the UI fires several quickly.
let queue = Promise.resolve();
export function saveState(state) {
  queue = queue.then(() => saveKey('state', state)).catch((e) => { console.error('Save failed', e); throw e; });
  return queue;
}
export const loadState = () => loadKey('state');

export async function requestPersistence() {
  try {
    if (navigator.storage && navigator.storage.persist) {
      if (await navigator.storage.persisted()) return true;
      return await navigator.storage.persist();
    }
  } catch { /* not supported */ }
  return false;
}
