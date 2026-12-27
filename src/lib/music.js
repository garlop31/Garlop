import { KEYS, loadJSON, saveJSON } from './storage.js';

/**
 * Sources de recommandations musicales (artistes similaires, titres phares, titres similaires).
 *
 *  - Last.fm (si une clé gratuite est saisie dans les réglages) : la meilleure source pour les
 *    titres similaires (track.getSimilar), basée sur les écoutes de millions d'utilisateurs.
 *  - Deezer (sans clé) : API publique en JSONP (Deezer n'autorise pas le CORS). Artistes liés,
 *    top titres, « radio » d'un artiste. Fournit aussi les pochettes.
 *
 * Ces sources renvoient « artiste + titre » sans vidéo : la vidéo YouTube est retrouvée au moment
 * de la lecture (voir resolve.js). Un titre non résolu a `id: null`.
 *
 * Les réponses sont gardées 7 jours dans localStorage (KEYS.disco) : le Flow ou l'onglet
 * Découvrir ne refont pas les mêmes requêtes.
 */

export class MusicError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'MusicError';
    this.code = code; // key | network | offline
  }
}

/* ------------------------------------------------------------------ Normalisation */

/** « Beyoncé (feat. X) — Live » → « beyonce » ; sert à comparer artistes et titres. */
export function norm(s = '') {
  return String(s)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\(.*?\)|\[.*?\]/g, ' ')
    .replace(/\s(feat|ft|featuring)\b.*$/, ' ')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Artiste principal : retire « feat. … » (les duos « A & B » sont conservés tels quels). */
export function primaryArtist(a = '') {
  return String(a).replace(/\s*[([]?\b(feat|ft|featuring)\b\.?.*$/i, '').trim() || String(a);
}

export const artistKey = (name) => norm(primaryArtist(name));

/** Identité « artiste|titre » d'un titre, indépendante de la vidéo YouTube. */
export function trackKey(t) {
  return `${artistKey(t.artist)}|${norm(t.title)}`;
}

/** Forme commune d'un titre recommandé. */
function mk(title, artist, { duration = 0, img = '', match } = {}) {
  const t = { id: null, title: String(title || '').trim(), artist: String(artist || '').trim(), duration: duration || 0, img };
  if (typeof match === 'number') t.match = match;
  return t;
}

/* ------------------------------------------------------------------------ Cache */

const DAY = 86_400_000;
const TTL = 7 * DAY;
const MAX_ENTRIES = 400;
let mem = null;
let saveTimer = 0;

function cacheGet(k) {
  if (!mem) mem = loadJSON(KEYS.disco, {}) || {};
  const e = mem[k];
  return e && Date.now() - e.t < TTL ? e.v : undefined;
}

function cacheSet(k, v) {
  if (!mem) mem = loadJSON(KEYS.disco, {}) || {};
  mem[k] = { t: Date.now(), v };
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    const keys = Object.keys(mem);
    if (keys.length > MAX_ENTRIES) {
      keys.sort((a, b) => mem[a].t - mem[b].t).slice(0, keys.length - MAX_ENTRIES).forEach((x) => delete mem[x]);
    }
    if (!saveJSON(KEYS.disco, mem)) { mem = {}; saveJSON(KEYS.disco, {}); } // stockage plein : on vide ce cache
  }, 800);
}

/** Vide le cache (réglages). */
export function clearMusicCache() {
  mem = {};
  saveJSON(KEYS.disco, {});
}

/** Requêtes en parallèle limitées (Last.fm : ~5 req/s ; Deezer : 50 req / 5 s). */
function limiter(max) {
  let active = 0;
  const waiting = [];
  const next = () => {
    if (active >= max || !waiting.length) return;
    active++;
    const { fn, resolve, reject } = waiting.shift();
    fn().then(resolve, reject).finally(() => { active--; next(); });
  };
  return (fn) => new Promise((resolve, reject) => { waiting.push({ fn, resolve, reject }); next(); });
}
const run = limiter(4);

const inflight = new Map(); // requêtes identiques simultanées : une seule part sur le réseau

export function cached(k, fn) {
  const hit = cacheGet(k);
  if (hit !== undefined) return Promise.resolve(hit);
  if (inflight.has(k)) return inflight.get(k);
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return Promise.reject(new MusicError('offline', 'Tu es hors ligne.'));
  }
  // seuls les appels réseau eux-mêmes passent par run() (pas d'imbrication → pas d'interblocage)
  const p = fn()
    .then((v) => { cacheSet(k, v); return v; })
    .finally(() => inflight.delete(k));
  inflight.set(k, p);
  return p;
}

/* ----------------------------------------------------------------------- Last.fm */

const LASTFM = 'https://ws.audioscrobbler.com/2.0/';

