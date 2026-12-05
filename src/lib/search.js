import { CONFIG } from '../config.js';
import { makeTrack, parseISODuration, extractVideoId } from './utils.js';

/**
 * Recherche musicale — résultats exclusivement YouTube.
 *
 *  1. Avec une clé : API YouTube Data v3 (search.list + videos.list pour les durées).
 *  2. Sans clé : fournisseurs de secours essayés dans l'ordre (config.FALLBACK_ORDER) :
 *       - Piped / Invidious : API publiques de recherche YouTube (CORS ouvert),
 *       - DuckDuckGo : « site:youtube.com <mots> » via un proxy CORS.
 *     Ces services publics sont gratuits mais peuvent tomber : la clé API est plus fiable.
 *
 * searchYouTube() renvoie { tracks, source } ou lève une SearchError (code : offline,
 * quota, key, network).
 */

export class SearchError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'SearchError';
    this.code = code;
  }
}

const cache = new Map(); // mémoire de session : évite de consommer du quota pour rien

/** fetch avec délai maximal ; se désabonne proprement du signal externe. */
function fetchWithTimeout(url, { signal, timeout = CONFIG.REQUEST_TIMEOUT_MS } = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeout);
  const onAbort = () => ctrl.abort();
  if (signal) {
    if (signal.aborted) ctrl.abort();
    else signal.addEventListener('abort', onAbort, { once: true });
  }
  return fetch(url, { signal: ctrl.signal }).finally(() => {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  });
}

/** Essaie chaque base tour à tour ; relance immédiatement si l'utilisateur a annulé. */
async function firstSuccess(bases, fn, signal) {
  let lastError;
  for (const base of bases) {
    try {
      return await fn(base);
    } catch (e) {
      if (signal?.aborted) throw e;
      lastError = e;
    }
  }
  throw lastError || new Error('Aucune source disponible');
}

/* ------------------------------------------------------------------ API YouTube */

async function viaYouTubeAPI(q, { apiKey, signal }) {
  const params = new URLSearchParams({
    part: 'snippet',
    type: 'video',
    maxResults: String(CONFIG.MAX_RESULTS),
    q,
    videoEmbeddable: 'true',
    videoSyndicated: 'true',
    key: apiKey,
  });
  const res = await fetchWithTimeout(`https://www.googleapis.com/youtube/v3/search?${params}`, { signal });
  const data = await res.json().catch(() => ({}));

  if (!res.ok) {
    const reason = data?.error?.errors?.[0]?.reason || '';
    if (['quotaExceeded', 'dailyLimitExceeded', 'rateLimitExceeded'].includes(reason)) {
      throw new SearchError('quota', 'Quota quotidien de l’API YouTube épuisé.');
    }
    if (res.status === 400 || res.status === 403) {
      throw new SearchError('key', data?.error?.message || 'Clé API refusée par YouTube.');
    }
    throw new SearchError('network', `Erreur de l’API YouTube (${res.status}).`);
  }

  const items = (data.items || []).filter((i) => i.id?.videoId);
  const durations = {};
  if (items.length) {
    try {
      const p2 = new URLSearchParams({
        part: 'contentDetails',
        id: items.map((i) => i.id.videoId).join(','),
        key: apiKey,
      });
      const r2 = await fetchWithTimeout(`https://www.googleapis.com/youtube/v3/videos?${p2}`, { signal });
      if (r2.ok) {
        const d2 = await r2.json();
        for (const v of d2.items || []) durations[v.id] = parseISODuration(v.contentDetails?.duration);
      }
    } catch (e) {
      if (signal?.aborted) throw e; // les durées sont facultatives
    }
  }
  return items.map((i) =>
    makeTrack({
      id: i.id.videoId,
      title: i.snippet.title,
      channel: i.snippet.channelTitle,
      duration: durations[i.id.videoId] || 0,
    })
  );
}

/* ------------------------------------------------------------ Fournisseurs de secours */

function viaPiped(q, { signal }) {
  return firstSuccess(
    CONFIG.PIPED_INSTANCES,
    async (base) => {
      const res = await fetchWithTimeout(`${base}/search?q=${encodeURIComponent(q)}&filter=videos`, { signal });
      if (!res.ok) throw new Error(`Piped ${res.status}`);
      const data = await res.json();
      if (!Array.isArray(data.items)) throw new Error('Réponse Piped invalide');
      return data.items
        .filter((i) => typeof i.url === 'string' && i.url.startsWith('/watch') && i.duration > 0)
        .map((i) => {
          const id = new URLSearchParams(i.url.split('?')[1] || '').get('v');
          return id ? makeTrack({ id, title: i.title, channel: i.uploaderName, duration: i.duration }) : null;
        })
        .filter(Boolean);
    },
    signal
  );
}

