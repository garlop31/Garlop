/**
 * Stockage local d'Onde, protégé contre les pertes :
 *
 * 1. Double écriture : localStorage (lecture synchrone au démarrage) + IndexedDB
 *    (copie de secours). Chaque écriture est horodatée ; au démarrage, `hydrate()`
 *    compare les deux et restaure la version la plus récente.
 * 2. `navigator.storage.persist()` : demande au navigateur de ne pas effacer les
 *    données automatiquement (accepté ou non selon le navigateur).
 * 3. Échec d'écriture → événement `onde:storage-error` (affiché en toast).
 * 4. Sauvegarde/restauration dans un fichier : voir `exportBackup` / `parseBackup`.
 *
 * Note : rien ne protège contre un effacement volontaire des données du navigateur
 * (bouton « feu » de DuckDuckGo, « Effacer l'historique » de Safari…) : d'où l'export.
 */

export const KEYS = {
  playlists: 'onde.playlists.v1',
  settings: 'onde.settings.v1',
  session: 'onde.session.v1',   // file d'attente + mode lecture
  position: 'onde.position.v1', // position de lecture (secondes) du titre en cours
  volume: 'onde.volume.v1',
  history: 'onde.history.v1',   // écoutes, coups de cœur, « moins comme ça »
  flow: 'onde.flow.v1',         // Flow de la semaine
  resolve: 'onde.resolve.v1',   // cache « artiste + titre » → vidéo YouTube (reconstructible)
  disco: 'onde.disco.v1',       // cache des réponses Last.fm / Deezer (reconstructible)
};

/** Clés importantes (sauvegardées dans IndexedDB et dans l'export). */
const DURABLE = [KEYS.playlists, KEYS.settings, KEYS.session, KEYS.volume, KEYS.history, KEYS.flow];
const META_KEY = 'onde.meta.v1'; // { savedAt: { [clé]: ms }, lastExport: ms }

const DB_NAME = 'onde-backup';
const STORE = 'kv';

// ---------- métadonnées ----------
function readMeta() {
  try {
    const m = JSON.parse(localStorage.getItem(META_KEY) || '{}');
    return { savedAt: m.savedAt || {}, lastExport: m.lastExport || 0 };
  } catch {
    return { savedAt: {}, lastExport: 0 };
  }
}
function writeMeta(meta) {
  try { localStorage.setItem(META_KEY, JSON.stringify(meta)); } catch { /* ignoré */ }
}

// ---------- IndexedDB (promesses minimales) ----------
let dbPromise = null;
function openDB() {
  if (!('indexedDB' in window)) return Promise.reject(new Error('IndexedDB indisponible'));
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
      req.onblocked = () => reject(new Error('IndexedDB bloquée'));
    }).catch((e) => { dbPromise = null; throw e; });
  }
  return dbPromise;
}
function idb(mode, fn) {
  return openDB().then((db) => new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const result = fn(tx.objectStore(STORE));
    tx.oncomplete = () => resolve(result && 'result' in result ? result.result : undefined);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  }));
}
const idbGet = (key) => idb('readonly', (s) => s.get(key));
const idbPut = (key, value) => idb('readwrite', (s) => { s.put(value, key); });

// ---------- état observable (affiché dans les réglages) ----------
const status = { persisted: null, idbOk: null, lastSave: 0, lastError: null };
const listeners = new Set();
export function getStorageStatus() {
  return { ...status, lastExport: readMeta().lastExport };
}
export function onStorageStatus(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
function emit() { listeners.forEach((fn) => fn(getStorageStatus())); }
function fail(message) {
  status.lastError = message;
  emit();
  window.dispatchEvent(new CustomEvent('onde:storage-error', { detail: message }));
}

// ---------- API publique ----------
export function loadJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw == null ? fallback : JSON.parse(raw);
  } catch {
    return fallback;
  }
}

export function saveJSON(key, value) {
  const t = Date.now();
  let ok = true;
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    ok = false;
  }
  if (DURABLE.includes(key)) {
    const meta = readMeta();
    meta.savedAt[key] = t;
    writeMeta(meta);
    idbPut(key, { t, value })
      .then(() => { status.idbOk = true; })
      .catch(() => { status.idbOk = false; if (!ok) fail('Sauvegarde impossible : ni le stockage local ni la copie de secours ne répondent.'); });
    if (ok) { status.lastSave = t; emit(); }
  } else if (!ok) {
    fail('Sauvegarde locale impossible (stockage plein ou bloqué).');
  }
  return ok;
}

