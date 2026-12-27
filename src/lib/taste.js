import { artistKey, primaryArtist, trackKey } from './music.js';

/**
 * Goûts de l'utilisateur et génération des listes (Flow de la semaine, radio).
 * Tout est calculé sur l'appareil, à partir de :
 *  - l'historique d'écoute (un titre compte après 30 s ; un titre zappé avant compte « en moins »),
 *  - les playlists,
 *  - les « J'aime » et « Moins comme ça ».
 */

const DAY = 86_400_000;
export const FLOW_SIZE = 50;
export const FLOW_MIX = { close: 0.6, disco: 0.3, known: 0.1 }; // proches / découvertes / déjà aimés

/** Identifiant de semaine : date du lundi (heure locale), ex. « 2026-11-30 ». */
export function weekId(d = new Date()) {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
}

export const EMPTY_HISTORY = { plays: [], likes: [], dislikes: [], hidden: [] };

/**
 * Profil de goûts.
 * history : { plays: [{id,title,artist,duration,at,skip?}], likes: [track+at], dislikes: [{key,title,artist,at}], hidden: [{key,name}] }
 */
export function buildProfile({ history = EMPTY_HISTORY, playlists = [], now = Date.now() } = {}) {
  const artists = new Map();
  const tracks = new Map();

  const bump = (name, w) => {
    const display = primaryArtist(name || '');
    const k = artistKey(display);
    if (!k || k === 'youtube') return null;
    const a = artists.get(k) || { name: display, key: k, weight: 0, plays: 0 };
    a.weight += w;
    artists.set(k, a);
    return a;
  };
  const entry = (t) => {
    const k = trackKey(t);
    let e = tracks.get(k);
    if (!e) { e = { key: k, track: t, plays: 0, last: 0, score: 0 }; tracks.set(k, e); }
    if (t.id && !e.track.id) e.track = t;
    return e;
  };

  for (const p of history.plays || []) {
    const w = 0.5 ** ((now - (p.at || now)) / (30 * DAY)); // une écoute perd la moitié de son poids en 30 jours
    if (p.skip) { bump(p.artist, -0.35 * w); continue; }
    const a = bump(p.artist, w);
    if (a) a.plays++;
    const e = entry(p);
    e.plays++;
    e.last = Math.max(e.last, p.at || 0);
    e.score += w;
  }
  for (const pl of playlists) {
    for (const t of pl.tracks || []) {
      bump(t.artist, 0.6);
      const e = entry(t);
      e.inPlaylist = true;
      e.score += 0.6;
    }
  }
  for (const l of history.likes || []) {
    bump(l.artist, 3);
    const e = entry(l);
    e.liked = true;
    e.score += 3;
  }
  for (const d of history.dislikes || []) bump(d.artist, -1.5);

  const hidden = new Set((history.hidden || []).map((h) => h.key));
  const disliked = new Set((history.dislikes || []).map((d) => d.key));
  const allowed = (t) => !disliked.has(trackKey(t)) && !hidden.has(artistKey(t.artist));

  const ranked = [...artists.values()]
    .filter((a) => a.weight > 0.2 && !hidden.has(a.key))
    .sort((a, b) => b.weight - a.weight);

  const favorites = [...tracks.values()]
    .filter((e) => e.track.id && allowed(e.track) && (e.liked || e.inPlaylist || e.plays >= 2))
    .sort((a, b) => b.score - a.score)
    .map((e) => e.track);

  // Titres récents (sans doublon), du plus récent au plus ancien
  const seen = new Set();
  const recent = [];
  const plays = history.plays || [];
  for (let i = plays.length - 1; i >= 0 && recent.length < 12; i--) {
    const p = plays[i];
    const k = trackKey(p);
    if (p.skip || seen.has(k) || !allowed(p)) continue;
    seen.add(k);
    recent.push(p);
  }

  return {
    artists: ranked,
    knownArtists: new Set(artists.keys()),
    knownTracks: new Set(tracks.keys()),
    favorites,
    recent,
    hidden,
    disliked,
    ready: ranked.length > 0,
  };
}

/* ------------------------------------------------------------------- Sélection */

const safe = (p) => Promise.resolve(p).catch((e) => {
  if (e?.code === 'key' || e?.code === 'offline') throw e; // erreurs à montrer à l'utilisateur
  return [];
});

const slim = (t, src) => ({
  id: t.id || null, title: t.title, artist: t.artist, duration: t.duration || 0, img: t.img || '', ...(src ? { src } : {}),
});

