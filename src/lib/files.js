import { readTags } from './audioTags.js';

/**
 * Fichiers audio de l'utilisateur, stockés sur l'appareil (IndexedDB) et lisibles hors ligne.
 *
 * Exception à la règle de la double copie : ces fichiers sont trop lourds pour être doublés ou mis
 * dans la sauvegarde. L'original reste chez l'utilisateur, et l'identifiant est calculé d'après le
 * CONTENU : réimporter le même fichier rétablit les playlists et coups de cœur qui l'utilisent.
 */
const DB = 'onde-files';
export const LOCAL_PREFIX = 'local:';
export const isLocalId = (id) => typeof id === 'string' && id.startsWith(LOCAL_PREFIX);

let dbPromise = null;
function open() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => {
        req.result.createObjectStore('meta', { keyPath: 'id' });
        req.result.createObjectStore('data');  // id → { type, buffer }
        req.result.createObjectStore('cover'); // id → { type, data }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    }).catch((e) => { dbPromise = null; throw e; });
  }
  return dbPromise;
}
async function tx(stores, mode, fn) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const t = db.transaction(stores, mode);
    const r = fn(t);
    t.oncomplete = () => resolve(r?.result);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error || new Error('Écriture annulée'));
  });
}

/** Empreinte rapide du contenu (cyrb53 sur ~64 000 octets répartis + taille). */
export function contentId(buffer) {
  const b = new Uint8Array(buffer);
  const step = Math.max(1, Math.floor(b.length / 65536));
  let h1 = 0xdeadbeef ^ b.length;
  let h2 = 0x41c6ce57 ^ b.length;
  for (let i = 0; i < b.length; i += step) {
    h1 = Math.imul(h1 ^ b[i], 2654435761);
    h2 = Math.imul(h2 ^ b[i], 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return LOCAL_PREFIX + (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

const TYPES = { mp3: 'audio/mpeg', m4a: 'audio/mp4', m4b: 'audio/mp4', mp4: 'audio/mp4', aac: 'audio/aac', wav: 'audio/wav', flac: 'audio/flac', aif: 'audio/aiff', aiff: 'audio/aiff' };

/** Durée lue par le navigateur (formats sans durée dans les étiquettes) ; null = fichier illisible. */
function probe(url) {
  return new Promise((resolve) => {
    const a = new Audio();
    const done = (v) => { clearTimeout(t); a.removeAttribute('src'); a.load(); resolve(v); };
    const t = setTimeout(() => done(0), 6000); // trop lent : on garde le fichier, sans durée
    a.preload = 'metadata';
    a.onloadedmetadata = () => done(Number.isFinite(a.duration) ? a.duration : 0);
    a.onerror = () => done(null);
    a.src = url;
  });
}

export const listFiles = () => tx(['meta'], 'readonly', (t) => t.objectStore('meta').getAll())
  .then((l) => (l || []).sort((a, b) => a.artist.localeCompare(b.artist, 'fr') || a.title.localeCompare(b.title, 'fr')));

const err = (code) => Object.assign(new Error(code), { code });

/** Enregistre un fichier. Lève { code: 'protected' | 'unreadable' | 'full' }. */
export async function addFile(file) {
  const buffer = await file.arrayBuffer();
  const tags = readTags(buffer, file.name);
  if (tags.protected) throw err('protected');
  const ext = (/\.([a-z0-9]+)$/i.exec(file.name)?.[1] || '').toLowerCase();
  const type = TYPES[ext] || file.type || 'audio/mpeg';
  const url = URL.createObjectURL(new Blob([buffer], { type }));
  const probed = await probe(url);
  URL.revokeObjectURL(url);
  if (probed === null) throw err('unreadable');
  const meta = {
    id: contentId(buffer), title: tags.title, artist: tags.artist, album: tags.album || '',
    duration: Math.round(probed || tags.duration || 0), size: buffer.byteLength, addedAt: Date.now(),
  };
  try {
    await tx(['meta', 'data', 'cover'], 'readwrite', (t) => {
      t.objectStore('data').put({ type, buffer }, meta.id);
      if (tags.cover) t.objectStore('cover').put(tags.cover, meta.id);
      t.objectStore('meta').put(meta);
    });
  } catch (e) {
    throw e?.name === 'QuotaExceededError' ? err('full') : e;
  }
  return meta;
}

export function removeFile(id) {
  release(id);
  const c = covers.get(id);
  covers.delete(id);
  c?.then((u) => u && URL.revokeObjectURL(u)).catch(() => {});
  return tx(['meta', 'data', 'cover'], 'readwrite', (t) => {
    for (const s of ['meta', 'data', 'cover']) t.objectStore(s).delete(id);
  });
}

/* URL de lecture : quelques fichiers gardés prêts en mémoire (titre en cours + suivants). */
const urls = new Map();
const KEEP = 4;
const release = (id) => { if (urls.has(id)) { URL.revokeObjectURL(urls.get(id)); urls.delete(id); } };

/** URL déjà prête (synchrone), ou null : indispensable pour enchaîner écran éteint. */
export const readyUrl = (id) => urls.get(id) || null;

export async function getFileUrl(id) {
  if (urls.has(id)) return urls.get(id);
  const rec = await tx(['data'], 'readonly', (t) => t.objectStore('data').get(id));
  if (!rec) throw err('nofile');
  if (!urls.has(id)) urls.set(id, URL.createObjectURL(new Blob([rec.buffer], { type: rec.type })));
  return urls.get(id);
}

/** Libère les fichiers qui ne sont plus utiles (jamais ceux de `keep`). */
export function trimUrls(keep) {
  for (const id of [...urls.keys()]) if (urls.size > KEEP && !keep.includes(id)) release(id);
}

const covers = new Map();
/** URL de la pochette, ou '' si le fichier n'en a pas. */
export function getCoverUrl(id) {
  if (!covers.has(id)) {
    covers.set(id, tx(['cover'], 'readonly', (t) => t.objectStore('cover').get(id))
      .then((c) => (c ? URL.createObjectURL(new Blob([c.data], { type: c.type })) : ''))
      .catch(() => { covers.delete(id); return ''; }));
  }
  return covers.get(id);
}
/** Après un import : la pochette a pu apparaître. */
export const forgetCover = (id) => covers.delete(id);
