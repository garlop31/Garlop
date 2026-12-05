import { useEffect, useState } from 'react';
import { SEARCH } from '../config/constants';
import { errorMessage, isAbort } from '../services/http/hereClient';
import { autocomplete } from '../services/here/searchService';
import type { Suggestion } from '../services/here/types';
import { useDebounce } from './useDebounce';

/** Autocomplétion avec anti-rebond, annulation et cache (voir searchService). */
export function useAutocomplete(query: string, near: { lat: number; lng: number } | null) {
  const debounced = useDebounce(query, SEARCH.debounceMs);
  const [items, setItems] = useState<Suggestion[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Position arrondie : ne relance pas la recherche à chaque mouvement GPS
  const lat = near ? Math.round(near.lat * 10) / 10 : null;
  const lng = near ? Math.round(near.lng * 10) / 10 : null;

  useEffect(() => {
    if (debounced.trim().length < SEARCH.minChars) {
      setItems([]);
      setError(null);
      return;
    }
    const ctrl = new AbortController();
    setLoading(true);
    autocomplete(debounced, lat != null && lng != null ? { lat, lng } : null, ctrl.signal)
      .then((r) => {
        setItems(r);
        setError(null);
      })
      .catch((e) => !isAbort(e) && setError(errorMessage(e)))
      .finally(() => !ctrl.signal.aborted && setLoading(false));
    return () => ctrl.abort();
  }, [debounced, lat, lng]);

  return { items, loading: loading || (query !== debounced && query.trim().length >= SEARCH.minChars), error };
}
