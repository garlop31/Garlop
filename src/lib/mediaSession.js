import { thumbUrl } from './utils.js';

/**
 * Enveloppe de l'API Media Session : titre, artiste, pochette et boutons sur l'écran de
 * verrouillage / la notification multimédia. Tout est sans effet si l'API n'existe pas.
 */
const supported = typeof navigator !== 'undefined' && 'mediaSession' in navigator;

export function setMediaMetadata(track) {
  if (!supported) return;
  try {
    if (!track) {
      navigator.mediaSession.metadata = null;
      return;
    }
    navigator.mediaSession.metadata = new MediaMetadata({
      title: track.title,
      artist: track.artist,
      album: 'Onde',
      artwork: [
        { src: thumbUrl(track.id, 'mqdefault'), sizes: '320x180', type: 'image/jpeg' },
        { src: thumbUrl(track.id, 'hqdefault'), sizes: '480x360', type: 'image/jpeg' },
      ],
    });
  } catch { /* métadonnées non supportées */ }
}

export function setMediaPlaybackState(playing) {
  if (!supported) return;
  try {
    navigator.mediaSession.playbackState = playing ? 'playing' : 'paused';
  } catch { /* ignore */ }
}

export function setMediaPosition(position, duration) {
  if (!supported || !Number.isFinite(duration) || duration <= 0) return;
  try {
    navigator.mediaSession.setPositionState({
      duration,
      playbackRate: 1,
      position: Math.min(Math.max(position, 0), duration),
    });
  } catch { /* ignore */ }
}

/** handlers : { play, pause, next, prev, seek(t), seekBy(delta) } */
export function registerMediaHandlers(handlers) {
  if (!supported) return;
  const map = {
    play: () => handlers.play(),
    pause: () => handlers.pause(),
    stop: () => handlers.pause(),
    previoustrack: () => handlers.prev(),
    nexttrack: () => handlers.next(),
    seekbackward: (d) => handlers.seekBy(-(d?.seekOffset || 10)),
    seekforward: (d) => handlers.seekBy(d?.seekOffset || 10),
    seekto: (d) => handlers.seek(d.seekTime),
  };
  for (const [action, fn] of Object.entries(map)) {
    try {
      navigator.mediaSession.setActionHandler(action, fn);
    } catch { /* action non supportée par ce navigateur */ }
  }
}
