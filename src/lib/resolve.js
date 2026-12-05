import { KEYS, loadJSON, saveJSON } from './storage.js';
import { searchYouTube } from './search.js';
import { norm, trackKey, artistKey } from './music.js';

/**
 * « Artiste + titre » → vidéo YouTube, au dernier moment (juste avant la lecture).
 *
 * - Résultat mémorisé (KEYS.resolve) : un titre n'est cherché qu'une fois.
 * - Recherche par les sources gratuites d'abord ; la clé API YouTube (100 unités par
 *   recherche) ne sert qu'en dernier recours.
 * - Un titre introuvable est mémorisé 3 jours pour ne pas le rechercher en boucle.
 */

const DAY = 86_400_000;
const MISS_TTL = 3 * DAY;
const MAX_ENTRIES = 1500;

let mem = null;
let saveTimer = 0;
const inflight = new Map();

function store() {
  if (!mem) mem = loadJSON(KEYS.resolve, {}) || {};
  return mem;
}

function persist() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    const keys = Object.keys(mem);
    if (keys.length > MAX_ENTRIES) {
      keys.sort((a, b) => mem[a].t - mem[b].t).slice(0, keys.length - MAX_ENTRIES).forEach((k) => delete mem[k]);
    }
    saveJSON(KEYS.resolve, mem);
  }, 500);
}

export class NotFoundError extends Error {
  constructor(t) {
    super(`« ${t.title} » introuvable sur YouTube`);
    this.name = 'NotFoundError';
    this.code = 'notfound';
  }
}

/** Version déjà résolue (synchrone) ou le titre tel quel. Sert à l'affichage des miniatures. */
export function withCachedId(t) {
  if (!t || t.id) return t;
  const e = store()[trackKey(t)];
  return e && e.id ? { ...t, id: e.id, duration: t.duration || e.d || 0 } : t;
}

const BAD = /\b(live|en direct|concert|cover|karaoke|karaoké|instrumental|reaction|réaction|8d|slowed|sped up|nightcore|remix|tutorial|tuto|piano version|acoustic)\b/;

/** Note un résultat YouTube par rapport au titre cherché ; meilleure note = choisi. */
export function scoreCandidate(c, t, rank) {
  const want = norm(t.title).split(' ').filter((w) => w.length > 1);
  const hay = `${norm(c.title)} ${norm(c.artist)}`;
  const words = hay.split(' ');
  const hits = want.filter((w) => words.includes(w)).length;
  let s = want.length ? (hits / want.length) * 4 : 0;
  const a = artistKey(t.artist);
  if (a && (hay.includes(a) || a.includes(norm(c.artist)))) s += 2;
  // Sur le texte brut : norm() retire les parenthèses, où se trouvent souvent « (Live) », « (Cover) »…
  const bad = `${c.title} ${c.artist}`.toLowerCase().match(BAD);
  if (bad && !String(t.title).toLowerCase().includes(bad[1])) s -= 2.5;
  if (c.duration) s += c.duration >= 60 && c.duration <= 900 ? 0.5 : -2;
  if (t.duration && c.duration) s += Math.abs(t.duration - c.duration) <= 15 ? 1 : 0;
  return s - rank * 0.15;
}

export function pickBest(candidates, t) {
  let best = null;
  let bestScore = -Infinity;
  candidates.forEach((c, i) => {
    const s = scoreCandidate(c, t, i);
    if (s > bestScore) { best = c; bestScore = s; }
  });
  return bestScore >= 2.5 ? best : null;
}

/**
 * Renvoie le titre avec `id` (vidéo YouTube) et une durée. Lève NotFoundError si introuvable.
 * On garde l'artiste et le titre « propres » de la source (Last.fm / Deezer).
 */
export function resolveTrack(t, { apiKey = '', signal } = {}) {
  if (t.id) return Promise.resolve(t);
  const key = trackKey(t);
  const hit = store()[key];
  if (hit?.id) return Promise.resolve({ ...t, id: hit.id, duration: t.duration || hit.d || 0 });
  if (hit?.miss && Date.now() - hit.t < MISS_TTL) return Promise.reject(new NotFoundError(t));
  if (inflight.has(key)) return inflight.get(key);

  const p = (async () => {
    const { tracks } = await searchYouTube(`${t.artist} ${t.title}`, { apiKey, signal, freeFirst: true });
    const best = pickBest(tracks, t);
    if (!best) {
      store()[key] = { miss: true, t: Date.now() };
      persist();
      throw new NotFoundError(t);
    }
    store()[key] = { id: best.id, d: best.duration || 0, t: Date.now() };
    persist();
    return { ...t, id: best.id, duration: t.duration || best.duration || 0 };
  })().finally(() => inflight.delete(key));
  inflight.set(key, p);
  return p;
}

/** Résout une liste avec peu de requêtes simultanées ; renvoie les titres trouvés (dans l'ordre). */
export async function resolveMany(list, { apiKey, signal, onProgress, concurrency = 3 } = {}) {
  const out = new Array(list.length).fill(null);
  let i = 0;
  let done = 0;
  const worker = async () => {
    while (i < list.length) {
      const k = i++;
      if (signal?.aborted) return;
      try { out[k] = await resolveTrack(list[k], { apiKey, signal }); } catch { /* titre ignoré */ }
      done++;
      onProgress?.(done, list.length);
    }
  };
  await Promise.all(Array.from({ length: concurrency }, worker));
  return out.filter(Boolean);
}
