import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { html } from '../lib/html.js';
import { KEYS, loadJSON, saveJSON } from '../lib/storage.js';
import { artistKey, primaryArtist, trackKey } from '../lib/music.js';
import { EMPTY_HISTORY } from '../lib/taste.js';
import { useSettings } from './SettingsContext.js';

/**
 * Historique d'écoute et retours (« J'aime », « Moins comme ça », artistes masqués).
 * Stocké sur l'appareil (double copie, inclus dans la sauvegarde) ; sert au Flow et à Découvrir.
 */
const Ctx = createContext(null);
const MAX_PLAYS = 2000;

const clean = (t) => ({ id: t.id || null, title: t.title, artist: t.artist, duration: t.duration || 0, ...(t.img ? { img: t.img } : {}) });

function load() {
  const h = loadJSON(KEYS.history, null);
  if (!h || typeof h !== 'object') return EMPTY_HISTORY;
  return {
    plays: Array.isArray(h.plays) ? h.plays : [],
    likes: Array.isArray(h.likes) ? h.likes : [],
    dislikes: Array.isArray(h.dislikes) ? h.dislikes : [],
    hidden: Array.isArray(h.hidden) ? h.hidden : [],
  };
}

/** Fusion (import de sauvegarde) : union sans doublon. */
export function mergeHistory(a, b) {
  const uniq = (list, keyFn) => {
    const m = new Map();
    for (const x of list) if (x) m.set(keyFn(x), x);
    return [...m.values()];
  };
  return {
    plays: uniq([...a.plays, ...(b.plays || [])], (p) => `${p.at}|${p.id || trackKey(p)}`)
      .sort((x, y) => x.at - y.at).slice(-MAX_PLAYS),
    likes: uniq([...a.likes, ...(b.likes || [])], trackKey),
    dislikes: uniq([...a.dislikes, ...(b.dislikes || [])], (d) => d.key),
    hidden: uniq([...a.hidden, ...(b.hidden || [])], (h) => h.key),
  };
}

export function HistoryProvider({ children }) {
  const { settings } = useSettings();
  const [history, setHistory] = useState(load);
  const first = useRef(true);
  const enabled = useRef(settings.history);
  enabled.current = settings.history;
  const current = useRef(history);
  current.current = history;

  useEffect(() => {
    if (first.current) { first.current = false; return; }
    saveJSON(KEYS.history, history);
  }, [history]);

  /** Appelé par le lecteur : kind = 'play' (écouté ≥ 30 s) ou 'skip' (zappé avant). */
  const recordListen = useCallback((track, kind) => {
    if (!enabled.current || !track?.id) return;
    const entry = { ...clean(track), at: Date.now(), ...(kind === 'skip' ? { skip: true } : {}) };
    setHistory((h) => ({ ...h, plays: [...h.plays, entry].slice(-MAX_PLAYS) }));
  }, []);

  const isLiked = useCallback((t) => !!t && history.likes.some((l) => trackKey(l) === trackKey(t)), [history.likes]);

  /** Renvoie true si le titre est désormais aimé. */
  const toggleLike = useCallback((t) => {
    const k = trackKey(t);
    const liked = !current.current.likes.some((l) => trackKey(l) === k);
    setHistory((h) => (liked
      ? {
        ...h,
        likes: [...h.likes.filter((l) => trackKey(l) !== k), { ...clean(t), at: Date.now() }],
        dislikes: h.dislikes.filter((d) => d.key !== k),
      }
      : { ...h, likes: h.likes.filter((l) => trackKey(l) !== k) }));
    return liked;
  }, []);

  const dislike = useCallback((t) => {
    setHistory((h) => {
      const k = trackKey(t);
      return {
        ...h,
        likes: h.likes.filter((l) => trackKey(l) !== k),
        dislikes: [...h.dislikes.filter((d) => d.key !== k), { key: k, title: t.title, artist: t.artist, at: Date.now() }],
      };
    });
  }, []);

  const undoDislike = useCallback((t) => {
    const k = trackKey(t);
    setHistory((h) => ({ ...h, dislikes: h.dislikes.filter((d) => d.key !== k) }));
  }, []);

  const hideArtist = useCallback((name) => {
    const display = primaryArtist(name);
    const k = artistKey(display);
    setHistory((h) => (h.hidden.some((x) => x.key === k) ? h : { ...h, hidden: [...h.hidden, { key: k, name: display }] }));
  }, []);

  const unhideArtist = useCallback((key) => {
    setHistory((h) => ({ ...h, hidden: h.hidden.filter((x) => x.key !== key) }));
  }, []);

  const removePlay = useCallback((at) => {
    setHistory((h) => ({ ...h, plays: h.plays.filter((p) => p.at !== at) }));
  }, []);

  const clearHistory = useCallback(() => setHistory((h) => ({ ...h, plays: [] })), []);
  const resetTaste = useCallback(() => setHistory(EMPTY_HISTORY), []);
  const importHistory = useCallback((other) => {
    if (other && typeof other === 'object') setHistory((h) => mergeHistory(h, other));
  }, []);

  const value = useMemo(() => ({
    history, recordListen, isLiked, toggleLike, dislike, undoDislike, hideArtist, unhideArtist,
    removePlay, clearHistory, resetTaste, importHistory,
  }), [history, recordListen, isLiked, toggleLike, dislike, undoDislike, hideArtist, unhideArtist,
    removePlay, clearHistory, resetTaste, importHistory]);

  return html`<${Ctx.Provider} value=${value}>${children}<//>`;
}

export const useHistory = () => useContext(Ctx);
