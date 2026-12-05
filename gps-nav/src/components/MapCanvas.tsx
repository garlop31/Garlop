/**
 * Carte plein écran : fond HERE (raster), trafic coloré, incidents cliquables,
 * itinéraires (principal + alternatives), destination et position GPS.
 */
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import {
  Camera,
  GeoJSONSource,
  Layer,
  Map,
  Marker,
  UserLocation,
  type CameraRef,
  type ViewStateChangeEvent,
} from '@maplibre/maplibre-react-native';
import { memo, useMemo, type Ref } from 'react';
import { StyleSheet, View } from 'react-native';
import { ENV } from '../config/env';
import { TRAFFIC_COLORS } from '../config/theme';
import { usePalette } from '../providers/SettingsProvider';
import { hereRasterStyle } from '../services/here/mapTiles';
import type { FlowSegment, Place, Route, TrafficIncident } from '../services/here/types';
import type { LngLat } from '../utils/geo';
import { INCIDENT_ICONS, incidentColor } from './incidentStyle';

const MAX_INCIDENT_MARKERS = 60;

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
  /** Mode conduite : carte inclinée, ornements cachés. */
  driving?: boolean;
}

function flowColor(s: FlowSegment) {
  if (s.closed) return TRAFFIC_COLORS.closed;
  if (s.jamFactor >= 8) return TRAFFIC_COLORS.jam;
  if (s.jamFactor >= 4) return TRAFFIC_COLORS.slow;
  return TRAFFIC_COLORS.free;
}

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
  const mapStyle = useMemo(() => hereRasterStyle(p.hereStyle, p.mapBackground), [p.hereStyle, p.mapBackground]);

  const flowGeoJSON = useMemo<GeoJSON.FeatureCollection>(
    () => ({
      type: 'FeatureCollection',
      features: flow.map((s, i) => ({
        type: 'Feature',
        id: i,
        properties: { color: flowColor(s), jam: s.jamFactor },
        geometry: { type: 'LineString', coordinates: s.coordinates },
      })),
    }),
    [flow],
  );

  const routesGeoJSON = useMemo<GeoJSON.FeatureCollection>(
    () => ({
      type: 'FeatureCollection',
      // Les alternatives d'abord, l'itinéraire choisi en dernier (dessiné au-dessus)
      features: [...routes]
        .sort((a, b) => Number(a.id === selectedRouteId) - Number(b.id === selectedRouteId))
        .map((r) => ({
          type: 'Feature',
          properties: { id: r.id, selected: r.id === selectedRouteId ? 1 : 0 },
          geometry: { type: 'LineString', coordinates: r.coordinates },
        })),
    }),
    [routes, selectedRouteId],
  );

  const shownIncidents = incidents.slice(0, MAX_INCIDENT_MARKERS);

  return (
    <Map
      style={StyleSheet.absoluteFill}
      mapStyle={mapStyle}
      logo={false}
      attribution
      attributionPosition={{ bottom: 8, left: 8 }}
      compass={!driving}
      compassPosition={{ top: 140, right: 16 }}
      touchPitch={!driving}
      onRegionDidChange={onRegionDidChange ? (e) => onRegionDidChange(e.nativeEvent) : undefined}
      onLongPress={onLongPress ? (e) => onLongPress(e.nativeEvent.lngLat as LngLat) : undefined}
    >
      <Camera ref={cameraRef} initialViewState={{ center: initialCenter, zoom: initialZoom }} />

      {/* Fluidité du trafic : sous les itinéraires */}
      <GeoJSONSource id="traffic-flow" data={flowGeoJSON}>
        <Layer
          id="traffic-flow-line"
          type="line"
          layerIndex={2}
          layout={{ 'line-cap': 'round', 'line-join': 'round' }}
          paint={{
            'line-color': ['get', 'color'],
            'line-width': ['interpolate', ['linear'], ['zoom'], 11, 1.5, 14, 3, 17, 6],
            'line-opacity': 0.85,
          }}
        />
      </GeoJSONSource>

      {routes.length > 0 && (
        <GeoJSONSource
          id="routes"
          data={routesGeoJSON}
          onPress={(e) => {
            const id = e.nativeEvent.features?.[0]?.properties?.id;
            if (typeof id === 'string') onSelectRoute?.(id);
          }}
        >
          <Layer
            id="routes-alt"
            type="line"
            filter={['==', ['get', 'selected'], 0]}
            layout={{ 'line-cap': 'round', 'line-join': 'round' }}
            paint={{ 'line-color': p.routeAlt, 'line-width': 7, 'line-opacity': 0.8 }}
          />
          <Layer
            id="routes-casing"
            type="line"
            filter={['==', ['get', 'selected'], 1]}
            layout={{ 'line-cap': 'round', 'line-join': 'round' }}
            paint={{ 'line-color': p.routeCasing, 'line-width': driving ? 14 : 11 }}
          />
          <Layer
            id="routes-main"
            type="line"
            filter={['==', ['get', 'selected'], 1]}
            layout={{ 'line-cap': 'round', 'line-join': 'round' }}
            paint={{ 'line-color': p.route, 'line-width': driving ? 9 : 7 }}
          />
        </GeoJSONSource>
      )}

      {shownIncidents.map((i) => (
        <Marker key={i.id} id={`inc-${i.id}`} lngLat={i.position} anchor="center" onPress={() => onIncidentPress?.(i)}>
          <View
            style={[styles.incident, { backgroundColor: incidentColor(i), borderColor: p.surface }]}
            accessibilityLabel={`Incident : ${i.summary}`}
          >
            <MaterialCommunityIcons name={INCIDENT_ICONS[i.type]} size={18} color="#fff" />
          </View>
        </Marker>
      ))}

      {destination && (
        <Marker id="destination" lngLat={[destination.lng, destination.lat]} anchor="bottom">
          <View style={styles.pin}>
            <MaterialCommunityIcons name="map-marker" size={46} color={p.danger} />
          </View>
        </Marker>
      )}

      {showUser && <UserLocation heading animated accuracy={!driving} />}
    </Map>
  );
});

export const DEFAULT_CENTER: LngLat = [ENV.defaultCenter.lng, ENV.defaultCenter.lat];

const styles = StyleSheet.create({
  incident: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    elevation: 4,
  },
  pin: { alignItems: 'center' },
});
