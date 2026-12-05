/**
 * Carte — version WEB (MapLibre GL JS). Même interface que MapCanvas.tsx (natif) :
 * fond HERE, trafic coloré, incidents cliquables, itinéraires, destination,
 * position GPS, et une « caméra » (cameraRef) aux mêmes méthodes.
 */
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import type { CameraRef, ViewStateChangeEvent } from '@maplibre/maplibre-react-native';
import * as maplibregl from 'maplibre-gl';
import type { GeoJSONSource, Map as GLMap, RasterTileSource } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { memo, useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from 'react';
import { createPortal } from 'react-dom';
import { View } from 'react-native';
import { ENV } from '../config/env';
import { TRAFFIC_COLORS } from '../config/theme';
import { useLocation } from '../providers/LocationProvider';
import { usePalette } from '../providers/SettingsProvider';
import { hereRasterStyle } from '../services/here/mapTiles';
import type { FlowSegment, Place, Route, TrafficIncident } from '../services/here/types';
import { quota } from '../services/storage/quotaService';
import type { LngLat } from '../utils/geo';
import { INCIDENT_ICONS, incidentColor } from './incidentStyle';

const MAX_INCIDENT_MARKERS = 60;
const LONG_PRESS_MS = 600;

interface Props {
  cameraRef: Ref<CameraRef>;
  initialCenter: LngLat;
  initialZoom?: number;
  routes?: Route[];
  selectedRouteId?: string | null;
  onSelectRoute?: (id: string) => void;
  destination?: Place | null;
  flow?: FlowSegment[];
  incidents?: TrafficIncident[];
  showUser: boolean;
  onRegionDidChange?: (e: ViewStateChangeEvent) => void;
  onLongPress?: (lngLat: LngLat) => void;
  onIncidentPress?: (i: TrafficIncident) => void;
  driving?: boolean;
}

function flowColor(s: FlowSegment) {
  if (s.closed) return TRAFFIC_COLORS.closed;
  if (s.jamFactor >= 8) return TRAFFIC_COLORS.jam;
  if (s.jamFactor >= 4) return TRAFFIC_COLORS.slow;
  return TRAFFIC_COLORS.free;
}

type Padding = { top?: number; right?: number; bottom?: number; left?: number } | undefined;
const pad = (p: Padding) => (p ? { top: p.top ?? 0, right: p.right ?? 0, bottom: p.bottom ?? 0, left: p.left ?? 0 } : undefined);
const linear = (t: number) => t;

/** MapLibre GL JS n'accepte pas les options présentes mais `undefined` : on les retire. */
function clean<T extends Record<string, unknown>>(o: T): T {
  const out = {} as T;
  for (const k of Object.keys(o) as (keyof T)[]) if (o[k] !== undefined) out[k] = o[k];
  return out;
}

const EMPTY: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };

