/**
 * Service de stockage local — version WEB, protégée contre les pertes :
 *  - chaque écriture va dans localStorage ET, pour les données importantes
 *    (favoris, historique, réglages, clé), dans une copie IndexedDB horodatée ;
 *  - à la lecture, on prend la version la plus récente des deux et on répare
 *    l'autre (ex. localStorage vidé par le navigateur → restauré depuis IndexedDB) ;
 *  - navigator.storage.persist() demande au navigateur de ne pas effacer.
 * Même API que storage.ts (natif).
 */
import { isDurable, patchStorageStatus } from './storageStatus';

const PREFIX = 'gps.';
const META = 'gps.__savedAt'; // { [clé]: ms }
const DB_NAME = 'gps-backup';
const STORE = 'kv';

interface Rec {
  t: number;
  value: unknown;
}

// ---------- horodatages localStorage ----------
function readMeta(): Record<string, number> {
  try {
    return JSON.parse(localStorage.getItem(META) || '{}');
  } catch {
    return {};
  }
}
function setMeta(key: string, t: number | null) {
  try {
    const m = readMeta();
    if (t == null) delete m[key];
    else m[key] = t;
    localStorage.setItem(META, JSON.stringify(m));
  } catch {
    /* ignoré */
  }
}

// ---------- IndexedDB ----------
let dbPromise: Promise<IDBDatabase> | null = null;
function openDB(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') return Promise.reject(new Error('IndexedDB indisponible'));
  if (!dbPromise) {
    dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
      req.onblocked = () => reject(new Error('IndexedDB bloquée'));
    }).catch((e) => {
      dbPromise = null;
      throw e;
    });
  }
  return dbPromise;
}
function tx<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest | void): Promise<T | undefined> {
  return openDB().then(
    (db) =>
      new Promise<T | undefined>((resolve, reject) => {
        const t = db.transaction(STORE, mode);
        const req = run(t.objectStore(STORE));
        t.oncomplete = () => resolve(req ? (req.result as T) : undefined);
        t.onerror = () => reject(t.error);
        t.onabort = () => reject(t.error);
      }),
  );
}
const idbGet = (key: string) => tx<Rec>('readonly', (s) => s.get(key)).catch(() => undefined);
async function idbPut(key: string, rec: Rec) {
  try {
    await tx('readwrite', (s) => {
      s.put(rec, key);
    });
    patchStorageStatus({ backupCopyOk: true });
  } catch {
    patchStorageStatus({ backupCopyOk: false });
  }
}
const idbDelete = (key: string) => tx('readwrite', (s) => {
  s.delete(key);
}).catch(() => undefined);

// ---------- API ----------
export async function readJSON<T>(key: string, fallback: T): Promise<T> {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(PREFIX + key);
  } catch {
    /* localStorage bloqué */
  }
  if (!isDurable(key)) {
    try {
      return raw == null ? fallback : (JSON.parse(raw) as T);
    } catch {
      return fallback;
    }
  }
  const lsT = raw == null ? -1 : readMeta()[key] || 1; // donnée sans horodatage : la plus ancienne
  const rec = await idbGet(key);
  const idbT = rec ? rec.t : -1;
  try {
    if (rec && idbT > lsT) {
      // localStorage vidé ou plus ancien : on le répare depuis la copie
      try {
        localStorage.setItem(PREFIX + key, JSON.stringify(rec.value));
        setMeta(key, rec.t);
      } catch {
        /* ignoré */
      }
      return rec.value as T;
    }
    if (raw == null) return fallback;
    const value = JSON.parse(raw) as T;
    if (lsT > idbT) void idbPut(key, { t: lsT, value }); // copie manquante ou en retard
    return value;
  } catch {
    return fallback;
  }
}

export async function writeJSON(key: string, value: unknown): Promise<void> {
  const t = Date.now();
  let ok = true;
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
    if (isDurable(key)) setMeta(key, t);
  } catch {
    ok = false;
  }
  if (isDurable(key)) await idbPut(key, { t, value });
  if (ok) patchStorageStatus({ lastSave: t, lastError: null });
  else patchStorageStatus({ lastError: 'Sauvegarde locale impossible (stockage plein ou bloqué).' });
}

export async function removeKey(key: string): Promise<void> {
  try {
    localStorage.removeItem(PREFIX + key);
  } catch {
    /* ignoré */
  }
  if (isDurable(key)) {
    setMeta(key, null);
    await idbDelete(key);
  }
}

export async function removeByPrefix(prefix: string): Promise<void> {
  try {
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k?.startsWith(PREFIX + prefix)) keys.push(k);
    }
    keys.forEach((k) => localStorage.removeItem(k));
  } catch {
    /* ignoré */
  }
}

export function debouncedWriter(key: string, delayMs = 1500) {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let pending: unknown;
  return (value: unknown) => {
    pending = value;
    if (timer) return;
    timer = setTimeout(() => {
      timer = null;
      void writeJSON(key, pending);
    }, delayMs);
  };
}

export async function requestPersistence(): Promise<boolean | null> {
  try {
    if (!navigator.storage?.persisted) {
      patchStorageStatus({ persisted: null });
      return null;
    }
    let persisted = await navigator.storage.persisted();
    if (!persisted && navigator.storage.persist) persisted = await navigator.storage.persist();
    patchStorageStatus({ persisted });
    return persisted;
  } catch {
    patchStorageStatus({ persisted: null });
    return null;
  }
}
