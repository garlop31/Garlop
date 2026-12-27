import { cached, chartTracks, norm, playlistTracks, searchPlaylists } from './music.js';
import { buildFlow, weekId } from './taste.js';

/**
 * Playlists toutes prêtes : moments de la vie, décennies, Top 50 de la semaine.
 *
 * Elles viennent de playlists publiques Deezer, choisies par recherche (`q`) puis notées : on
 * préfère celles des éditeurs Deezer et d'une taille raisonnable. « Autre sélection » passe à la
 * suivante, et le choix est retenu dans settings.themePick.
 * « Trajet » est personnel : composé avec les goûts de l'utilisateur.
 */
export const MOMENTS = [
  { id: 'trajet', name: 'Trajet domicile-travail', hue: 14, perso: true },
  { id: 'travail', name: 'Travail', hue: 210, q: ['travail concentration', 'focus work'] },
  { id: 'sport', name: 'Sport', hue: 350, q: ['sport motivation', 'workout'] },
  { id: 'roadtrip', name: 'Road trip', hue: 32, q: ['road trip'] },
  { id: 'apero', name: 'Apéro', hue: 45, q: ['apéro'] },
  { id: 'soiree', name: 'Soirée', hue: 290, q: ['soirée', 'party hits'] },
  { id: 'goodmood', name: 'Good mood', hue: 95, q: ['good mood', 'bonne humeur'] },
  { id: 'lecture', name: 'Lecture', hue: 175, q: ['lecture calme', 'reading'] },
  { id: 'detente', name: 'Détente', hue: 195, q: ['détente', 'chill'] },
  { id: 'cuisine', name: 'Cuisine', hue: 25, q: ['cuisine', 'cooking'] },
  { id: 'reveil', name: 'Réveil', hue: 60, q: ['réveil en douceur', 'morning'] },
  { id: 'romantique', name: 'En amoureux', hue: 330, q: ['romantique', 'love songs'] },
];

export const DECADES = [
  { id: 'd70', name: 'Années 70', hue: 28, q: ['années 70', '70s hits'] },
  { id: 'd80', name: 'Années 80', hue: 310, q: ['années 80', '80s hits'] },
  { id: 'd90', name: 'Années 90', hue: 265, q: ['années 90', '90s hits'] },
  { id: 'd00', name: 'Années 2000', hue: 220, q: ['années 2000', '2000s hits'] },
  { id: 'd10', name: 'Années 2010', hue: 165, q: ['années 2010', '2010s hits'] },
  { id: 'd20', name: 'Années 2020', hue: 140, q: ['années 2020', '2020s hits'] },
];

export const TOP50 = { id: 'top50', name: 'Top 50 de la semaine', hue: 5, q: ['Top France'], chart: true, max: 50 };

export const ALL_THEMES = [TOP50, ...MOMENTS, ...DECADES];

const AVOID = /\b(karaoke|enfants?|comptines?|kids|noel|christmas|podcast)\b/;

/** Note une playlist Deezer pour un thème ; -Infinity = inutilisable. */
export function scorePlaylist(p, theme, query, rank) {
  const title = norm(p.title);
  if (p.count < 15 || AVOID.test(title)) return -Infinity;
  let s = -rank * 0.12;
  if (/deezer/i.test(p.creator)) s += 3;
  if (theme.chart) return s + (/deezer charts/i.test(p.creator) ? 5 : 0) + (title === norm(query) ? 5 : 0);
  const words = norm(query).split(' ');
  s += (words.filter((w) => title.split(' ').includes(w)).length / words.length) * 2;
  if (p.count >= 30 && p.count <= 250) s += 1;
  return s;
}

/** Playlists candidates d'un thème, de la meilleure à la moins bonne. */
export async function themeCandidates(theme) {
  const lists = await Promise.all(theme.q.map((q, i) => searchPlaylists(q, { limit: 20 })
    .then((l) => l.map((p, r) => ({ ...p, score: scorePlaylist(p, theme, q, r) - i * 0.5 })))));
  const best = new Map();
  for (const p of lists.flat()) {
    if (p.score > -Infinity && (!best.has(p.id) || best.get(p.id).score < p.score)) best.set(p.id, p);
  }
  return [...best.values()].sort((a, b) => b.score - a.score).slice(0, 8);
}

const empty = (message) => Object.assign(new Error(message), { code: 'empty' });

/**
 * Contenu d'un thème : { tracks, source, pick, nextPick }.
 * `pick` : identifiant de la playlist Deezer retenue par l'utilisateur (sinon la mieux notée).
 */
export async function loadTheme(theme, { pick = null, profile, api } = {}) {
  if (theme.perso) {
    if (!profile.ready) throw empty('Écoute d’abord quelques titres : cette playlist se base sur tes goûts.');
    const tracks = await cached(`perso:${theme.id}:${weekId()}:${pick || 0}`, async () => {
      const list = await buildFlow(profile, api, { size: 25, mix: { known: 0.5, close: 0.4, disco: 0.1 } });
      if (!list.length) throw empty('Pas encore assez d’écoutes pour composer cette playlist.');
      return list;
    });
    return { tracks, source: 'Composée avec tes goûts', pick, nextPick: (pick || 0) + 1 };
  }
  if (theme.chart) {
    const [best] = await themeCandidates(theme).catch(() => []);
    if (best && /deezer charts/i.test(best.creator)) {
      const tracks = await playlistTracks(best.id, { limit: theme.max, tag: weekId() });
      if (tracks.length) return { tracks, source: `« ${best.title} », classement Deezer`, pick: best.id, nextPick: null };
    }
    const tracks = await chartTracks({ limit: theme.max, tag: weekId() });
    if (!tracks.length) throw empty('Classement indisponible pour l’instant.');
    return { tracks, source: 'Classement général Deezer', pick: null, nextPick: null };
  }
  const list = await themeCandidates(theme);
  if (!list.length) throw empty('Aucune playlist trouvée pour ce thème.');
  const i = Math.max(0, list.findIndex((p) => p.id === pick));
  const tracks = await playlistTracks(list[i].id, { limit: 100 });
  return {
    tracks,
    source: `« ${list[i].title} », ${list[i].creator || 'Deezer'}`,
    pick: list[i].id,
    nextPick: list.length > 1 ? list[(i + 1) % list.length].id : null,
  };
}
