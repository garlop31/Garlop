/**
 * HERE Geocoding & Search API v7 : Autocomplete, Lookup, Reverse geocoding.
 * Toutes les réponses sont mises en cache (et persistées) pour économiser le quota.
 */
import { CACHE_TTL, SEARCH } from '../../config/constants';
import { TtlCache } from '../cache/cache';
import { hereGet } from '../http/hereClient';
import type { Place, Suggestion } from './types';

interface HereAddress {
  label?: string;
  houseNumber?: string;
  street?: string;
  district?: string;
  city?: string;
  postalCode?: string;
  countryName?: string;
}
interface HereItem {
  id: string;
  title: string;
  address?: HereAddress;
  position?: { lat: number; lng: number };
  access?: { lat: number; lng: number }[];
  distance?: number;
}

const autocompleteCache = new TtlCache<Suggestion[]>({
  namespace: 'autocomplete',
  ttlMs: CACHE_TTL.autocomplete,
  maxEntries: 300,
  persist: true,
});
const lookupCache = new TtlCache<Place>({ namespace: 'lookup', ttlMs: CACHE_TTL.lookup, maxEntries: 300, persist: true });
const revCache = new TtlCache<Place | null>({ namespace: 'revgeo', ttlMs: CACHE_TTL.revgeocode, maxEntries: 150, persist: true });

/** Découpe « Rue X, 75001 Paris, France » en titre + sous-titre. */
function splitLabel(item: HereItem): { title: string; subtitle?: string } {
  const label = item.address?.label ?? item.title;
  const parts = label.split(',').map((s) => s.trim()).filter(Boolean);
  if (item.title && item.title !== label && !label.startsWith(item.title)) {
    return { title: item.title, subtitle: label };
  }
  if (parts.length <= 1) return { title: label };
  // « 12 Rue X » + reste
  const subtitle = parts.slice(1).filter((p) => p !== 'France').join(', ');
  return { title: parts[0], subtitle: subtitle || undefined };
}

const round = (v: number, d: number) => Math.round(v * 10 ** d) / 10 ** d;

export async function autocomplete(
  query: string,
  near: { lat: number; lng: number } | null,
  signal?: AbortSignal,
): Promise<Suggestion[]> {
  const q = query.trim();
  if (q.length < SEARCH.minChars) return [];
  // Position arrondie à ~10 km : même clé de cache pour des positions voisines
  const at = near ? `${round(near.lat, 1)},${round(near.lng, 1)}` : undefined;
  const key = `${q.toLowerCase()}|${at ?? '-'}`;
  return autocompleteCache.getOrFetch(key, async () => {
    const data = await hereGet<{ items: HereItem[] }>(
      'autocomplete',
      'https://autocomplete.search.hereapi.com/v1/autocomplete',
      { q, at, lang: 'fr-FR', limit: SEARCH.limit, ...(at ? {} : { in: 'countryCode:FRA' }) },
      { signal },
    );
    return (data.items ?? []).map((it) => ({ id: it.id, ...splitLabel(it), distanceM: it.distance }));
  });
}

export async function lookup(id: string, fallback?: Partial<Place>): Promise<Place> {
  return lookupCache.getOrFetch(id, async () => {
    const it = await hereGet<HereItem>('lookup', 'https://lookup.search.hereapi.com/v1/lookup', {
      id,
      lang: 'fr-FR',
    });
    // Le point d'accès (entrée côté route) est meilleur pour le guidage que le centre du bâtiment
    const pos = it.access?.[0] ?? it.position;
    if (!pos) throw new Error('Ce lieu n’a pas de coordonnées.');
    const { title, subtitle } = splitLabel(it);
    return { id: it.id, title: fallback?.title ?? title, subtitle: fallback?.subtitle ?? subtitle, lat: pos.lat, lng: pos.lng };
  });
}

export async function reverseGeocode(lat: number, lng: number): Promise<Place | null> {
  const key = `${round(lat, 4)},${round(lng, 4)}`; // ~10 m
  return revCache.getOrFetch(key, async () => {
    const data = await hereGet<{ items: HereItem[] }>(
      'revgeocode',
      'https://revgeocode.search.hereapi.com/v1/revgeocode',
      { at: `${lat},${lng}`, lang: 'fr-FR', limit: 1 },
    );
    const it = data.items?.[0];
    if (!it) return null;
    const { title, subtitle } = splitLabel(it);
    return { id: it.id, title, subtitle, lat, lng };
  });
}

/** Lieu « point sur la carte » sans appel réseau (si le géocodage inverse échoue). */
export function pointPlace(lat: number, lng: number): Place {
  return { id: `pt:${lat.toFixed(5)},${lng.toFixed(5)}`, title: 'Point sélectionné', subtitle: `${lat.toFixed(5)}, ${lng.toFixed(5)}`, lat, lng };
}

/**
 * Vérifie la clé : une seule requête d'autocomplétion, résultat mémorisé 24 h
 * par le KeyGate. Lève une HereError si la clé est absente ou refusée.
 */
export async function verifyApiKey(apiKey: string): Promise<void> {
  await hereGet('keyCheck', 'https://autocomplete.search.hereapi.com/v1/autocomplete', { q: 'Paris', limit: 1 }, { apiKey, timeoutMs: 8000 });
}
