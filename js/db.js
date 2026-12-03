'use strict';
/*
 * Datenspeicher (IndexedDB). Alles bleibt auf dem Gerät.
 *
 * Stores:
 *   entries    { id, start, end, categoryId, note, source: 'live'|'manual', edited, createdAt, updatedAt }
 *              start/end: Millisekunden seit 1970 (Date.getTime())
 *   categories { id, name, colorIndex, keywords: string[], order, archived }
 *   kv         { key, value }   – Einstellungen, laufender Timer, Metadaten
 */
const DB = (() => {
  const NAME = 'stundentracker';
  const VERSION = 1;
  let dbPromise = null;

  function open() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(NAME, VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('entries')) {
          const s = db.createObjectStore('entries', { keyPath: 'id' });
          s.createIndex('start', 'start');
        }
        if (!db.objectStoreNames.contains('categories')) db.createObjectStore('categories', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv', { keyPath: 'key' });
      };
      req.onsuccess = () => {
        const db = req.result;
        // Falls eine neuere App-Version in einem anderen Tab die DB aktualisiert
        db.onversionchange = () => { db.close(); location.reload(); };
        resolve(db);
      };
      req.onerror = () => reject(req.error);
    });
    return dbPromise;
  }

  function promisify(req) {
    return new Promise((resolve, reject) => {
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function tx(stores, mode, fn) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const t = db.transaction(stores, mode);
      let result;
      Promise.resolve(fn(t)).then((r) => { result = r; }, reject);
      t.oncomplete = () => resolve(result);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error || new Error('Transaktion abgebrochen'));
    });
  }

  const getAll = (store) => tx([store], 'readonly', (t) => promisify(t.objectStore(store).getAll()));
  const get = (store, key) => tx([store], 'readonly', (t) => promisify(t.objectStore(store).get(key)));
  const put = (store, obj) => tx([store], 'readwrite', (t) => { t.objectStore(store).put(obj); return obj; });
  const del = (store, key) => tx([store], 'readwrite', (t) => { t.objectStore(store).delete(key); });

  async function getKV(key, fallback = null) {
    const row = await get('kv', key);
    return row === undefined ? fallback : row.value;
  }
  const setKV = (key, value) => put('kv', { key, value });
  const delKV = (key) => del('kv', key);

  /** Ersetzt den gesamten Datenbestand (für Backup-Import). */
  function replaceAll({ entries = [], categories = [], kv = [] }) {
    return tx(['entries', 'categories', 'kv'], 'readwrite', (t) => {
      const e = t.objectStore('entries'), c = t.objectStore('categories'), k = t.objectStore('kv');
      e.clear(); c.clear(); k.clear();
      entries.forEach((x) => e.put(x));
      categories.forEach((x) => c.put(x));
      kv.forEach((x) => k.put(x));
    });
  }

  /**
   * Legt Standard-Kategorien an – in EINER Transaktion zusammen mit dem Merker,
   * damit ein Abbruch nie zu doppelten Kategorien führt.
   */
  function seedCategories(categories) {
    return tx(['categories', 'kv'], 'readwrite', async (t) => {
      const kv = t.objectStore('kv'), cs = t.objectStore('categories');
      const [flag, count] = await Promise.all([promisify(kv.get('seeded')), promisify(cs.count())]);
      if (flag || count > 0) return false;
      categories.forEach((c) => cs.put(c));
      kv.put({ key: 'seeded', value: true });
      return true;
    });
  }

  /** Bittet iOS/den Browser, die Daten nicht automatisch zu löschen. */
  async function requestPersistence() {
    try {
      if (navigator.storage && navigator.storage.persist) {
        if (await navigator.storage.persisted()) return true;
        return await navigator.storage.persist();
      }
    } catch (_) { /* nicht unterstützt */ }
    return false;
  }

  return { open, getAll, get, put, del, getKV, setKV, delKV, replaceAll, seedCategories, requestPersistence };
})();
