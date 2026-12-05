/**
 * TrafficProvider — isolé du reste de l'app.
 * Charge la fluidité et les incidents HERE Traffic v7 :
 *  - pour la zone VISIBLE de la carte (au-delà d'un certain zoom seulement) ;
 *  - pour le « couloir » du trajet à venir pendant la navigation.
 * Les bbox sont alignées sur une grille et mises en cache pour limiter le quota.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { TRAFFIC } from '../config/constants';
import { errorMessage, isAbort } from '../services/http/hereClient';
import { fetchFlow, fetchIncidents } from '../services/here/trafficService';
import type { FlowSegment, TrafficIncident } from '../services/here/types';
import { boundsOf, expandBounds, snapBounds, type Bounds, type LngLat } from '../utils/geo';
import { useSettings } from './SettingsProvider';

interface Ctx {
  flow: FlowSegment[];
  incidents: TrafficIncident[];
  /** Incidents sur le trajet à venir (navigation). */
  corridorIncidents: TrafficIncident[];
  loading: boolean;
  error: string | null;
  /** Indication non bloquante (ex. « Zoome pour voir le trafic »). */
  hint: string | null;
  lastUpdated: number | null;
  onViewportChange: (bounds: Bounds, zoom: number) => void;
  setCorridor: (coords: LngLat[] | null) => void;
  refresh: () => void;
}
const TrafficContext = createContext<Ctx | null>(null);

const key = (b: Bounds) => b.join(',');
const span = (b: Bounds) => Math.max(b[2] - b[0], b[3] - b[1]);

export function TrafficProvider({ children }: { children: ReactNode }) {
  const { settings } = useSettings();
  const { showFlow, showIncidents, incidentAlerts } = settings;

  const [flow, setFlow] = useState<FlowSegment[]>([]);
  const [viewIncidents, setViewIncidents] = useState<TrafficIncident[]>([]);
  const [corridorIncidents, setCorridorIncidents] = useState<TrafficIncident[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hint, setHint] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<number | null>(null);

  const viewport = useRef<{ bounds: Bounds; zoom: number } | null>(null);
  const debounce = useRef<ReturnType<typeof setTimeout> | null>(null);
  const abort = useRef<AbortController | null>(null);
  const corridorKey = useRef<string | null>(null);
  const corridorTimer = useRef<ReturnType<typeof setInterval> | null>(null);

  const loadViewport = useCallback(async () => {
    const vp = viewport.current;
    if (!vp) return;
    const wantFlow = showFlow && vp.zoom >= TRAFFIC.minZoomFlow;
    const wantIncidents = showIncidents && vp.zoom >= TRAFFIC.minZoomIncidents;
    if (!wantFlow) setFlow([]);
    if (!wantIncidents) setViewIncidents([]);
    if (!wantFlow && !wantIncidents) {
      setHint(showFlow || showIncidents ? 'Zoome pour afficher le trafic' : null);
      return;
    }
    const bbox = snapBounds(vp.bounds, TRAFFIC.gridDeg);
    if (span(bbox) > TRAFFIC.maxSpanDeg) {
      setHint('Zoome pour afficher le trafic');
      return;
    }
    setHint(null);
    abort.current?.abort();
    const ctrl = new AbortController();
    abort.current = ctrl;
    setLoading(true);
    try {
      const [f, i] = await Promise.all([
        wantFlow ? fetchFlow(bbox, ctrl.signal) : Promise.resolve([]),
        wantIncidents ? fetchIncidents(bbox, ctrl.signal) : Promise.resolve([]),
      ]);
      if (ctrl.signal.aborted) return;
      setFlow(f);
      setViewIncidents(i);
      setError(null);
      setLastUpdated(Date.now());
    } catch (e) {
      if (!isAbort(e)) setError(errorMessage(e));
    } finally {
      if (abort.current === ctrl) setLoading(false);
    }
  }, [showFlow, showIncidents]);

  const onViewportChange = useCallback(
    (bounds: Bounds, zoom: number) => {
      viewport.current = { bounds, zoom };
      if (debounce.current) clearTimeout(debounce.current);
      debounce.current = setTimeout(loadViewport, TRAFFIC.debounceMs);
    },
    [loadViewport],
  );

  // Rechargement quand on active/désactive une couche
  useEffect(() => {
    void loadViewport();
  }, [loadViewport]);

  const loadCorridor = useCallback(async (bbox: Bounds) => {
    try {
      setCorridorIncidents(await fetchIncidents(bbox));
    } catch (e) {
      if (!isAbort(e)) setError(errorMessage(e));
    }
  }, []);

  const setCorridor = useCallback(
    (coords: LngLat[] | null) => {
      const b = coords && coords.length > 1 ? boundsOf(coords) : null;
      if (!b || !(showIncidents || incidentAlerts)) {
        corridorKey.current = null;
        if (corridorTimer.current) clearInterval(corridorTimer.current);
        corridorTimer.current = null;
        setCorridorIncidents([]);
        return;
      }
      const bbox = snapBounds(expandBounds(b, 300), TRAFFIC.gridDeg);
      if (span(bbox) > TRAFFIC.maxSpanDeg * 2) return; // trop grand : on attend d'avancer
      const k = key(bbox);
      if (k === corridorKey.current) return;
      corridorKey.current = k;
      void loadCorridor(bbox);
      if (corridorTimer.current) clearInterval(corridorTimer.current);
      corridorTimer.current = setInterval(() => void loadCorridor(bbox), TRAFFIC.corridorRefreshMs);
    },
    [loadCorridor, showIncidents, incidentAlerts],
  );

  useEffect(
    () => () => {
      if (corridorTimer.current) clearInterval(corridorTimer.current);
      if (debounce.current) clearTimeout(debounce.current);
      abort.current?.abort();
    },
    [],
  );

  const incidents = useMemo(() => {
    if (!showIncidents) return [];
    const map = new Map<string, TrafficIncident>();
    for (const i of [...viewIncidents, ...corridorIncidents]) map.set(i.id, i);
    return [...map.values()];
  }, [viewIncidents, corridorIncidents, showIncidents]);

  const value = useMemo<Ctx>(
    () => ({
      flow: showFlow ? flow : [],
      incidents,
      corridorIncidents,
      loading,
      error,
      hint,
      lastUpdated,
      onViewportChange,
      setCorridor,
      refresh: () => void loadViewport(),
    }),
    [flow, showFlow, incidents, corridorIncidents, loading, error, hint, lastUpdated, onViewportChange, setCorridor, loadViewport],
  );
  return <TrafficContext.Provider value={value}>{children}</TrafficContext.Provider>;
}

export function useTraffic() {
  const ctx = useContext(TrafficContext);
  if (!ctx) throw new Error('useTraffic hors TrafficProvider');
  return ctx;
}