/**
 * À appeler AVANT le premier rendu : réconcilie localStorage et IndexedDB.
 * Si localStorage a été vidé mais pas IndexedDB (ou l'inverse), on restaure.
 * Ne bloque jamais plus de `timeoutMs`.
 */
export async function hydrate(timeoutMs = 1500) {
  // Si le délai est dépassé, l'app démarre : on ne touche alors plus à localStorage
  // (seulement à la copie IndexedDB) pour ne pas écraser ce que l'utilisateur modifie.
  let late = false;
  const work = (async () => {
    let restored = 0;
    for (const key of DURABLE) {
      const rec = await idbGet(key);
      const meta = readMeta(); // relu à chaque clé : peut avoir changé entre-temps
      const lsRaw = localStorage.getItem(key);
      // Données antérieures à cette version : présentes sans horodatage → âge minimal
      const lsT = lsRaw == null ? -1 : meta.savedAt[key] || 1;
      const idbT = rec ? rec.t : -1;
      if (idbT > lsT && rec && !late) {
        localStorage.setItem(key, JSON.stringify(rec.value));
        meta.savedAt[key] = rec.t;
        writeMeta(meta);
        restored++;
      } else if (lsT > idbT && lsRaw != null) {
        await idbPut(key, { t: lsT, value: JSON.parse(lsRaw) });
      }
    }
    status.idbOk = true;
    return restored;
  })();
  const timeout = new Promise((resolve) => setTimeout(() => { late = true; resolve(0); }, timeoutMs));
  try {
    const restored = await Promise.race([work, timeout]);
    emit();
    return restored;
  } catch {
    status.idbOk = false;
    emit();
    return 0;
  }
}

/** Demande un stockage persistant (Chrome/Edge/Firefox ; Safari décide seul). */
export async function requestPersistence() {
  try {
    if (navigator.storage?.persisted) {
      status.persisted = await navigator.storage.persisted();
      if (!status.persisted && navigator.storage.persist) status.persisted = await navigator.storage.persist();
    }
  } catch {
    status.persisted = null;
  }
  emit();
  return status.persisted;
}

// ---------- sauvegarde dans un fichier ----------
const BACKUP_APP = 'onde';
const BACKUP_VERSION = 1;

/** Contenu JSON de la sauvegarde. La clé API n'est incluse que si demandé. */
export function buildBackup({ includeKey = false } = {}) {
  const settings = loadJSON(KEYS.settings, {});
  if (!includeKey) {
    delete settings.apiKey;
    delete settings.lastfmKey;
  }
  return JSON.stringify(
    {
      app: BACKUP_APP,
      version: BACKUP_VERSION,
      exportedAt: new Date().toISOString(),
      data: {
        playlists: loadJSON(KEYS.playlists, []),
        settings,
        history: loadJSON(KEYS.history, null),
        flow: loadJSON(KEYS.flow, null),
      },
    },
    null,
    1,
  );
}

export function markExported() {
  const meta = readMeta();
  meta.lastExport = Date.now();
  writeMeta(meta);
  emit();
}

/** Valide un fichier de sauvegarde. Lève une erreur lisible si invalide. */
export function parseBackup(text) {
  let obj;
  try { obj = JSON.parse(text); } catch { throw new Error('Ce fichier n’est pas une sauvegarde valide.'); }
  if (obj?.app !== BACKUP_APP || !obj.data) throw new Error('Ce fichier n’est pas une sauvegarde Onde.');
  const playlists = Array.isArray(obj.data.playlists) ? obj.data.playlists : [];
  const valid = playlists.every((p) => p && typeof p.id === 'string' && Array.isArray(p.tracks));
  if (!valid) throw new Error('Sauvegarde endommagée (playlists illisibles).');
  const history = obj.data.history && typeof obj.data.history === 'object' ? obj.data.history : null;
  const flow = obj.data.flow && Array.isArray(obj.data.flow.tracks) ? obj.data.flow : null;
  return { playlists, settings: obj.data.settings || {}, history, flow, exportedAt: obj.exportedAt };
}
