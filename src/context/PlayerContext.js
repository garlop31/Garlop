import {
  createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState,
} from 'react';
import { html } from '../lib/html.js';
import { CONFIG } from '../config.js';
import { KEYS, loadJSON, saveJSON } from '../lib/storage.js';
import { clamp, shuffleArray } from '../lib/utils.js';
import { loadYouTubeAPI } from '../lib/youtubeApi.js';
import { resolveTrack, withCachedId } from '../lib/resolve.js';
import {
  registerMediaHandlers, setMediaMetadata, setMediaPlaybackState, setMediaPosition,
} from '../lib/mediaSession.js';
import { createSilentAudio } from '../lib/silence.js';
import { getCoverUrl, getFileUrl, isLocalId, trimUrls } from '../lib/files.js';
import { createLocalPlayer } from '../lib/localPlayer.js';
import { useSettings } from './SettingsContext.js';
import { useToast } from './ToastContext.js';
import { useHistory } from './HistoryContext.js';

/**
 * ╔══════════════════════════════════════════════════════════════════════════╗
 * ║ Moteur de lecture                                                        ║
 * ║  - file d'attente (queue) + ordre de lecture (order) + position (pos)    ║
 * ║  - un SEUL lecteur YouTube IFrame actif (mode PiP : voir freshen) ; hôte ║
 * ║    fourni par le composant Dock (hostRef), React n'y touche pas.         ║
 * ║  - Media Session, reprise après interruption, audio silencieux.          ║
 * ║ Deux contextes : l'état « lent » (titre, lecture…) et le temps (500 ms), ║
 * ║ pour ne pas re-rendre toute l'app deux fois par seconde.                 ║
 * ╚══════════════════════════════════════════════════════════════════════════╝
 */

const StateCtx = createContext(null);
const TimeCtx = createContext({ current: 0, duration: 0 });

/* ----------------------------------------------------------- File d'attente (pur) */

const EMPTY = {
  queue: [], order: [], pos: -1, shuffle: false, repeat: 'off', // 'off' | 'all' | 'one'
  nonce: 0,      // incrémenté à chaque « charge ce titre » (même titre rejoué = nouvelle valeur)
  startAt: 0,    // seconde de départ
  autoplay: true,
};

/** Ordre de lecture : naturel, ou aléatoire avec `first` en tête. */
function buildOrder(n, shuffle, first) {
  const idx = Array.from({ length: n }, (_, i) => i);
  if (!shuffle) return idx;
  const rest = shuffleArray(idx.filter((i) => i !== first));
  return first >= 0 && first < n ? [first, ...rest] : rest;
}

/** Position suivante dans `order`, ou null si la file est terminée. */
export function nextPos(s, auto) {
  if (s.pos < 0) return null;
  if (auto && s.repeat === 'one') return s.pos;
  if (s.pos + 1 < s.order.length) return s.pos + 1;
  if (s.repeat === 'all') return 0;
  return null;
}

function prevPos(s) {
  if (s.pos > 0) return s.pos - 1;
  return s.repeat === 'all' && s.order.length ? s.order.length - 1 : 0;
}

