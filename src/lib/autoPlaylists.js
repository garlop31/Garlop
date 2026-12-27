import { trackKey } from './music.js';

/**
 * Playlists calculées automatiquement à partir des données de l'utilisateur (fonctions pures).
 * Un même morceau trouvé sous deux vidéos différentes n'apparaît qu'une fois (trackKey).
 */
export const TOP_SIZE = 15;

/** Coups de cœur, du plus récent au plus ancien. */
export const likedTracks = (history) => [...(history.likes || [])].reverse();

/** Tous les coups de cœur + tous les titres des playlists, sans doublon. */
export function allMyTracks(history, playlists) {
  const seen = new Map();
  for (const t of [...likedTracks(history), ...playlists.flatMap((p) => p.tracks || [])]) {
    const k = trackKey(t);
    if (!seen.has(k)) seen.set(k, t);
  }
  return [...seen.values()];
}

/** Titres les plus écoutés (écoutes zappées exclues) ; à égalité, le plus récent d'abord. */
export function mostPlayed(history, size = TOP_SIZE) {
  const m = new Map();
  for (const p of history.plays || []) {
    if (p.skip) continue;
    const k = trackKey(p);
    const e = m.get(k) || { n: 0, last: 0, track: p };
    e.n += 1;
    if ((p.at || 0) >= e.last) { e.last = p.at || 0; e.track = p; }
    m.set(k, e);
  }
  return [...m.values()]
    .sort((a, b) => b.n - a.n || b.last - a.last)
    .slice(0, size)
    .map(({ track: { id, title, artist, duration, img }, n }) => ({ id, title, artist, duration, ...(img ? { img } : {}), n }));
}