/** Sélecteur : évite doublons, artistes masqués, titres refusés, et limite le nombre de titres par artiste. */
function selector(profile, { previous = new Set(), exclude = [] } = {}) {
  const used = new Set(exclude);
  const perArtist = new Map();
  const out = [];
  const ok = (t, cap, excludeKnown) => {
    if (!t?.title || !t?.artist) return false;
    const k = trackKey(t);
    const a = artistKey(t.artist);
    if (used.has(k) || profile.hidden.has(a) || profile.disliked.has(k)) return false;
    if (excludeKnown && profile.knownTracks.has(k)) return false;
    return (perArtist.get(a) || 0) < cap;
  };
  return {
    out,
    /** Prend jusqu'à n titres du pool, par score avec une part de hasard. */
    pick(pool, n, src, { cap = 2, excludeKnown = true } = {}) {
      if (n <= 0) return 0;
      const ranked = pool
        .map((t) => ({ t, r: (t.score ?? 0.5) * (0.55 + Math.random() * 0.9) * (previous.has(trackKey(t)) ? 0.3 : 1) }))
        .sort((a, b) => b.r - a.r);
      let c = 0;
      for (const { t } of ranked) {
        if (c >= n) break;
        if (!ok(t, cap, excludeKnown)) continue;
        used.add(trackKey(t));
        const a = artistKey(t.artist);
        perArtist.set(a, (perArtist.get(a) || 0) + 1);
        out.push(slim(t, src));
        c++;
      }
      return c;
    },
  };
}

