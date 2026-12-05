import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef } from 'react';
import { html } from '../lib/html.js';
import { KEYS, loadJSON, saveJSON } from '../lib/storage.js';
import { uid } from '../lib/utils.js';

/**
 * Playlists locales (localStorage, aucun compte).
 * Playlist : { id, name, createdAt, tracks: [{ id, title, artist, duration }] }
 * `id` d'un titre = identifiant de la vidéo YouTube (unique dans une playlist).
 */
const Ctx = createContext(null);

function reducer(state, a) {
  switch (a.type) {
    case 'create':
      return [...state, { id: a.id, name: a.name, tracks: a.tracks || [], createdAt: Date.now() }];
    case 'rename':
      return state.map((p) => (p.id === a.id ? { ...p, name: a.name } : p));
    case 'delete':
      return state.filter((p) => p.id !== a.id);
    case 'add':
      return state.map((p) => (p.id === a.id ? { ...p, tracks: [...p.tracks, a.track] } : p));
    case 'remove':
      return state.map((p) =>
        p.id === a.id ? { ...p, tracks: p.tracks.filter((_, i) => i !== a.index) } : p
      );
    case 'reorder':
      return state.map((p) => {
        if (p.id !== a.id) return p;
        const tracks = [...p.tracks];
        const [moved] = tracks.splice(a.from, 1);
        tracks.splice(a.to, 0, moved);
        return { ...p, tracks };
      });
    case 'merge': {
      const byId = new Map(state.map((p) => [p.id, p]));
      for (const p of a.playlists) byId.set(p.id, p);
      return [...byId.values()];
    }
    default:
      return state;
  }
}

/** On ne garde que les champs utiles (pas de données volumineuses dans localStorage). */
const slim = ({ id, title, artist, duration }) => ({ id, title, artist, duration: duration || 0 });

export function PlaylistsProvider({ children }) {
  const [playlists, dispatch] = useReducer(reducer, null, () => {
    const saved = loadJSON(KEYS.playlists, []);
    return Array.isArray(saved) ? saved : [];
  });
  const ref = useRef(playlists);
  ref.current = playlists;

  useEffect(() => { saveJSON(KEYS.playlists, playlists); }, [playlists]);

  const createPlaylist = useCallback((name, tracks = []) => {
    const id = uid();
    dispatch({ type: 'create', id, name: name.trim() || 'Sans titre', tracks: tracks.map(slim) });
    return id;
  }, []);
  const renamePlaylist = useCallback((id, name) => {
    if (name.trim()) dispatch({ type: 'rename', id, name: name.trim() });
  }, []);
  const deletePlaylist = useCallback((id) => dispatch({ type: 'delete', id }), []);

  /** Renvoie 'added' ou 'duplicate'. */
  const addTrack = useCallback((id, track) => {
    const pl = ref.current.find((p) => p.id === id);
    if (!pl) return 'missing';
    if (pl.tracks.some((t) => t.id === track.id)) return 'duplicate';
    dispatch({ type: 'add', id, track: slim(track) });
    return 'added';
  }, []);
  const removeTrack = useCallback((id, index) => dispatch({ type: 'remove', id, index }), []);
  const reorderTracks = useCallback((id, from, to) => {
    if (from !== to) dispatch({ type: 'reorder', id, from, to });
  }, []);

  /** Fusionne des playlists importées (même id → remplacée). Renvoie { added, updated }. */
  const importPlaylists = useCallback((list) => {
    const clean = list.map((p) => ({
      id: String(p.id),
      name: String(p.name || 'Sans titre').slice(0, 60),
      createdAt: Number(p.createdAt) || Date.now(),
      tracks: p.tracks.filter((t) => t && t.id).map(slim),
    }));
    const existing = new Set(ref.current.map((p) => p.id));
    const updated = clean.filter((p) => existing.has(p.id)).length;
    dispatch({ type: 'merge', playlists: clean });
    return { added: clean.length - updated, updated };
  }, []);

  const value = useMemo(
    () => ({ playlists, createPlaylist, renamePlaylist, deletePlaylist, addTrack, removeTrack, reorderTracks, importPlaylists }),
    [playlists, createPlaylist, renamePlaylist, deletePlaylist, addTrack, removeTrack, reorderTracks, importPlaylists]
  );
  return html`<${Ctx.Provider} value=${value}>${children}<//>`;
}

export const usePlaylists = () => useContext(Ctx);