async function lastfm(method, params, { key, signal }) {
  const qs = new URLSearchParams({ method, api_key: key, format: 'json', autocorrect: '1', ...params });
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 9000);
  const onAbort = () => ctrl.abort();
  signal?.addEventListener('abort', onAbort, { once: true });
  try {
    const res = await run(() => fetch(`${LASTFM}?${qs}`, { signal: ctrl.signal }));
    const data = await res.json().catch(() => ({}));
    if (data.error) {
      // 10 : clé invalide · 26 : clé suspendue · 6 : artiste/titre inconnu
      if (data.error === 10 || data.error === 26) throw new MusicError('key', 'Clé Last.fm refusée.');
      if (data.error === 6) return {};
      throw new MusicError('network', data.message || `Last.fm (${data.error})`);
    }
    if (!res.ok) throw new MusicError('network', `Last.fm (${res.status})`);
    return data;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}

const arr = (x) => (Array.isArray(x) ? x : x ? [x] : []);

const LF = {
  async similarArtists(name, { key, signal, limit }) {
    const d = await lastfm('artist.getsimilar', { artist: name, limit: String(limit) }, { key, signal });
    return arr(d.similarartists?.artist).map((a) => ({ name: a.name, img: '', match: Number(a.match) || 0 }));
  },
  async topTracks(name, { key, signal, limit }) {
    const d = await lastfm('artist.gettoptracks', { artist: name, limit: String(limit) }, { key, signal });
    return arr(d.toptracks?.track).map((t) => mk(t.name, t.artist?.name || name));
  },
  async similarTracks(t, { key, signal, limit }) {
    const d = await lastfm('track.getsimilar', { artist: primaryArtist(t.artist), track: t.title, limit: String(limit) }, { key, signal });
    return arr(d.similartracks?.track).map((x) => mk(x.name, x.artist?.name, { match: Number(x.match) || 0 }));
  },
};

/* ------------------------------------------------------------------ Deezer (JSONP) */

const DEEZER = 'https://api.deezer.com';
let seq = 0;

/** Charge une réponse Deezer via <script> (JSONP) : seule méthode sans serveur ni proxy CORS. */
export function jsonp(url, { signal, timeout = 9000 } = {}) {
  return new Promise((resolve, reject) => {
    const cb = `__onde_dz_${Date.now().toString(36)}_${seq++}`;
    const script = document.createElement('script');
    let timer = 0;
    const cleanup = () => {
      clearTimeout(timer);
      window[cb] = () => {}; // une réponse tardive ne doit pas provoquer d'erreur
      setTimeout(() => { delete window[cb]; }, 30_000);
      script.remove();
      signal?.removeEventListener('abort', onAbort);
    };
    const onAbort = () => { cleanup(); reject(new DOMException('Annulé', 'AbortError')); };
    timer = setTimeout(() => { cleanup(); reject(new MusicError('network', 'Deezer ne répond pas.')); }, timeout);
    window[cb] = (data) => {
      cleanup();
      if (data && data.error) reject(new MusicError('network', data.error.message || 'Erreur Deezer'));
      else resolve(data || {});
    };
    script.onerror = () => { cleanup(); reject(new MusicError('network', 'Deezer injoignable.')); };
    if (signal?.aborted) { onAbort(); return; }
    signal?.addEventListener('abort', onAbort, { once: true });
    script.src = `${url}${url.includes('?') ? '&' : '?'}output=jsonp&callback=${cb}`;
    document.head.appendChild(script);
  });
}

const dzTrack = (t, img = '') => mk(t.title_short || t.title, t.artist?.name, {
  duration: Number(t.duration) || 0,
  img: t.album?.cover_medium || img || t.artist?.picture_medium || '',
});
const dzTracks = (d, img) => arr(d.data).filter((t) => t?.title && t.artist?.name).map((t) => dzTrack(t, img));

async function dzArtist(name, signal) {
  return cached(`dz:artist:${norm(name)}`, async () => {
    const d = await run(() => jsonp(`${DEEZER}/search/artist?q=${encodeURIComponent(name)}&limit=1`, { signal }));
    const a = arr(d.data)[0];
    return a ? { id: a.id, name: a.name, img: a.picture_medium || '' } : null;
  });
}

const DZ = {
  async similarArtists(name, { signal, limit }) {
    const a = await dzArtist(name, signal);
    if (!a) return [];
    const d = await run(() => jsonp(`${DEEZER}/artist/${a.id}/related?limit=${limit}`, { signal }));
    const list = arr(d.data);
    return list.map((x, i) => ({ name: x.name, img: x.picture_medium || '', match: 1 - i / (list.length + 1) }));
  },
  async topTracks(name, { signal, limit }) {
    const a = await dzArtist(name, signal);
    if (!a) return [];
    const d = await run(() => jsonp(`${DEEZER}/artist/${a.id}/top?limit=${limit}`, { signal }));
    return dzTracks(d);
  },
  /** Pas de « titres similaires » chez Deezer : on prend la radio de l'artiste (lui + artistes proches). */
  async similarTracks(t, { signal, limit }) {
    const a = await dzArtist(primaryArtist(t.artist), signal);
    if (!a) return [];
    const d = await run(() => jsonp(`${DEEZER}/artist/${a.id}/radio?limit=${limit}`, { signal }));
    const list = dzTracks(d).filter((x) => norm(x.title) !== norm(t.title));
    return list.map((x, i) => ({ ...x, match: 1 - i / (list.length + 1) }));
  },
  async artistImage(name, { signal }) {
    const a = await dzArtist(name, signal);
    return a?.img || '';
  },
};