/** Mélange les sources selon les proportions voulues, puis évite deux titres d'affilée du même artiste. */
export function arrange(tracks, mix = FLOW_MIX) {
  const bySrc = {};
  for (const t of tracks) (bySrc[t.src || 'close'] ||= []).push(t);
  const srcs = Object.keys(bySrc);
  const placed = Object.fromEntries(srcs.map((s) => [s, 0]));
  const out = [];
  while (out.length < tracks.length) {
    let best = null;
    let deficit = -Infinity;
    for (const s of srcs) {
      if (!bySrc[s].length) continue;
      const d = (mix[s] ?? 0.1) * (out.length + 1) - placed[s];
      if (d > deficit) { deficit = d; best = s; }
    }
    out.push(bySrc[best].shift());
    placed[best]++;
  }
  for (let i = 1; i < out.length; i++) {
    if (artistKey(out[i].artist) !== artistKey(out[i - 1].artist)) continue;
    const prev = artistKey(out[i - 1].artist);
    const j = out.findIndex((t, k) => k > i && artistKey(t.artist) !== prev
      && (k === i + 1 || artistKey(out[k - 1].artist) !== prev) // ne pas recréer de doublon autour de k
      && (k + 1 >= out.length || artistKey(out[k + 1].artist) !== prev));
    if (j > 0) [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * Artistes à découvrir : artistes similaires à tes artistes favoris, que tu n'écoutes pas encore.
 * Renvoie [{ name, img, score, because }].
 */
export async function discoverArtists(profile, api, { seeds = 6, limit = 12 } = {}) {
  const top = profile.artists.slice(0, seeds);
  if (!top.length) return [];
  const maxW = top[0].weight;
  const lists = await Promise.all(top.map((a) => safe(api.similarArtists(a.name, { limit: 15 }))
    .then((list) => list.map((x, r) => ({ ...x, seed: a, score: (x.match || 1 - r / 16) * (0.4 + 0.6 * a.weight / maxW) })))));
  const agg = new Map();
  for (const x of lists.flat()) {
    const k = artistKey(x.name);
    if (!k || profile.knownArtists.has(k) || profile.hidden.has(k)) continue;
    const e = agg.get(k) || { name: x.name, img: x.img || '', score: 0, because: x.seed.name };
    e.score += x.score;
    if (!e.img && x.img) e.img = x.img;
    agg.set(k, e);
  }
  // Tour à tour par artiste d'origine : des suggestions variées, pas seulement autour de l'artiste n°1
  const groups = new Map(top.map((a) => [a.name, []]));
  for (const e of [...agg.values()].sort((a, b) => b.score - a.score)) groups.get(e.because)?.push(e);
  const out = [];
  while (out.length < limit && [...groups.values()].some((g) => g.length)) {
    for (const g of groups.values()) if (g.length && out.length < limit) out.push(g.shift());
  }
  return out;
}

/**
 * Flow de la semaine : ~60 % de titres proches de tes goûts, ~30 % de découvertes,
 * ~10 % de titres que tu aimes déjà. `previous` : clés du Flow précédent (moins de répétitions).
 */
export async function buildFlow(profile, api, { size = FLOW_SIZE, previous = [], mix = FLOW_MIX, onProgress } = {}) {
  if (!profile.ready) return [];
  const seeds = profile.artists.slice(0, 8);
  const maxW = seeds[0].weight;
  const step = (label) => onProgress?.(label);

  step('Titres proches de tes écoutes…');
  const recentSeeds = profile.recent.slice(0, 6);
  const sim = await Promise.all(recentSeeds.map((t, i) => safe(api.similarTracks(t, { limit: 25 }))
    .then((list) => list.map((x, r) => ({ ...x, score: (x.match || 1 - r / 26) * (1 - i * 0.08) })))));
  const seedTop = await Promise.all(seeds.slice(0, 5).map((a) => safe(api.topTracks(a.name, { limit: 12 }))
    .then((list) => list.map((x, r) => ({ ...x, score: 0.75 * (1 - r / 14) * (0.4 + 0.6 * a.weight / maxW) })))));
  const close = [...sim.flat(), ...seedTop.flat()];

  step('Recherche d’artistes à découvrir…');
  const newArtists = await discoverArtists(profile, api, { seeds: 8, limit: 14 });
  const best = newArtists[0]?.score || 1;
  const discoTop = await Promise.all(newArtists.map((a) => safe(api.topTracks(a.name, { limit: 6 }))
    .then((list) => list.map((x, r) => ({ ...x, img: x.img || a.img, score: (a.score / best) * (1 - r / 8) })))));
  const disco = discoTop.flat();

  step('Assemblage du Flow…');
  const known = profile.favorites.map((t, r) => ({ ...t, score: 1 - r / (profile.favorites.length + 1) }));
  const sel = selector(profile, { previous: new Set(previous) });
  const want = {
    known: Math.round(size * mix.known),
    disco: Math.round(size * mix.disco),
  };
  want.close = size - want.known - want.disco;

  sel.pick(known, want.known, 'known', { excludeKnown: false, cap: 2 });
  sel.pick(close, want.close, 'close');
  sel.pick(disco, want.disco, 'disco');
  // Pas assez de titres dans une catégorie : on complète avec les autres
  const missing = () => size - sel.out.length;
  sel.pick(disco, missing(), 'disco');
  sel.pick(close, missing(), 'close');
  sel.pick([...close, ...disco], missing(), 'close', { cap: 3 });
  sel.pick(known, missing(), 'known', { excludeKnown: false, cap: 2 });

  return arrange(sel.out, mix);
}

/**
 * Radio à partir d'un titre : titres similaires + titres phares de l'artiste et d'artistes proches.
 * Le titre de départ n'est pas inclus (il est déjà en lecture ou ajouté en tête par l'appelant).
 */
export async function buildRadio(seed, profile, api, { size = 30 } = {}) {
  const artist = primaryArtist(seed.artist);
  const [sim, top, simArtists] = await Promise.all([
    safe(api.similarTracks(seed, { limit: 40 })),
    safe(api.topTracks(artist, { limit: 10 })),
    safe(api.similarArtists(artist, { limit: 8 })),
  ]);
  const more = await Promise.all(simArtists.slice(0, 5).map((a, i) => safe(api.topTracks(a.name, { limit: 5 }))
    .then((list) => list.map((x, r) => ({ ...x, score: 0.7 * (1 - i * 0.08) * (1 - r / 7) })))));
  const pool = [
    ...sim.map((x, r) => ({ ...x, score: x.match || 1 - r / 41 })),
    ...top.map((x, r) => ({ ...x, score: 0.65 * (1 - r / 12) })),
    ...more.flat(),
  ];
  const sel = selector(profile, { exclude: [trackKey(seed)] });
  sel.pick(pool, size, 'radio', { cap: 3, excludeKnown: false });
  return arrange(sel.out, { radio: 1 });
}

/** Retire les titres refusés / artistes masqués d'une liste déjà générée (ex. Flow après un « Moins comme ça »). */
export function filterAllowed(list, profile) {
  return list.filter((t) => !profile.disliked.has(trackKey(t)) && !profile.hidden.has(artistKey(t.artist)));
}
