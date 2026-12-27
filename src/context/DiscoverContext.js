import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { html } from '../lib/html.js';
import { KEYS, loadJSON, saveJSON } from '../lib/storage.js';
import { musicApi, trackKey } from '../lib/music.js';
import { resolveMany, resolveTrack, withCachedId } from '../lib/resolve.js';
import { buildFlow, buildProfile, buildRadio, filterAllowed, weekId } from '../lib/taste.js';
import { useSettings } from './SettingsContext.js';
import { useToast } from './ToastContext.js';
import { useUI } from './UIContext.js';
import { usePlaylists } from './PlaylistsContext.js';
import { useHistory } from './HistoryContext.js';
import { usePlayer } from './PlayerContext.js';

/**
 * Découvertes : profil de goûts, Flow de la semaine (préparé automatiquement le lundi),
 * radio à partir d'un titre, et actions communes (ajout en playlist d'un titre recommandé…).
 */
const Ctx = createContext(null);

export function errorText(e) {
  if (e?.code === 'key') return 'Clé Last.fm refusée : vérifie-la dans les réglages (ou efface-la pour utiliser Deezer).';
  if (e?.code === 'offline') return 'Tu es hors ligne.';
  if (e?.code === 'empty') return e.message;
  return 'Les services de recommandation ne répondent pas. Réessaie un peu plus tard.';
}

function loadFlow() {
  const f = loadJSON(KEYS.flow, null);
  return f && Array.isArray(f.tracks) ? f : null;
}

const frDate = (ms) => new Date(ms).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' });