export const MapCanvas = memo(function MapCanvas({
  cameraRef,
  initialCenter,
  initialZoom = 14,
  routes = [],
  selectedRouteId,
  onSelectRoute,
  destination,
  flow = [],
  incidents = [],
  showUser,
  onRegionDidChange,
  onLongPress,
  onIncidentPress,
  driving,
}: Props) {
  const p = usePalette();
  const { position } = useLocation();
  const container = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<GLMap | null>(null);
  const [ready, setReady] = useState(false);

  // Rappels toujours à jour sans ré-attacher les écouteurs de la carte
  const cb = useRef({ onRegionDidChange, onLongPress, onSelectRoute });
  cb.current = { onRegionDidChange, onLongPress, onSelectRoute };

  // ---------- création de la carte ----------
  useEffect(() => {
    if (!container.current) return;
    const map = new maplibregl.Map({
      container: container.current,
      style: hereRasterStyle(p.hereStyle, p.mapBackground) as maplibregl.StyleSpecification,
      center: initialCenter,
      zoom: initialZoom,
      attributionControl: { compact: true },
      // Comptage exact des tuiles HERE pour l'estimation du quota
      transformRequest: (url, type) => {
        if (type === 'Tile' && url.includes('hereapi.com')) quota.record('mapTiles');
        return { url };
      },
    });
    mapRef.current = map;

    map.on('load', () => {
      map.addSource('traffic-flow', { type: 'geojson', data: EMPTY });
      map.addLayer({
        id: 'traffic-flow-line',
        type: 'line',
        source: 'traffic-flow',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': ['get', 'color'],
          'line-width': ['interpolate', ['linear'], ['zoom'], 11, 1.5, 14, 3, 17, 6],
          'line-opacity': 0.85,
        },
      });
      map.addSource('routes', { type: 'geojson', data: EMPTY });
      const lineLayout = { 'line-cap': 'round', 'line-join': 'round' } as const;
      map.addLayer({ id: 'routes-alt', type: 'line', source: 'routes', filter: ['==', ['get', 'selected'], 0], layout: lineLayout, paint: { 'line-color': '#888', 'line-width': 7, 'line-opacity': 0.8 } });
      map.addLayer({ id: 'routes-casing', type: 'line', source: 'routes', filter: ['==', ['get', 'selected'], 1], layout: lineLayout, paint: { 'line-color': '#000', 'line-width': 11 } });
      map.addLayer({ id: 'routes-main', type: 'line', source: 'routes', filter: ['==', ['get', 'selected'], 1], layout: lineLayout, paint: { 'line-color': '#0af', 'line-width': 7 } });
      setReady(true);
    });

    map.on('moveend', (e) => {
      const b = map.getBounds();
      const c = map.getCenter();
      cb.current.onRegionDidChange?.({
        center: [c.lng, c.lat],
        zoom: map.getZoom(),
        bearing: map.getBearing(),
        pitch: map.getPitch(),
        bounds: [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()],
        animated: false,
        // Un mouvement lancé par le code (caméra) n'a pas d'événement d'origine
        userInteraction: !!(e as { originalEvent?: unknown }).originalEvent,
      });
    });

    // Choix d'un itinéraire en touchant son tracé
    map.on('click', 'routes-alt', (e) => {
      const id = e.features?.[0]?.properties?.id;
      if (typeof id === 'string') cb.current.onSelectRoute?.(id);
    });
    map.on('mouseenter', 'routes-alt', () => (map.getCanvas().style.cursor = 'pointer'));
    map.on('mouseleave', 'routes-alt', () => (map.getCanvas().style.cursor = ''));

    // Appui long (tactile) ou clic droit (ordinateur) : choisir un point
    let timer: ReturnType<typeof setTimeout> | null = null;
    const cancel = () => {
      if (timer) clearTimeout(timer);
      timer = null;
    };
    map.on('touchstart', (e) => {
      cancel();
      if (e.points.length !== 1) return;
      timer = setTimeout(() => cb.current.onLongPress?.([e.lngLat.lng, e.lngLat.lat]), LONG_PRESS_MS);
    });
    map.on('touchend', cancel);
    map.on('touchcancel', cancel);
    map.on('movestart', cancel);
    map.on('contextmenu', (e) => cb.current.onLongPress?.([e.lngLat.lng, e.lngLat.lat]));

    return () => {
      cancel();
      setReady(false);
      map.remove();
      mapRef.current = null;
    };
    // La carte n'est créée qu'une fois ; le reste est mis à jour par les effets ci-dessous
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---------- caméra : mêmes méthodes que la caméra native ----------
  useImperativeHandle(
    cameraRef,
    (): CameraRef => ({
      jumpTo: ({ center, zoom, bearing, pitch, padding }) => mapRef.current?.jumpTo(clean({ center, zoom, bearing, pitch, padding: pad(padding) })),
      easeTo: ({ center, zoom, bearing, pitch, padding, duration = 500, easing }) =>
        mapRef.current?.easeTo(clean({ center, zoom, bearing, pitch, padding: pad(padding), duration, easing: easing === 'linear' ? linear : undefined })),
      flyTo: ({ center, zoom, bearing, pitch, padding, duration = 2000 }) =>
        mapRef.current?.flyTo(clean({ center, zoom, bearing, pitch, padding: pad(padding), duration })),
      fitBounds: (b, { padding, duration = 1000, bearing, pitch } = {}) =>
        mapRef.current?.fitBounds(
          [
            [b[0], b[1]],
            [b[2], b[3]],
          ],
          clean({ padding: pad(padding) ?? 40, duration, bearing, pitch }),
        ),
      zoomTo: (zoom, { duration = 500 } = {}) => mapRef.current?.zoomTo(zoom, { duration }),
      setStop: async () => {},
    }),
    [],
  );

  // ---------- thème jour/nuit ----------
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    const style = hereRasterStyle(p.hereStyle, p.mapBackground);
    const src = style.sources.here as { tiles: string[] };
    (map.getSource('here') as RasterTileSource | undefined)?.setTiles(src.tiles);
    map.setPaintProperty('background', 'background-color', p.mapBackground);
    map.setPaintProperty('routes-alt', 'line-color', p.routeAlt);
    map.setPaintProperty('routes-casing', 'line-color', p.routeCasing);
    map.setPaintProperty('routes-main', 'line-color', p.route);
  }, [p, ready]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    map.setPaintProperty('routes-casing', 'line-width', driving ? 14 : 11);
    map.setPaintProperty('routes-main', 'line-width', driving ? 9 : 7);
  }, [driving, ready]);

  // ---------- données ----------
  useEffect(() => {
    if (!ready) return;
    (mapRef.current?.getSource('traffic-flow') as GeoJSONSource | undefined)?.setData({
      type: 'FeatureCollection',
      features: flow.map((s) => ({
        type: 'Feature',
        properties: { color: flowColor(s) },
        geometry: { type: 'LineString', coordinates: s.coordinates },
      })),
    });
  }, [flow, ready]);

  useEffect(() => {
    if (!ready) return;
    (mapRef.current?.getSource('routes') as GeoJSONSource | undefined)?.setData({
      type: 'FeatureCollection',
      features: [...routes]
        .sort((a, b) => Number(a.id === selectedRouteId) - Number(b.id === selectedRouteId))
        .map((r) => ({
          type: 'Feature',
          properties: { id: r.id, selected: r.id === selectedRouteId ? 1 : 0 },
          geometry: { type: 'LineString', coordinates: r.coordinates },
        })),
    });
  }, [routes, selectedRouteId, ready]);

  // ---------- marqueurs HTML (le contenu est rendu par React via des portails) ----------
  const markers = useRef(new Map<string, maplibregl.Marker>());
  const [slots, setSlots] = useState<{ id: string; el: HTMLElement }[]>([]);

  const wanted = useMemo(() => {
    const list: { id: string; lngLat: LngLat; anchor: 'center' | 'bottom' }[] = incidents
      .slice(0, MAX_INCIDENT_MARKERS)
      .map((i) => ({ id: `inc:${i.id}`, lngLat: i.position, anchor: 'center' }));
    if (destination) list.push({ id: 'destination', lngLat: [destination.lng, destination.lat], anchor: 'bottom' });
    if (showUser && position) list.push({ id: 'user', lngLat: [position.lng, position.lat], anchor: 'center' });
    return list;
  }, [incidents, destination, showUser, position]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    const keep = new Set(wanted.map((w) => w.id));
    for (const [id, m] of markers.current) {
      if (!keep.has(id)) {
        m.remove();
        markers.current.delete(id);
      }
    }
    let changed = false;
    for (const w of wanted) {
      const existing = markers.current.get(w.id);
      if (existing) {
        existing.setLngLat(w.lngLat);
        continue;
      }
      const el = document.createElement('div');
      const m = new maplibregl.Marker({ element: el, anchor: w.anchor }).setLngLat(w.lngLat).addTo(map);
      markers.current.set(w.id, m);
      changed = true;
    }
    if (changed || slots.length !== markers.current.size) {
      setSlots([...markers.current.entries()].map(([id, m]) => ({ id, el: m.getElement() })));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wanted, ready]);

  const byId = useMemo(() => new Map(incidents.map((i) => [`inc:${i.id}`, i])), [incidents]);
  const heading = position?.heading;

  return (
    <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}>
      <div
        ref={container}
        style={{ position: 'absolute', inset: 0, WebkitTouchCallout: 'none', userSelect: 'none', WebkitUserSelect: 'none' }}
      />
      {slots.map(({ id, el }) => {
        if (id === 'user') {
          return createPortal(
            <div style={{ position: 'relative', width: 26, height: 26 }}>
              {heading != null && (
                <div
                  style={{
                    position: 'absolute',
                    left: 5,
                    top: -14,
                    width: 0,
                    height: 0,
                    borderLeft: '8px solid transparent',
                    borderRight: '8px solid transparent',
                    borderBottom: `16px solid ${p.primary}`,
                    transformOrigin: '8px 27px',
                    transform: `rotate(${heading}deg)`,
                  }}
                />
              )}
              <div style={{ width: 22, height: 22, borderRadius: '50%', boxSizing: 'border-box', background: p.primary, border: '3px solid #fff', boxShadow: '0 0 0 6px rgba(51,204,255,0.25)' }} />
            </div>,
            el,
            id,
          );
        }
        if (id === 'destination') {
          return createPortal(<MaterialCommunityIcons name="map-marker" size={46} color={p.danger} />, el, id);
        }
        const inc = byId.get(id);
        if (!inc) return null;
        return createPortal(
          <div
            role="button"
            aria-label={`Incident : ${inc.summary}`}
            onClick={(e) => {
              e.stopPropagation();
              onIncidentPress?.(inc);
            }}
            style={{
              width: 34,
              height: 34,
              borderRadius: 17,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              background: incidentColor(inc),
              border: `2px solid ${p.surface}`,
              cursor: 'pointer',
              boxShadow: '0 2px 6px rgba(0,0,0,.4)',
            }}
          >
            <MaterialCommunityIcons name={INCIDENT_ICONS[inc.type]} size={18} color="#fff" />
          </div>,
          el,
          id,
        );
      })}
    </View>
  );
});

export const DEFAULT_CENTER: LngLat = [ENV.defaultCenter.lng, ENV.defaultCenter.lat];
