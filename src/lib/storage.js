/** Accès sécurisé à localStorage (peut lever une exception en navigation privée, quota plein…). */

export const KEYS = {
  playlists: 'onde.playlists.v1',
  settings: 'onde.settings.v1',
  session: 'onde.session.v1',   // file d'attente + mode lecture
  position: 'onde.position.v1', // position de lecture (secondes) du titre en cours
  volume: 'onde.volume.v1',
};

export function loadJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw == null ? fallback : JSON.parse(raw);
  } catch {
    return fallback;
  }
}

export function saveJSON(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}