/* --------------------------------------------- Catalogue Deezer (recherche détaillée, thèmes) */

const dz = (path) => run(() => jsonp(`${DEEZER}${path}`));
const enc = encodeURIComponent;

const dzAlbum = (a, artist = '') => ({
  id: a.id, title: a.title, artist: a.artist?.name || artist, img: a.cover_medium || '',
  count: Number(a.nb_tracks) || 0, year: String(a.release_date || '').slice(0, 4),
});

export const searchArtists = (q, { limit = 25 } = {}) => cached(`dz:s:artist:${norm(q)}:${limit}`, async () => {
  const d = await dz(`/search/artist?q=${enc(q)}&limit=${limit}`);
  return arr(d.data).map((a) => ({ id: a.id, name: a.name, img: a.picture_medium || '', fans: Number(a.nb_fan) || 0 }));
});

export const searchAlbums = (q, { limit = 25 } = {}) => cached(`dz:s:album:${norm(q)}:${limit}`, async () => {
  const d = await dz(`/search/album?q=${enc(q)}&limit=${limit}`);
  return arr(d.data).map((a) => dzAlbum(a));
});

export const searchPlaylists = (q, { limit = 25 } = {}) => cached(`dz:s:playlist:${norm(q)}:${limit}`, async () => {
  const d = await dz(`/search/playlist?q=${enc(q)}&limit=${limit}`);
  return arr(d.data).map((p) => ({
    id: p.id, title: p.title, creator: p.user?.name || '', img: p.picture_medium || '', count: Number(p.nb_tracks) || 0,
  }));
});

export const albumTracks = (album) => cached(`dz:album:${album.id}`, async () => (
  dzTracks(await dz(`/album/${album.id}/tracks?limit=100`), album.img)));

/** `tag` : change la clé de cache (ex. semaine du classement). */
export const playlistTracks = (id, { limit = 100, tag = '' } = {}) => cached(`dz:playlist:${id}:${limit}:${tag}`, async () => (
  dzTracks(await dz(`/playlist/${id}/tracks?limit=${limit}`))));

export const chartTracks = ({ limit = 50, tag = '' } = {}) => cached(`dz:chart:${limit}:${tag}`, async () => (
  dzTracks(await dz(`/chart/0/tracks?limit=${limit}`))));

/** Albums d'un artiste, du plus récent au plus ancien (sans les singles). */
export const artistAlbums = (name, { limit = 60 } = {}) => cached(`dz:albums:${norm(name)}`, async () => {
  const a = await dzArtist(name);
  if (!a) return [];
  const d = await dz(`/artist/${a.id}/albums?limit=${limit}`);
  return arr(d.data).filter((x) => x.record_type !== 'single')
    .sort((x, y) => String(y.release_date).localeCompare(String(x.release_date)))
    .map((x) => dzAlbum(x, a.name));
});

/* ------------------------------------------------------------------------ Entrée */

/**
 * Renvoie l'API de recommandations : Last.fm si une clé est fournie (avec repli sur Deezer en cas
 * de panne réseau), sinon Deezer. Toutes les méthodes sont mises en cache.
 */
export function musicApi({ lastfmKey = '', signal } = {}) {
  const key = lastfmKey.trim();
  const call = async (method, cacheId, arg, limit) => {
    if (key) {
      try {
        return await cached(`lf:${method}:${cacheId}:${limit}`, () => LF[method](arg, { key, signal, limit }));
      } catch (e) {
        if (e.code === 'key' || e.code === 'offline' || signal?.aborted) throw e;
        // Last.fm en panne : on tente Deezer
      }
    }
    return cached(`dz:${method}:${cacheId}:${limit}`, () => DZ[method](arg, { signal, limit }));
  };
  return {
    source: key ? 'Last.fm' : 'Deezer',
    similarArtists: (name, { limit = 12 } = {}) => call('similarArtists', norm(name), name, limit),
    topTracks: (name, { limit = 10 } = {}) => call('topTracks', norm(name), name, limit),
    similarTracks: (t, { limit = 20 } = {}) => call('similarTracks', trackKey(t), t, limit),
    /** Photo d'artiste (Deezer), facultative : renvoie '' en cas d'échec. */
    artistImage: (name) => cached(`dz:img:${norm(name)}`, () => DZ.artistImage(name, { signal })).catch(() => ''),
  };
}
