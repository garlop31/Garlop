/** Favoris nommés (Maison, Boulot…) et historique des destinations, stockés localement. */
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Place } from '../services/here/types';
import { readJSON, writeJSON } from '../services/storage/storage';

export type FavoriteKind = 'home' | 'work' | 'other';
export interface Favorite {
  id: string;
  name: string;
  kind: FavoriteKind;
  place: Place;
}
export interface HistoryEntry {
  place: Place;
  at: number;
}

interface Ctx {
  favorites: Favorite[];
  history: HistoryEntry[];
  home: Favorite | undefined;
  work: Favorite | undefined;
  saveFavorite: (name: string, kind: FavoriteKind, place: Place) => void;
  removeFavorite: (id: string) => void;
  renameFavorite: (id: string, name: string) => void;
  addToHistory: (place: Place) => void;
  removeFromHistory: (placeId: string) => void;
  clearHistory: () => void;
  /** Fusionne des données importées (sans rien supprimer). Renvoie le nombre d'éléments ajoutés. */
  importData: (favorites: Favorite[], history: HistoryEntry[]) => { favorites: number; history: number };
}
const FavoritesContext = createContext<Ctx | null>(null);
const MAX_HISTORY = 15;

const samePlace = (a: Place, b: Place) =>
  a.id === b.id || (Math.abs(a.lat - b.lat) < 1e-4 && Math.abs(a.lng - b.lng) < 1e-4);

export function FavoritesProvider({ children }: { children: ReactNode }) {
  const [favorites, setFavorites] = useState<Favorite[]>([]);
  const [history, setHistory] = useState<HistoryEntry[]>([]);

  useEffect(() => {
    readJSON<Favorite[]>('favorites', []).then(setFavorites);
    readJSON<HistoryEntry[]>('history', []).then(setHistory);
  }, []);

  const value = useMemo<Ctx>(() => {
    const persistFav = (next: Favorite[]) => {
      void writeJSON('favorites', next);
      return next;
    };
    const persistHist = (next: HistoryEntry[]) => {
      void writeJSON('history', next);
      return next;
    };
    return {
      favorites,
      history,
      home: favorites.find((f) => f.kind === 'home'),
      work: favorites.find((f) => f.kind === 'work'),
      saveFavorite: (name, kind, place) =>
        setFavorites((prev) => {
          // Un seul « Maison » et un seul « Boulot »
          const kept = prev.filter((f) => (kind === 'other' ? !samePlace(f.place, place) || f.kind !== 'other' : f.kind !== kind));
          return persistFav([...kept, { id: `${kind}:${Date.now()}`, name: name.trim() || place.title, kind, place }]);
        }),
      removeFavorite: (id) => setFavorites((prev) => persistFav(prev.filter((f) => f.id !== id))),
      renameFavorite: (id, name) =>
        setFavorites((prev) => persistFav(prev.map((f) => (f.id === id ? { ...f, name: name.trim() || f.name } : f)))),
      addToHistory: (place) =>
        setHistory((prev) =>
          persistHist([{ place, at: Date.now() }, ...prev.filter((h) => !samePlace(h.place, place))].slice(0, MAX_HISTORY)),
        ),
      removeFromHistory: (placeId) => setHistory((prev) => persistHist(prev.filter((h) => h.place.id !== placeId))),
      clearHistory: () => setHistory(persistHist([])),
      importData: (favs, hist) => {
        const newFavs = favs.filter(
          (f) => !favorites.some((o) => o.id === f.id || (o.kind === f.kind && f.kind !== 'other') || (o.name === f.name && samePlace(o.place, f.place))),
        );
        const newHist = hist.filter((h) => !history.some((o) => samePlace(o.place, h.place)));
        setFavorites(persistFav([...favorites, ...newFavs]));
        setHistory(persistHist([...history, ...newHist].sort((a, b) => b.at - a.at).slice(0, MAX_HISTORY)));
        return { favorites: newFavs.length, history: newHist.length };
      },
    };
  }, [favorites, history]);

  return <FavoritesContext.Provider value={value}>{children}</FavoritesContext.Provider>;
}

export function useFavorites() {
  const ctx = useContext(FavoritesContext);
  if (!ctx) throw new Error('useFavorites hors FavoritesProvider');
  return ctx;
}