function viaInvidious(q, { signal }) {
  return firstSuccess(
    CONFIG.INVIDIOUS_INSTANCES,
    async (base) => {
      const res = await fetchWithTimeout(`${base}/api/v1/search?q=${encodeURIComponent(q)}&type=video`, { signal });
      if (!res.ok) throw new Error(`Invidious ${res.status}`);
      const data = await res.json();
      if (!Array.isArray(data)) throw new Error('Réponse Invidious invalide');
      return data
        .filter((v) => v.type === 'video' && v.videoId)
        .map((v) => makeTrack({ id: v.videoId, title: v.title, channel: v.author, duration: v.lengthSeconds }));
    },
    signal
  );
}

function viaDuckDuckGo(q, { signal }) {
  const target = `https://html.duckduckgo.com/html/?q=${encodeURIComponent('site:youtube.com ' + q)}`;
  return firstSuccess(
    CONFIG.CORS_PROXIES,
    async (proxy) => {
      const res = await fetchWithTimeout(proxy + encodeURIComponent(target), { signal });
      if (!res.ok) throw new Error(`Proxy ${res.status}`);
      const text = await res.text();
      const doc = new DOMParser().parseFromString(text, 'text/html'); // analyse seule, rien n'est exécuté
      const seen = new Set();
      const out = [];
      doc.querySelectorAll('a.result__a').forEach((a) => {
        const href = a.getAttribute('href') || '';
        let real = href;
        try {
          real = new URL(href, 'https://duckduckgo.com').searchParams.get('uddg') || href;
        } catch { /* on garde href */ }
        const id = extractVideoId(real);
        if (!id || seen.has(id)) return;
        seen.add(id);
        const title = a.textContent.replace(/\s*[-–]\s*YouTube\s*$/i, '').trim();
        out.push(makeTrack({ id, title, channel: 'YouTube' }));
      });
      if (!out.length && /anomaly|captcha|challenge/i.test(text)) throw new Error('DuckDuckGo bloque la requête');
      return out;
    },
    signal
  );
}

const FALLBACKS = {
  piped: ['Piped', viaPiped],
  invidious: ['Invidious', viaInvidious],
  duckduckgo: ['DuckDuckGo', viaDuckDuckGo],
};

async function freeSearch(q, { signal }) {
  let anyOk = false;
  for (const name of CONFIG.FALLBACK_ORDER) {
    const [label, fn] = FALLBACKS[name];
    try {
      const tracks = await fn(q, { signal });
      anyOk = true;
      if (tracks.length) return { tracks, source: `YouTube via ${label}` };
    } catch (e) {
      if (signal?.aborted) throw e;
    }
  }
  if (anyOk) return { tracks: [], source: 'YouTube' };
  throw new SearchError('network', 'Aucune source de recherche n’a répondu.');
}

/* ------------------------------------------------------------------------ Entrée */

/**
 * `freeFirst` : essaie d'abord les sources gratuites et n'utilise la clé qu'en dernier recours
 * (utilisé pour retrouver les titres du Flow / des découvertes sans brûler le quota).
 */
export async function searchYouTube(query, { apiKey = '', signal, freeFirst = false } = {}) {
  const q = query.trim();
  if (freeFirst && apiKey) {
    try {
      const r = await searchYouTube(q, { signal });
      if (r.tracks.length) return r;
    } catch (e) {
      if (signal?.aborted || e.code === 'offline') throw e;
    }
    return searchYouTube(q, { apiKey, signal });
  }
  const key = `${apiKey ? 'api' : 'free'}:${q.toLowerCase()}`;
  if (cache.has(key)) return cache.get(key);

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new SearchError('offline', 'Tu es hors ligne.');
  }

  let result;
  try {
    result = apiKey
      ? { tracks: await viaYouTubeAPI(q, { apiKey, signal }), source: 'API YouTube' }
      : await freeSearch(q, { signal });
  } catch (e) {
    if (e instanceof SearchError || signal?.aborted) throw e;
    throw new SearchError('network', e.message || 'Échec réseau.');
  }

  if (result.tracks.length) {
    cache.set(key, result);
    if (cache.size > 40) cache.delete(cache.keys().next().value);
  }
  return result;
}