export function DiscoverProvider({ children }) {
  const { settings } = useSettings();
  const toast = useToast();
  const { setTab, openPicker } = useUI();
  const { playlists, createPlaylist } = usePlaylists();
  const H = useHistory();
  const P = usePlayer();

  const [flow, setFlow] = useState(loadFlow);
  const [flowStatus, setFlowStatus] = useState({ state: 'idle', step: '' }); // idle | building | error
  const [saving, setSaving] = useState(null); // { done, total } pendant « Enregistrer en playlist »

  const profile = useMemo(() => buildProfile({ history: H.history, playlists }), [H.history, playlists]);
  const api = useMemo(() => musicApi({ lastfmKey: settings.lastfmKey }), [settings.lastfmKey]);

  const live = useRef({});
  live.current = { profile, api, flow, settings, P };
  const building = useRef(false);

  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    if (flow) saveJSON(KEYS.flow, flow);
  }, [flow]);

  /** Faux pour un titre refusé (« moins comme ça ») ou un artiste masqué. */
  const allowed = useCallback((t) => filterAllowed([t], profile).length > 0, [profile]);

  const generateFlow = useCallback(async ({ silent = false } = {}) => {
    if (building.current) return false;
    const L = live.current;
    if (!L.profile.ready) {
      if (!silent) toast('Écoute d’abord quelques titres (ou crée une playlist) : le Flow se base sur tes goûts.');
      return false;
    }
    building.current = true;
    setFlowStatus({ state: 'building', step: 'Analyse de tes goûts…' });
    try {
      const previous = (L.flow?.tracks || []).map(trackKey);
      const tracks = await buildFlow(L.profile, L.api, {
        previous,
        onProgress: (step) => setFlowStatus({ state: 'building', step }),
      });
      if (tracks.length < 10) {
        const err = new Error('Pas assez de recommandations pour l’instant : écoute encore quelques titres variés.');
        err.code = 'empty';
        throw err;
      }
      setFlow({ week: weekId(), createdAt: Date.now(), source: L.api.source, tracks });
      setFlowStatus({ state: 'idle', step: '' });
      toast(
        silent ? `Ton Flow de la semaine est prêt (${tracks.length} titres)` : `Flow prêt : ${tracks.length} titres`,
        silent ? { actionLabel: 'Voir', onAction: () => setTab('discover'), duration: 7000 } : {},
      );
      return true;
    } catch (e) {
      setFlowStatus({ state: 'error', step: errorText(e) });
      if (!silent) toast(errorText(e), { duration: 6000 });
      return false;
    } finally {
      building.current = false;
    }
  }, [toast, setTab]);

  // Flow automatique : au lancement et au retour dans l'app, si on a changé de semaine.
  useEffect(() => {
    if (!settings.autoFlow) return undefined;
    let timer = 0;
    const maybe = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        const L = live.current;
        const stale = !L.flow || L.flow.week !== weekId();
        if (stale && L.profile.ready && navigator.onLine !== false && document.visibilityState === 'visible') {
          generateFlow({ silent: true });
        }
      }, 5000);
    };
    maybe();
    const onVis = () => { if (document.visibilityState === 'visible') maybe(); };
    document.addEventListener('visibilitychange', onVis);
    return () => { clearTimeout(timer); document.removeEventListener('visibilitychange', onVis); };
  }, [settings.autoFlow, generateFlow]);

  // Titres du Flow, sans ceux refusés depuis, avec la vidéo si elle est déjà connue
  const flowTracks = useMemo(
    () => (flow ? filterAllowed(flow.tracks, profile).map(withCachedId) : []),
    [flow, profile],
  );

  const resolve = useCallback((t) => resolveTrack(withCachedId(t), { apiKey: live.current.settings.apiKey }), []);

  /** Lance une liste de titres (les vidéos manquantes sont cherchées au fur et à mesure). */
  const playList = useCallback((tracks, start = 0, opts = {}) => {
    live.current.P.playQueue(tracks.map(withCachedId), start, opts);
  }, []);

  const startRadio = useCallback(async (seed) => {
    if (!seed) return;
    const L = live.current;
    toast(`Préparation de la radio « ${seed.artist} »…`, { duration: 2500 });
    try {
      const list = await buildRadio(seed, L.profile, L.api);
      if (!list.length) { toast('Aucune recommandation trouvée pour ce titre.'); return; }
      const cur = live.current.P.track;
      if (cur && trackKey(cur) === trackKey(seed)) live.current.P.setUpcoming(list.map(withCachedId));
      else live.current.P.playQueue([seed, ...list].map(withCachedId), 0, { shuffle: false });
      toast(`Radio « ${seed.artist} » : ${list.length} titres à suivre`);
    } catch (e) {
      toast(errorText(e), { duration: 6000 });
    }
  }, [toast]);

  /** « + » sur un titre recommandé : on trouve d'abord sa vidéo (une playlist contient des vidéos). */
  const addToPlaylist = useCallback(async (t) => {
    try {
      openPicker(await resolve(t));
    } catch (e) {
      toast(e.code === 'notfound' ? e.message : 'Recherche de la vidéo impossible pour l’instant.');
    }
  }, [openPicker, resolve, toast]);

  /** Enregistre une liste de titres recommandés en playlist (cherche les vidéos manquantes). */
  const savePlaylist = useCallback(async (name, list) => {
    if (!list.length || saving) return;
    setSaving({ done: 0, total: list.length });
    try {
      const found = await resolveMany(list.map(withCachedId), {
        apiKey: live.current.settings.apiKey,
        onProgress: (done, total) => setSaving({ done, total }),
      });
      if (!found.length) { toast('Aucune vidéo trouvée : réessaie plus tard.'); return; }
      // Deux titres peuvent mener à la même vidéo : une playlist ne la contient qu'une fois.
      const unique = [...new Map(found.map((t) => [t.id, t])).values()];
      createPlaylist(name.slice(0, 60), unique);
      const lost = list.length - found.length;
      toast(`Playlist « ${name} » créée (${unique.length} titres${lost ? `, ${lost} introuvable${lost > 1 ? 's' : ''}` : ''})`);
    } finally {
      setSaving(null);
    }
  }, [saving, createPlaylist, toast]);

  const saveFlowAsPlaylist = useCallback(
    () => savePlaylist(`Flow du ${frDate(flow?.createdAt || Date.now())}`, flowTracks),
    [savePlaylist, flow, flowTracks],
  );

  /** « Moins comme ça » : retiré des recommandations ; passe au suivant si c'est le titre en cours. */
  const dislikeTrack = useCallback((t) => {
    H.dislike(t);
    const cur = live.current.P.track;
    if (cur && trackKey(cur) === trackKey(t)) live.current.P.next();
    toast('Noté : moins de titres comme celui-ci', { actionLabel: 'Annuler', onAction: () => H.undoDislike(t) });
  }, [H, toast]);

  /** Import de sauvegarde : on garde le Flow le plus récent. */
  const importFlow = useCallback((f) => {
    if (f && Array.isArray(f.tracks)) setFlow((cur) => (!cur || (f.createdAt || 0) > (cur.createdAt || 0) ? f : cur));
  }, []);

  const likeTrack = useCallback((t) => {
    const liked = H.toggleLike(t);
    toast(liked ? 'Ajouté à tes coups de cœur' : 'Retiré de tes coups de cœur');
  }, [H, toast]);

  const value = useMemo(() => ({
    profile, api, allowed, flow, flowTracks, flowStatus, generateFlow, saving, savePlaylist, saveFlowAsPlaylist,
    resolve, playList, startRadio, addToPlaylist, dislikeTrack, likeTrack, importFlow,
  }), [profile, api, allowed, flow, flowTracks, flowStatus, generateFlow, saving, savePlaylist, saveFlowAsPlaylist,
    resolve, playList, startRadio, addToPlaylist, dislikeTrack, likeTrack, importFlow]);

  return html`<${Ctx.Provider} value=${value}>${children}<//>`;
}

export const useDiscover = () => useContext(Ctx);
