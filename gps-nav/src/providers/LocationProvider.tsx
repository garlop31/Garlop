import { AppState } from 'react-native';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  getLastKnown,
  getPermissionState,
  openAppSettings,
  requestPermission,
  watchPosition,
  type PermissionState,
  type Position,
  type Precision,
} from '../services/geolocation/locationService';

interface Ctx {
  permission: PermissionState;
  /** Autorisé, mais aucune position reçue depuis un moment (GPS coupé, signal absent). */
  noSignal: boolean;
  position: Position | null;
  error: string | null;
  request: () => Promise<void>;
  openSettings: () => void;
  setPrecision: (p: Precision) => void;
}
const LocationContext = createContext<Ctx | null>(null);

export function LocationProvider({ children }: { children: ReactNode }) {
  const [permission, setPermission] = useState<PermissionState>('unknown');
  const [position, setPosition] = useState<Position | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [precision, setPrecision] = useState<Precision>('normal');
  const [noSignal, setNoSignal] = useState(false);

  useEffect(() => {
    if (permission !== 'granted' || position) {
      setNoSignal(false);
      return;
    }
    const t = setTimeout(() => setNoSignal(true), 12_000);
    return () => clearTimeout(t);
  }, [permission, position]);
  const stopRef = useRef<(() => void) | null>(null);

  const request = useCallback(async () => {
    setPermission(await requestPermission());
  }, []);

  // Demande initiale + nouvelle vérification au retour dans l'app (l'utilisateur
  // a pu autoriser la localisation dans les réglages du téléphone)
  useEffect(() => {
    (async () => {
      const state = await getPermissionState();
      setPermission(state === 'unknown' || state === 'denied' ? await requestPermission() : state);
    })();
    const sub = AppState.addEventListener('change', async (s) => {
      if (s === 'active') setPermission(await getPermissionState());
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (permission !== 'granted') return;
    let cancelled = false;
    getLastKnown().then((p) => !cancelled && p && setPosition((cur) => cur ?? p));
    watchPosition(
      precision,
      (p) => {
        setError(null);
        setPosition(p);
      },
      (msg) => setError(msg),
    )
      .then((stop) => {
        if (cancelled) stop();
        else stopRef.current = stop;
      })
      .catch((e) => setError(String(e)));
    return () => {
      cancelled = true;
      stopRef.current?.();
      stopRef.current = null;
    };
  }, [permission, precision]);

  const value = useMemo<Ctx>(
    () => ({ permission, noSignal, position, error, request, openSettings: openAppSettings, setPrecision }),
    [permission, noSignal, position, error, request],
  );
  return <LocationContext.Provider value={value}>{children}</LocationContext.Provider>;
}

export function useLocation() {
  const ctx = useContext(LocationContext);
  if (!ctx) throw new Error('useLocation hors LocationProvider');
  return ctx;
}