function reducer(s, a) {
  switch (a.type) {
    case 'PLAY_QUEUE': {
      const shuffle = a.shuffle ?? s.shuffle;
      const n = a.tracks.length;
      const start = clamp(a.start || 0, 0, n - 1);
      const order = buildOrder(n, shuffle, start);
      return {
        ...s, queue: a.tracks, order, pos: shuffle ? 0 : start, shuffle,
        nonce: s.nonce + 1, startAt: 0, autoplay: true,
      };
    }
    case 'NEXT': {
      const p = nextPos(s, a.auto);
      return p == null ? s : { ...s, pos: p, nonce: s.nonce + 1, startAt: 0, autoplay: true };
    }
    case 'PREV':
      return { ...s, pos: prevPos(s), nonce: s.nonce + 1, startAt: 0, autoplay: true };
    case 'GO':
      return { ...s, pos: a.pos, nonce: s.nonce + 1, startAt: 0, autoplay: true };
    case 'TOGGLE_SHUFFLE': {
      const shuffle = !s.shuffle;
      if (!s.queue.length) return { ...s, shuffle };
      const cur = s.order[s.pos];
      return { ...s, shuffle, order: buildOrder(s.queue.length, shuffle, cur), pos: shuffle ? 0 : cur };
    }
    case 'RESOLVE': {
      // Un titre « artiste + titre » (Flow, Découvrir, radio) a trouvé sa vidéo YouTube.
      const cur = s.queue[a.index];
      if (!cur || cur.title !== a.track.title || cur.artist !== a.track.artist) return s; // file remplacée entre-temps
      const queue = s.queue.slice();
      queue[a.index] = a.track;
      return a.load ? { ...s, queue, nonce: s.nonce + 1 } : { ...s, queue };
    }
    case 'SET_UPCOMING': {
      // Remplace la suite de la file sans interrompre le titre en cours (radio).
      const cur = s.pos >= 0 ? s.queue[s.order[s.pos]] : null;
      if (!cur) return s;
      const queue = [cur, ...a.tracks];
      return { ...s, queue, order: queue.map((_, i) => i), pos: 0, shuffle: false };
    }
    case 'CYCLE_REPEAT':
      return { ...s, repeat: s.repeat === 'off' ? 'all' : s.repeat === 'all' ? 'one' : 'off' };
    default:
      return s;
  }
}

/** Exposé pour les tests unitaires. */
export const __test = { reducer, EMPTY, buildOrder };

/** Restaure la dernière session (file + position), SANS lancer la lecture. */
function init() {
  const sess = loadJSON(KEYS.session, null);
  if (sess && Array.isArray(sess.queue) && sess.queue.length && Array.isArray(sess.order)
      && sess.order.length === sess.queue.length && sess.pos >= 0 && sess.pos < sess.order.length) {
    return {
      ...EMPTY,
      queue: sess.queue, order: sess.order, pos: sess.pos,
      shuffle: !!sess.shuffle, repeat: sess.repeat || 'off',
      nonce: 1, autoplay: false, startAt: Number(loadJSON(KEYS.position, 0)) || 0,
    };
  }
  return EMPTY;
}

const ERROR_MESSAGES = {
  2: 'Identifiant de vidéo invalide',
  5: 'Erreur du lecteur HTML5',
  100: 'Vidéo introuvable ou privée',
  101: 'Lecture intégrée interdite pour cette vidéo',
  150: 'Lecture intégrée interdite pour cette vidéo',
  153: 'Le lecteur exige une page servie en http(s), pas en file://',
  notfound: 'Titre introuvable sur YouTube',
  nofile: 'Fichier absent de cet appareil : réimporte-le dans Playlists › Mes fichiers',
};

/** Durée d'écoute à partir de laquelle un titre compte dans l'historique. */
const LISTEN_MIN_S = 30;

/* ------------------------------------------------------------------- Provider */

