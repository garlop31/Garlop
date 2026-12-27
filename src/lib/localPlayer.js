import { getFileUrl, readyUrl } from './files.js';

/**
 * Lecteur des fichiers de l'utilisateur, avec la même interface que le lecteur YouTube
 * (loadVideoById, playVideo, getCurrentTime…) pour que PlayerContext pilote l'un ou l'autre.
 *
 * iPhone écran éteint : iOS ferme la session audio quand un titre atteint sa fin naturelle, et
 * refuse alors de démarrer le suivant. L'audio est donc en boucle (`loop`) : on repère le retour au
 * début, on met en pause (ce qui ne ferme pas la session) et on enchaîne sur le titre suivant.
 */
export function createLocalPlayer({ onState, onError, onPlaying }) {
  const a = new Audio();
  a.loop = true;
  a.preload = 'auto';
  a.setAttribute('playsinline', '');
  let state = -1;     // mêmes codes que YouTube : -1, 0 fini, 1 lecture, 2 pause, 3 chargement, 5 prêt
  let token = 0;
  let busy = false;   // changement de titre en cours : on ignore les « pause » qu'il provoque
  let last = 0;       // dernière position connue, pour repérer le bouclage

  const set = (s) => { state = s; onState(s); };
  const finish = () => { busy = true; a.pause(); last = 0; set(0); };

  a.addEventListener('playing', () => { busy = false; onPlaying?.(); set(1); });
  a.addEventListener('pause', () => { if (!busy) set(2); });
  a.addEventListener('waiting', () => { if (!busy) set(3); });
  a.addEventListener('timeupdate', () => { if (!a.seeking && !busy) last = a.currentTime; });
  a.addEventListener('seeking', () => {
    if (!busy && a.duration > 3 && last > a.duration - 2.5 && a.currentTime < 1) finish();
  });
  a.addEventListener('ended', () => { if (!busy) finish(); });
  a.addEventListener('error', () => { if (a.getAttribute('src')) { busy = true; state = -1; onError(5); } });

  // iOS n'autorise un <audio> à démarrer « tout seul » (titre suivant, fichier lu après un délai)
  // que s'il a déjà été chargé pendant un appui de l'utilisateur.
  const unlock = () => { if (!a.getAttribute('src')) a.load(); };
  document.addEventListener('click', unlock, { once: true, capture: true });

  const start = () => a.play().catch((e) => {
    if (e?.name === 'AbortError') return; // remplacé par un autre titre
    busy = false;
    set(2);
  });

  function begin(url, at, autoplay) {
    a.src = url;
    last = at;
    if (at > 0) a.currentTime = at; // avant les métadonnées : position de départ par défaut
    if (autoplay) start();
    else { busy = false; set(5); }
  }

  async function load({ videoId, startSeconds = 0 }, autoplay) {
    const my = ++token;
    busy = true;
    a.pause();
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch { /* ignoré */ }
    const now = readyUrl(videoId);
    if (now) { begin(now, startSeconds, autoplay); return; } // synchrone : marche écran éteint
    state = 3;
    try {
      const url = await getFileUrl(videoId);
      if (my === token) begin(url, startSeconds, autoplay);
    } catch {
      if (my === token) { state = -1; onError('nofile'); }
    }
  }

  return {
    loadVideoById: (o) => load(o, true),
    cueVideoById: (o) => load(o, false),
    playVideo: () => { if (a.getAttribute('src')) start(); },
    pauseVideo: () => a.pause(),
    seekTo: (t) => { last = t; a.currentTime = t; },
    getCurrentTime: () => a.currentTime || 0,
    getDuration: () => (Number.isFinite(a.duration) ? a.duration : 0),
    getPlayerState: () => state,
    setVolume: (v) => { a.volume = v / 100; }, // sans effet sur iPhone (boutons physiques)
    unMute: () => {},
    /** Laisse la place au lecteur YouTube. */
    release() {
      if (state === -1 && !a.getAttribute('src')) return;
      token += 1;
      busy = true;
      state = -1;
      a.pause();
      a.removeAttribute('src');
      a.load();
      try { if (navigator.audioSession) navigator.audioSession.type = 'auto'; } catch { /* ignoré */ }
    },
  };
}
