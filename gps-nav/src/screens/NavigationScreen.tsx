/**
 * Écran de conduite plein écran : consigne (flèche, distance, rue), ETA,
 * temps et distance restants, retard trafic, alertes incidents, recalculs.
 */
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import type { CameraRef, ViewStateChangeEvent } from '@maplibre/maplibre-react-native';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useDialog } from '../providers/DialogProvider';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Banner } from '../components/Banner';
import { IncidentCard } from '../components/IncidentCard';
import { INCIDENT_ICONS } from '../components/incidentStyle';
import { ManeuverIcon } from '../components/ManeuverIcon';
import { MapCanvas } from '../components/MapCanvas';
import { RoundButton } from '../components/RoundButton';
import { defaultInstruction } from '../navigation/navigationEngine';
import { useNavigation } from '../navigation/useNavigation';
import { useLocation } from '../providers/LocationProvider';
import { usePalette, useSettings } from '../providers/SettingsProvider';
import { useTraffic } from '../providers/TrafficProvider';
import { estimateTilesForViewChange } from '../services/here/mapTiles';
import { INCIDENT_LABELS } from '../services/here/trafficService';
import type { Route, TrafficIncident } from '../services/here/types';
import { bearing, boundsOf } from '../utils/geo';
import { formatClock, formatDelay, formatDistance, formatDuration } from '../utils/format';

interface Props {
  route: Route;
  onExit: (arrived: boolean) => void;
}

