/** Fonctions utilitaires pures. */

export const uid = () =>
  Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

/** 83 -> "1:23", 3725 -> "1:02:05" */
export function formatTime(sec) {
  if (!Number.isFinite(sec) || sec < 0) sec = 0;
  sec = Math.floor(sec);
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  const ss = String(s).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

/** Durée totale lisible : "1 h 12 min", "42 min", "—". */
export function formatTotal(sec) {
  if (!sec) return '';
  const h = Math.floor(sec / 3600);
  const m = Math.round((sec % 3600) / 60);
  if (h) return `${h} h ${String(m).padStart(2, '0')} min`;
  return `${Math.max(1, m)} min`;
}

/** Décode les entités HTML renvoyées par l'API (&amp; &#39; …) sans exécuter de HTML. */
export function decodeEntities(str = '') {
  const t = document.createElement('textarea');
  t.innerHTML = str;
  return t.value;
}

export const thumbUrl = (id, quality = 'mqdefault') => `https://i.ytimg.com/vi/${id}/${quality}.jpg`;
export const youtubeUrl = (id) => `https://www.youtube.com/watch?v=${id}`;
/** Lien secondaire (nouvel onglet) : DuckDuckGo avec l'URL YouTube encodée. */
export const duckLink = (id) => `https://duckduckgo.com/?q=${encodeURIComponent(youtubeUrl(id))}`;

/** "PT4M13S" -> 253 */
export function parseISODuration(iso) {
  const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(iso || '');
  if (!m) return 0;
  const [, d = 0, h = 0, mi = 0, s = 0] = m;
  return +d * 86400 + +h * 3600 + +mi * 60 + +s;
}

/** Extrait l'identifiant d'une URL YouTube (watch, youtu.be, embed, shorts). */
export function extractVideoId(url = '') {
  const m =
    /(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([\w-]{11})/.exec(url);
  return m ? m[1] : null;
}

const NOISE =
  /\s*[([【][^)\]】]*(official|officiel|lyrics?|paroles|audio|video|vidéo|clip|visuali[sz]er|remaster|hd|4k)[^)\]】]*[)\]】]/gi;

/**
 * Construit un titre « propre » à partir des métadonnées brutes YouTube.
 * - retire « (Official Video) », « [Lyrics] »…
 * - « Artiste - Titre » dans le titre prime sur le nom de la chaîne.
 */
export function makeTrack({ id, title, channel = '', duration = 0 }) {
  const raw = decodeEntities(title || '').trim();
  let name = raw.replace(NOISE, '').replace(/\s+/g, ' ').trim() || raw;
  let artist = decodeEntities(channel)
    .replace(/\s*-\s*Topic$/i, '')
    .replace(/VEVO$/i, '')
    .trim();
  const m = /^(.{1,60}?)\s[-–—]\s(.+)$/.exec(name);
  if (m) {
    artist = m[1].trim();
    name = m[2].trim();
  }
  return { id, title: name || raw, artist: artist || 'YouTube', duration: duration || 0 };
}

export function shuffleArray(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