export function PlayerProvider({ children }) {
  const { settings } = useSettings();
  const toast = useToast();
  const { recordListen } = useHistory();
  const [state, dispatch] = useReducer(reducer, undefined, init);

  const [ready, setReady] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [apiError, setApiError] = useState(null);
  const [playing, setPlaying] = useState(false);
  const [buffering, setBuffering] = useState(false);
  const [time, setTime] = useState({ current: state.startAt || 0, duration: 0 });
  const [volume, setVolumeState] = useState(() => clamp(Number(loadJSON(KEYS.volume, 80)), 0, 100));
  const [interrupted, setInterrupted] = useState(null); // { at } : lecture coupée sans action de l'utilisateur

  const hostRef = useRef(null);          // <div> fourni par le Dock
  const ytRef = useRef(null);            // instance YT.Player
  const slotRef = useRef(null);          // { yt, box, ready } du lecteur actif
  const spareRef = useRef(null);         // lecteur de réserve (mode PiP), voir freshen()
  const localRef = useRef(null);         // lecteur des fichiers de l'utilisateur (hors ligne)
  const userPausedRef = useRef(true);    // true = l'arrêt vient de l'utilisateur
  const lastPosRef = useRef(state.startAt || 0);
  const ignorePauseUntil = useRef(0);    // ignore les « pause » provoquées par nos propres chargements/seek
  const errorStreak = useRef(0);
  const watchdog = useRef(0);
  const silentRef = useRef(null);
  const actionsRef = useRef({});
  const handlers = useRef({});           // dernières versions des callbacks, pour le lecteur local
  const earlyNonce = useRef(-1);         // titre déjà enchaîné en avance (mode PiP)
  const localNonce = useRef(-1);         // dernière demande déjà confiée au lecteur local
  const listenRef = useRef({ track: null, secs: 0, done: false }); // écoute en cours (historique)

  const track = state.pos >= 0 ? state.queue[state.order[state.pos]] || null : null;

  // Dernières valeurs, lisibles depuis les callbacks du lecteur sans les recréer.
  const live = useRef({});
  live.current = { state, track, settings, playing, interrupted, toast, volume, recordListen };

  /** Lecteur du titre en cours : fichier local ou YouTube (même interface). */
  const engine = () => (isLocalId(live.current.track?.id) ? localRef.current : ytRef.current);
  if (!localRef.current) {
    const mine = (fn) => (x) => { if (isLocalId(live.current.track?.id)) fn(x); };
    localRef.current = createLocalPlayer({
      onState: mine((s) => handlers.current.state(s)),
      onError: mine((e) => handlers.current.error(e)),
      onPlaying: mine(() => handlers.current.declare()),
    });
    localRef.current.setVolume(volume);
  }

  /** Clôt l'écoute précédente : zappée entre 3 et 30 s → comptée « en moins » pour les goûts. */
  function finalizeListen() {
    const L = listenRef.current;
    if (L.track && !L.done && L.secs >= 3) live.current.recordListen(L.track, 'skip');
    listenRef.current = { track: null, secs: 0, done: false };
  }

  /** Crée un lecteur YouTube dans l'hôte. `spare` : lecteur de réserve, invisible (mode PiP). */
  function createYT(YT, { spare = false } = {}) {
    const mount = document.createElement('div'); // YouTube remplace ce nœud par l'iframe
    const box = document.createElement('div');
    if (spare) box.className = 'yt-spare';
    box.appendChild(mount);
    hostRef.current.appendChild(box);
    // Mode « contrôles YouTube natifs » (réglage, lu au démarrage) : affiche le bouton plein
    // écran de YouTube. Sur iPhone, le plein écran natif permet l'image dans l'image (PiP).
    // « Mode PiP » : playsinline 0 → l'iPhone ouvre la vidéo en plein écran natif dès la lecture.
    const pip = !!live.current.settings.pipMode;
    const native = pip || !!live.current.settings.nativeControls;
    const playerVars = {
      playsinline: pip ? 0 : 1, controls: native ? 1 : 0, rel: 0, modestbranding: 1,
      iv_load_policy: 3, disablekb: native ? 0 : 1, fs: native ? 1 : 0,
    };
    if (location.protocol.startsWith('http')) playerVars.origin = location.origin;

    const slot = { yt: null, box, ready: false };
    // Un fichier local est en cours, ou ce lecteur n'est pas (ou plus) l'actif : on ignore.
    const active = () => ytRef.current === slot.yt && !isLocalId(live.current.track?.id);
    slot.yt = new YT.Player(mount, {
      width: '100%',
      height: '100%',
      playerVars,
      events: {
        onReady: (e) => {
          slot.ready = true;
          e.target.setVolume(live.current.volume);
          if (ytRef.current === slot.yt) setReady(true);
        },
        onStateChange: (e) => { if (active()) onYTState(e.data); },
        onError: (e) => { if (active()) onYTError(e.data); },
      },
    });
    return slot;
  }

  /** Mode PiP : le lecteur actif a démarré, on en prépare un neuf pour le prochain appui (voir freshen). */
  function prepareSpare() {
    if (!live.current.settings.pipMode || isLocalId(live.current.track?.id) || spareRef.current) return;
    setTimeout(() => {
      if (!spareRef.current && hostRef.current && window.YT?.Player) spareRef.current = createYT(window.YT, { spare: true });
    }, 1000); // laisse d'abord le titre en cours se charger
  }

  /* ---- 1. Création du lecteur YouTube ---- */
  useEffect(() => {
    let cancelled = false;
    loadYouTubeAPI()
      .then((YT) => {
        if (cancelled || !hostRef.current || ytRef.current) return;
        const slot = createYT(YT);
        slotRef.current = slot;
        ytRef.current = slot.yt;
      })
      .catch((err) => {
        if (cancelled) return;
        setApiError(err.message);
        if (navigator.onLine !== false) live.current.toast(err.message); // hors ligne : normal
      });
    return () => { cancelled = true; };
  }, [attempt]);

  /**
   * Mode PiP, après un changement de titre : iOS sort du plein écran, mais le lecteur YouTube croit
   * y être encore et ne le rouvre plus. On ne peut pas le corriger de l'extérieur, donc on prépare
   * un lecteur neuf en réserve, et on le met en place au prochain appui dans Onde (un appui dans la
   * page prouve qu'on n'est pas en plein écran). Renvoie true si le lecteur vient d'être remplacé.
   */
  function freshen() {
    const spare = spareRef.current;
    if (!live.current.settings.pipMode || !spare?.ready || document.visibilityState !== 'visible') return false;
    const old = slotRef.current;
    slotRef.current = spare;
    ytRef.current = spare.yt; // d'abord : les derniers événements de l'ancien sont ignorés
    spareRef.current = null;
    spare.box.className = '';
    try { old.yt.destroy(); } catch { /* déjà détruit */ }
    old.box.remove();
    return true;
  }

  function onYTState(code) {
    // 0 terminé · 1 lecture · 2 pause · 3 mise en mémoire tampon · 5 prêt (cued)
    if (code === 1) {
      setPlaying(true);
      setBuffering(false);
      userPausedRef.current = false;
      prepareSpare();
      errorStreak.current = 0;
      clearTimeout(watchdog.current);
      setInterrupted(null);
    } else if (code === 3) {
      setBuffering(true);
    } else if (code === 2) {
      setPlaying(false);
      setBuffering(false);
      // Pause que l'utilisateur n'a pas demandée (écran verrouillé, appli passée en fond,
      // iframe suspendue…) : on mémorise la position pour proposer la reprise.
      if (!userPausedRef.current && Date.now() > ignorePauseUntil.current) {
        const at = engine()?.getCurrentTime?.() || lastPosRef.current;
        setInterrupted({ at: Math.max(at, lastPosRef.current) });
      }
    } else if (code === 0) {
      setPlaying(false);
      setBuffering(false);
      if (earlyNonce.current !== live.current.state.nonce && nextPos(live.current.state, true) != null) dispatch({ type: 'NEXT', auto: true });
    } else if (code === 5) {
      setPlaying(false);
      setBuffering(false);
    }
  }

  function onYTError(code) {
    const st = live.current.state;
    const msg = ERROR_MESSAGES[code] || `Erreur de lecture (${code})`;
    errorStreak.current += 1;
    setPlaying(false);
    // On saute au titre suivant, sauf si toute la file a déjà échoué ou s'il n'y en a plus.
    const canSkip = errorStreak.current < st.queue.length && nextPos(st, false) != null
      && !(st.repeat === 'off' && st.pos === st.order.length - 1);
    live.current.toast(canSkip ? `${msg} — titre suivant` : msg);
    if (canSkip) setTimeout(() => dispatch({ type: 'NEXT' }), 700);
  }

  /* ---- 2. Chargement du titre courant à chaque nouvelle demande de lecture ---- */
  useEffect(() => {
    if (!track) return;
    const local = isLocalId(track.id);
    if (local) {
      if (localNonce.current === state.nonce) return; // YouTube vient d'être prêt : ne pas recharger
      localNonce.current = state.nonce;
      try { ytRef.current?.pauseVideo?.(); } catch { /* pas prêt */ }
    } else {
      localRef.current.release();
      if (!ready || !ytRef.current) return;
    }
    const yt = engine();
    finalizeListen();

    // Titre recommandé sans vidéo : on cherche la vidéo YouTube, puis on relance cet effet.
    if (!track.id) {
      const nonce = state.nonce;
      const index = state.order[state.pos];
      const known = withCachedId(track);
      if (known.id) { dispatch({ type: 'RESOLVE', index, track: known, load: true }); return; }
      setBuffering(true);
      setTime({ current: 0, duration: track.duration || 0 });
      resolveTrack(track, { apiKey: live.current.settings.apiKey })
        .then((t) => dispatch({ type: 'RESOLVE', index, track: t, load: live.current.state.nonce === nonce }))
        .catch(() => {
          if (live.current.state.nonce !== nonce) return;
          setBuffering(false);
          onYTError('notfound');
        });
      return;
    }

    listenRef.current = { track, secs: 0, done: false };
    const startAt = state.startAt || 0;
    const autoplay = state.autoplay;

    ignorePauseUntil.current = Date.now() + 1500;
    userPausedRef.current = !autoplay;
    lastPosRef.current = startAt;
    saveJSON(KEYS.position, startAt);
    setTime({ current: startAt, duration: track.duration || 0 });
    setInterrupted(null);

    try {
      const opts = { videoId: track.id, startSeconds: startAt };
      if (autoplay) yt.loadVideoById(opts);
      else yt.cueVideoById(opts);
    } catch { /* lecteur pas prêt : l'effet repartira à ready */ }

    // Garde-fou : si la lecture n'a pas démarré après 5 s (autoplay bloqué en arrière-plan…),
    // on propose la reprise plutôt que de rester silencieux.
    clearTimeout(watchdog.current);
    if (autoplay) {
      watchdog.current = setTimeout(() => {
        try {
          const s = yt.getPlayerState();
          if (s !== 1 && s !== 3 && !userPausedRef.current) setInterrupted({ at: startAt });
        } catch { /* ignore */ }
      }, 5000);
    }
    // eslint-disable-next-line
  }, [ready, state.nonce]);

  /* ---- 3. Horloge : position / durée (500 ms) + persistance de la position ---- */
  useEffect(() => {
    let n = 0;
    const id = setInterval(() => {
      const yt = engine();
      if (!yt || typeof yt.getCurrentTime !== 'function') return;
      const cur = yt.getCurrentTime() || 0;
      const dur = yt.getDuration() || 0;
      setTime((t) => (Math.abs(t.current - cur) < 0.25 && t.duration === dur ? t : { current: cur, duration: dur }));
      if (live.current.playing) {
        lastPosRef.current = cur;
        const L = listenRef.current;
        if (L.track && !L.done) {
          L.secs += 0.5;
          if (L.secs >= Math.min(LISTEN_MIN_S, (dur || L.track.duration || 60) * 0.5)) {
            L.done = true;
            live.current.recordListen(L.track, 'play');
          }
        }
        // Mode PiP : on enchaîne juste AVANT la fin. Une vidéo qui se termine fait sortir l'iPhone
        // du plein écran ; en la remplaçant pendant qu'elle joue, il a une chance de rester ouvert.
        const S = live.current;
        if (S.settings.pipMode && !isLocalId(S.track?.id) && dur > 30 && dur - cur < 1.2 && cur <= dur
            && Date.now() > ignorePauseUntil.current + 3000 // position du titre précédent encore affichée
            && earlyNonce.current !== S.state.nonce && nextPos(S.state, true) != null) {
          earlyNonce.current = S.state.nonce;
          dispatch({ type: 'NEXT', auto: true });
          return;
        }
        n += 1;
        if (n % 6 === 0) saveJSON(KEYS.position, Math.floor(cur));
        if (n % 2 === 0) setMediaPosition(cur, dur);
      }
    }, 500);
    return () => clearInterval(id);
  }, []);

  /* ---- 4. Persistance de la file d'attente ---- */
  useEffect(() => {
    if (!state.queue.length) return;
    saveJSON(KEYS.session, {
      queue: state.queue, order: state.order, pos: state.pos, shuffle: state.shuffle, repeat: state.repeat,
    });
  }, [state.queue, state.order, state.pos, state.shuffle, state.repeat]);

  /* ---- 4 bis. Préparation des 2 titres suivants (vidéo cherchée à l'avance : pas de blanc) ---- */
  useEffect(() => {
    if (!track?.id) return;
    const s = live.current.state;
    let p = s.pos;
    const keep = [track.id];
    for (let k = 0; k < 2; k++) {
      const n = nextPos({ ...s, pos: p }, false);
      if (n == null || n === s.pos) break;
      const index = s.order[n];
      const t = s.queue[index];
      if (isLocalId(t?.id)) {
        keep.push(t.id);
        getFileUrl(t.id).catch(() => {}); // prêt d'avance : enchaînement possible écran éteint
      } else if (t && !t.id) {
        resolveTrack(t, { apiKey: live.current.settings.apiKey })
          .then((r) => dispatch({ type: 'RESOLVE', index, track: r, load: false }))
          .catch(() => {});
      }
      p = n;
    }
    trimUrls(keep);
  }, [track?.id, state.queue, state.order]);

  /* ---- 5. Media Session ---- */
  useEffect(() => { setMediaPlaybackState(playing); }, [playing]);
  // iOS ignore les boutons déclarés avant qu'un média de la page ne joue, et affiche alors ±10 s
  // (écran verrouillé, CarPlay). On les redéclare donc à chaque début de lecture : voir § 6.
  const declareMediaControls = useCallback(() => {
    const t = live.current.track;
    if (isLocalId(t?.id)) {
      setMediaMetadata(t, { local: true });
      getCoverUrl(t.id).then((cover) => {
        if (cover && live.current.track?.id === t.id) setMediaMetadata(t, { local: true, cover });
      });
    } else if (t?.id) setMediaMetadata(t);
    registerMediaHandlers({
      play: () => actionsRef.current.play(),
      pause: () => actionsRef.current.pause(),
      next: () => actionsRef.current.next(),
      prev: () => actionsRef.current.prev(),
      seek: (t) => actionsRef.current.seek(t),
      seekBy: (d) => actionsRef.current.seekBy(d),
    });
  }, []);
  handlers.current = { state: onYTState, error: onYTError, declare: declareMediaControls };
  useEffect(() => { declareMediaControls(); }, [playing, track?.id, declareMediaControls]);

  /* ---- 6. Audio silencieux : aide à garder la lecture / les contrôles en arrière-plan ---- */
  useEffect(() => {
    if (!silentRef.current) {
      silentRef.current = createSilentAudio();
      // Seul média de NOTRE page (la vidéo est dans l'iframe) : c'est quand il démarre que la
      // Media Session d'Onde devient active.
      silentRef.current.addEventListener('playing', declareMediaControls);
    }
    const a = silentRef.current;
    // Inutile pour un fichier local : c'est déjà un vrai son de la page.
    if (playing && settings.keepAlive && !isLocalId(track?.id)) a.play().catch(() => {});
    else a.pause();
  }, [playing, settings.keepAlive, track?.id]);

  /* ---- 7. Retour au premier plan : reprise automatique là où ça s'est arrêté ---- */
  useEffect(() => {
    let timer = 0;
    const check = () => {
      if (document.visibilityState !== 'visible') return;
      clearTimeout(timer);
      // petit délai : l'événement « pause » de l'iframe arrive parfois juste après le retour
      timer = setTimeout(() => {
        const L = live.current;
        // Fichier local : il joue écran éteint, une coupure est voulue (écouteurs débranchés, appel).
        // Mode PiP : reprendre rouvrirait le plein écran tout seul, on laisse le bandeau « Reprendre ».
        if (L.interrupted && !L.playing && L.settings.autoResume && !L.settings.pipMode && L.track
          && !isLocalId(L.track.id)) actionsRef.current.resume();
      }, 500);
    };
    document.addEventListener('visibilitychange', check);
    window.addEventListener('pageshow', check);
    window.addEventListener('focus', check);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('pageshow', check);
      window.removeEventListener('focus', check);
    };
  }, []);

  /* ------------------------------------------------------------------ Actions */

  const play = useCallback(() => {
    const yt = engine();
    const { track: t } = live.current;
    if (!yt || !t?.id) return;
    userPausedRef.current = false;
    try {
      if (yt.getPlayerState() === -1) yt.loadVideoById({ videoId: t.id, startSeconds: lastPosRef.current });
      else yt.playVideo();
    } catch { /* ignore */ }
  }, []);

  const pause = useCallback(() => {
    userPausedRef.current = true;
    try { engine()?.pauseVideo(); } catch { /* ignore */ }
  }, []);

  /** Reprend à la position mémorisée ; si l'iframe est « morte », recharge la vidéo. */
  const resume = useCallback(() => {
    const yt = engine();
    const { track: t, interrupted: intr } = live.current;
    if (!yt || !t?.id) return;
    const at = Math.max(intr?.at || 0, lastPosRef.current);
    userPausedRef.current = false;
    ignorePauseUntil.current = Date.now() + 1500;
    setInterrupted(null);
    try {
      yt.seekTo(at, true);
      yt.playVideo();
    } catch { /* ignore */ }
    clearTimeout(watchdog.current);
    watchdog.current = setTimeout(() => {
      try {
        const s = yt.getPlayerState();
        if (s !== 1 && s !== 3) yt.loadVideoById({ videoId: t.id, startSeconds: at });
      } catch { /* ignore */ }
    }, 1500);
  }, []);

  const toggle = useCallback(() => {
    const L = live.current;
    if (L.playing) pause();
    else if (L.interrupted) resume();
    else play();
  }, [pause, play, resume]);

  const seek = useCallback((t) => {
    const yt = engine();
    if (!yt) return;
    const dur = yt.getDuration?.() || Infinity;
    const to = clamp(t, 0, dur);
    ignorePauseUntil.current = Date.now() + 1000;
    try { yt.seekTo(to, true); } catch { /* ignore */ }
    lastPosRef.current = to;
    setTime((x) => ({ ...x, current: to }));
  }, []);

  const seekBy = useCallback((d) => seek(lastPosRef.current + d), [seek]);

  const next = useCallback(() => dispatch({ type: 'NEXT' }), []);
  const prev = useCallback(() => {
    if (lastPosRef.current > CONFIG.SKIP_BACK_RESTART_AFTER_S) {
      seek(0);
      play();
    } else {
      dispatch({ type: 'PREV' });
    }
  }, [seek, play]);

  /** Lance une file : tracks[start] en premier ; opts.shuffle (bool) force le mode aléatoire. */
  const playQueue = useCallback((tracks, start = 0, opts = {}) => {
    if (!tracks?.length) return;
    errorStreak.current = 0;
    userPausedRef.current = false;
    const first = opts.randomStart ? Math.floor(Math.random() * tracks.length) : start;
    dispatch({ type: 'PLAY_QUEUE', tracks, start: first, shuffle: opts.shuffle });
  }, []);

  const jumpTo = useCallback((pos) => dispatch({ type: 'GO', pos }), []);
  /** Remplace les titres à venir (radio) en gardant le titre en cours. */
  const setUpcoming = useCallback((tracks) => dispatch({ type: 'SET_UPCOMING', tracks }), []);
  const toggleShuffle = useCallback(() => dispatch({ type: 'TOGGLE_SHUFFLE' }), []);
  const cycleRepeat = useCallback(() => dispatch({ type: 'CYCLE_REPEAT' }), []);

  const setVolume = useCallback((v) => {
    const vol = clamp(Math.round(v), 0, 100);
    try {
      localRef.current?.setVolume(vol);
      ytRef.current?.setVolume(vol);
      if (vol > 0) ytRef.current?.unMute();
    } catch { /* ignore */ }
    setVolumeState(vol);
    saveJSON(KEYS.volume, vol);
  }, []);

  const retryPlayer = useCallback(() => {
    setApiError(null);
    setAttempt((a) => a + 1);
  }, []);

  // Appui dans Onde (et non depuis CarPlay / l'écran verrouillé, qui passent par actionsRef) :
  // en mode PiP, c'est le moment de remplacer un lecteur resté bloqué « en plein écran ».
  const tap = useMemo(() => {
    const reload = () => { // lecteur neuf : il faut lui redonner le titre
      const t = live.current.track;
      if (!t?.id) return;
      userPausedRef.current = false;
      ignorePauseUntil.current = Date.now() + 1500;
      setInterrupted(null);
      ytRef.current.loadVideoById({ videoId: t.id, startSeconds: lastPosRef.current });
    };
    const isYT = () => !isLocalId(live.current.track?.id);
    const start = (fallback) => () => { if (isYT() && freshen()) reload(); else fallback(); };
    const change = (fn) => (...args) => { freshen(); fn(...args); };
    return {
      play: start(play),
      resume: start(resume),
      toggle: () => (live.current.playing ? pause() : start(toggle)()),
      next: () => { if (nextPos(live.current.state, false) != null) freshen(); next(); },
      jumpTo: change(jumpTo),
      playQueue: change(playQueue),
      prev: () => {
        if (lastPosRef.current > CONFIG.SKIP_BACK_RESTART_AFTER_S) prev();
        else change(prev)();
      },
    };
  }, [play, pause, resume, toggle, next, prev, jumpTo, playQueue]);

  actionsRef.current = { play, pause, next, prev, seek, seekBy, resume };

  /* ----------------------------------------------------------------- Valeurs */

  const value = useMemo(
    () => ({
      hostRef, track,
      queue: state.queue, order: state.order, pos: state.pos,
      shuffle: state.shuffle, repeat: state.repeat,
      playing, buffering, volume, ready, apiError, interrupted,
      ...tap, setUpcoming, pause, seek, seekBy,
      setVolume, toggleShuffle, cycleRepeat, retryPlayer,
    }),
    [track, state.queue, state.order, state.pos, state.shuffle, state.repeat,
      playing, buffering, volume, ready, apiError, interrupted,
      tap, setUpcoming, pause, seek, seekBy,
      setVolume, toggleShuffle, cycleRepeat, retryPlayer]
  );

  return html`
    <${StateCtx.Provider} value=${value}>
      <${TimeCtx.Provider} value=${time}>${children}<//>
    <//>
  `;
}

export const usePlayer = () => useContext(StateCtx);
export const usePlayerTime = () => useContext(TimeCtx);