export function NavigationScreen({ route: initialRoute, onExit }: Props) {
  // L'écran reste allumé pendant la conduite (sur le web : si le navigateur le permet)
  useEffect(() => {
    activateKeepAwakeAsync('nav').catch(() => {});
    return () => {
      void Promise.resolve()
        .then(() => deactivateKeepAwake('nav'))
        .catch(() => {});
    };
  }, []);
  const p = usePalette();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const { settings, update } = useSettings();
  const { position, permission } = useLocation();
  const traffic = useTraffic();
  const nav = useNavigation(initialRoute);
  const { confirm } = useDialog();
  const { route, progress } = nav;

  const cameraRef = useRef<CameraRef>(null);
  const [following, setFollowing] = useState(true);
  const [incident, setIncident] = useState<TrafficIncident | null>(null);

  // Caméra qui suit le véhicule, orientée dans le sens de la marche
  useEffect(() => {
    if (!following || !position) return;
    let heading = position.heading;
    if (heading == null && progress) {
      const a = route.coordinates[progress.index];
      const b = route.coordinates[Math.min(progress.index + 1, route.coordinates.length - 1)];
      if (a && b && (a[0] !== b[0] || a[1] !== b[1])) heading = bearing(a, b);
    }
    const fast = (position.speed ?? 0) > 22;
    cameraRef.current?.easeTo({
      center: progress && progress.distanceToRouteM < 25 ? progress.snapped : [position.lng, position.lat],
      zoom: fast ? 15.5 : 17,
      pitch: 55,
      bearing: heading ?? undefined,
      padding: { top: height * 0.45, bottom: 0, left: 0, right: 0 },
      duration: 900,
      easing: 'linear',
    });
  }, [position, progress, following, route, height]);

  const overview = useCallback(() => {
    setFollowing(false);
    const b = boundsOf(route.coordinates);
    if (b) cameraRef.current?.fitBounds(b, { padding: { top: 220, bottom: 220, left: 50, right: 50 }, pitch: 0, bearing: 0, duration: 900 });
  }, [route]);

  const onRegionDidChange = useCallback(
    (e: ViewStateChangeEvent) => {
      if (e.userInteraction) setFollowing(false);
      traffic.onViewportChange(e.bounds, e.zoom);
      estimateTilesForViewChange(e.zoom);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [traffic.onViewportChange],
  );

  const stop = async () => {
    if (await confirm('Arrêter la navigation ?', undefined, 'Arrêter', true)) onExit(false);
  };

  const m = progress ? route.maneuvers[progress.maneuverIndex] : route.maneuvers[1] ?? route.maneuvers[0];
  const next = progress ? route.maneuvers[progress.maneuverIndex + 1] : undefined;
  const showNext = next && m && next.atM - m.atM < 200;
  const street = m?.roadName ?? m?.roadNumber;
  const instruction = m ? m.instruction || defaultInstruction(m) : 'Suivez l’itinéraire';
  const remainingS = progress?.remainingS ?? route.durationS;
  const delay = formatDelay(route.delayS);
  const speedKmh = position?.speed != null ? Math.round(position.speed * 3.6) : null;

  return (
    <View style={[styles.root, { backgroundColor: p.bg }]}>
      <MapCanvas
        cameraRef={cameraRef}
        initialCenter={position ? [position.lng, position.lat] : route.coordinates[0]}
        initialZoom={17}
        routes={[route]}
        selectedRouteId={route.id}
        destination={route.destination}
        flow={traffic.flow}
        incidents={traffic.incidents}
        showUser={permission === 'granted'}
        onRegionDidChange={onRegionDidChange}
        onIncidentPress={setIncident}
        driving
      />

      {/* Consigne principale */}
      <View style={[styles.top, { top: insets.top + 8 }]}>
        <View style={[styles.maneuver, { backgroundColor: p.primary }]} accessibilityLiveRegion="polite">
          <ManeuverIcon maneuver={m} size={64} color={p.primaryText} />
          <View style={{ flex: 1 }}>
            <Text style={[styles.distance, { color: p.primaryText }]}>
              {progress ? formatDistance(progress.distanceToManeuverM) : formatDistance(m?.atM ?? 0)}
            </Text>
            <Text numberOfLines={2} style={[styles.street, { color: p.primaryText }]}>
              {street ?? instruction}
            </Text>
          </View>
        </View>
        {showNext && (
          <View style={[styles.then, { backgroundColor: p.routeCasing }]}>
            <Text style={styles.thenText}>Puis</Text>
            <ManeuverIcon maneuver={next} size={24} color="#fff" />
          </View>
        )}

        {nav.alert && (
          <View style={[styles.alert, { backgroundColor: p.warning }]} accessibilityRole="alert">
            <MaterialCommunityIcons name={INCIDENT_ICONS[nav.alert.incident.type]} size={28} color="#1a1200" />
            <Text style={styles.alertText}>
              {INCIDENT_LABELS[nav.alert.incident.type]} dans {formatDistance(nav.alert.distanceM)}
            </Text>
          </View>
        )}

        {nav.offer && (
          <Banner
            icon="source-branch"
            tone="info"
            text={`Trajet plus rapide : −${formatDuration(nav.offer.gainS)}`}
            action={{ label: 'Prendre', onPress: nav.acceptOffer }}
            onClose={nav.dismissOffer}
          />
        )}
        {nav.rerouting && <Banner icon="refresh" tone="info" text="Recalcul de l’itinéraire…" />}
        {nav.notice && !nav.rerouting && <Banner icon="information-outline" tone="info" text={nav.notice} />}
        {permission !== 'granted' && <Banner icon="crosshairs-off" tone="danger" text="Localisation indisponible : guidage impossible." />}
      </View>

      {/* Boutons latéraux */}
      <View style={[styles.side, { bottom: insets.bottom + 140 }]}>
        {speedKmh != null && (
          <View style={[styles.speed, { backgroundColor: p.surface, borderColor: p.border }]}>
            <Text style={[styles.speedValue, { color: p.text }]}>{speedKmh}</Text>
            <Text style={[styles.speedUnit, { color: p.textMuted }]}>km/h</Text>
          </View>
        )}
        <RoundButton
          icon={settings.voice ? 'volume-high' : 'volume-off'}
          label={settings.voice ? 'Couper la voix' : 'Activer la voix'}
          onPress={() => update({ voice: !settings.voice })}
        />
        <RoundButton icon="map-marker-path" label="Vue d’ensemble" onPress={overview} />
        {!following && <RoundButton icon="navigation-variant" tone="primary" label="Recentrer" onPress={() => setFollowing(true)} />}
      </View>

      {/* Barre du bas */}
      <View style={[styles.bottom, { backgroundColor: p.surface, paddingBottom: insets.bottom + 12 }]}>
        <RoundButton icon="close" tone="danger" label="Arrêter la navigation" size={60} onPress={stop} />
        <View style={styles.stats}>
          <Text style={[styles.eta, { color: p.success }]}>{formatClock(progress?.eta ?? new Date(Date.now() + remainingS * 1000))}</Text>
          <Text style={[styles.statsSub, { color: p.textMuted }]}>
            {formatDuration(remainingS)} · {formatDistance(progress?.remainingM ?? route.lengthM)}
          </Text>
          {delay && <Text style={[styles.delay, { color: route.delayS > 600 ? p.danger : p.warning }]}>{delay} dus au trafic</Text>}
        </View>
        <RoundButton icon="refresh" label="Recalculer l’itinéraire" size={60} loading={nav.rerouting} onPress={nav.reroute} />
      </View>

      {progress?.arrived && (
        <View style={[styles.arrived, { backgroundColor: p.surface }]}>
          <MaterialCommunityIcons name="flag-checkered" size={48} color={p.success} />
          <Text style={[styles.arrivedTitle, { color: p.text }]}>Vous êtes arrivé</Text>
          <Text style={{ color: p.textMuted, fontSize: 16 }}>{route.destination.title}</Text>
          <Pressable onPress={() => onExit(true)} style={[styles.arrivedBtn, { backgroundColor: p.primary }]}>
            <Text style={{ color: p.primaryText, fontWeight: '800', fontSize: 18 }}>Terminer</Text>
          </Pressable>
        </View>
      )}

      <IncidentCard incident={incident} onClose={() => setIncident(null)} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  top: { position: 'absolute', left: 10, right: 10, gap: 8 },
  maneuver: { flexDirection: 'row', alignItems: 'center', gap: 14, borderRadius: 22, padding: 16, elevation: 10 },
  distance: { fontSize: 38, fontWeight: '900' },
  street: { fontSize: 20, fontWeight: '700' },
  then: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 6 },
  thenText: { color: '#fff', fontWeight: '700', fontSize: 15 },
  alert: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 16, padding: 12, elevation: 8 },
  alertText: { color: '#1a1200', fontSize: 18, fontWeight: '800', flex: 1 },
  side: { position: 'absolute', right: 12, gap: 12, alignItems: 'flex-end' },
  speed: { width: 64, height: 64, borderRadius: 32, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  speedValue: { fontSize: 22, fontWeight: '900' },
  speedUnit: { fontSize: 10, fontWeight: '700' },
  bottom: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingTop: 14,
    paddingHorizontal: 14,
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    elevation: 16,
  },
  stats: { flex: 1, alignItems: 'center' },
  eta: { fontSize: 34, fontWeight: '900' },
  statsSub: { fontSize: 17, fontWeight: '700' },
  delay: { fontSize: 14, fontWeight: '700', marginTop: 2 },
  arrived: { position: 'absolute', left: 20, right: 20, top: '30%', borderRadius: 26, padding: 24, alignItems: 'center', gap: 8, elevation: 20 },
  arrivedTitle: { fontSize: 26, fontWeight: '800' },
  arrivedBtn: { marginTop: 12, borderRadius: 30, paddingVertical: 16, paddingHorizontal: 44 },
});
