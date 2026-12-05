import { useEffect, useState } from 'react';
import { useFavorites } from '../providers/FavoritesProvider';
import { useLocation } from '../providers/LocationProvider';
import { etaTo } from '../services/here/routingService';
import type { Route } from '../services/here/types';

/**
 * Temps estimé (avec trafic) vers « Maison », calculé dès l'ouverture.
 * Une seule requête, recalculée seulement si on s'est déplacé de ~1 km (cache 5 min).
 */
export function useHomeEta() {
  const { home } = useFavorites();
  const { position } = useLocation();
  const [route, setRoute] = useState<Route | null>(null);
  const [error, setError] = useState(false);
  const lat = position ? position.lat.toFixed(2) : null;
  const lng = position ? position.lng.toFixed(2) : null;

  useEffect(() => {
    if (!home || lat == null || lng == null) {
      setRoute(null);
      return;
    }
    let cancelled = false;
    etaTo({ lat: Number(lat), lng: Number(lng) }, home.place)
      .then((r) => !cancelled && (setRoute(r), setError(false)))
      .catch(() => !cancelled && setError(true));
    return () => {
      cancelled = true;
    };
  }, [home, lat, lng]);

  return { home, route, error };
}
