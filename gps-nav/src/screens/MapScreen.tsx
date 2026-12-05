/**
 * Écran principal : carte plein écran, recherche flottante, panneau coulissant
 * (accueil ou comparatif d'itinéraires), boutons de carte.
 */
import type { CameraRef, ViewStateChangeEvent } from '@maplibre/maplibre-react-native';
import { useCallback, useEffect, useRef, useState, type ComponentRef } from 'react';
import { FlatList, Keyboard, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Banner } from '../components/Banner';
import { FavoriteNameModal } from '../components/FavoriteNameModal';
import { HomePanel } from '../components/HomePanel';
import { IncidentCard } from '../components/IncidentCard';
import { DEFAULT_CENTER, MapCanvas } from '../components/MapCanvas';
import { PlaceRow } from '../components/PlaceRow';
import { RoundButton } from '../components/RoundButton';
import { RoutePanel } from '../components/RoutePanel';
import { SearchBar } from '../components/SearchBar';
import { SlidingPanel } from '../components/SlidingPanel';
import { useAutocomplete } from '../hooks/useAutocomplete';
import { useFavorites, type FavoriteKind } from '../providers/FavoritesProvider';
import { useLocation } from '../providers/LocationProvider';
import { usePalette, useSettings } from '../providers/SettingsProvider';
import { useToast } from '../providers/ToastProvider';
import { useTraffic } from '../providers/TrafficProvider';
import { canOpenSettings } from '../services/geolocation/locationService';
import { errorMessage } from '../services/http/hereClient';
import { estimateTilesForViewChange } from '../services/here/mapTiles';
import { fetchRouteOptions } from '../services/here/routingService';
import { lookup, pointPlace, reverseGeocode } from '../services/here/searchService';
import { speech } from '../services/speech/speechService';
import type { Place, Route, Suggestion, TrafficIncident } from '../services/here/types';
import { boundsOf, type LngLat } from '../utils/geo';
import { formatDistance } from '../utils/format';

interface Props {
  onStartNavigation: (route: Route) => void;
  onOpenSettings: () => void;
  /** Destination à rouvrir (retour de navigation). */
  initialDestination?: Place | null;
}

type Mode = 'home' | 'search' | 'route';

export function MapScreen({ onStartNavigation, onOpenSettings, initialDestination }: Props) {
  const p = usePalette();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const { settings, update } = useSettings();
  const { position, permission, request, openSettings, noSignal } = useLocation();
  const traffic = useTraffic();
  const { favorites, addToHistory, saveFavorite } = useFavorites();

  const cameraRef = useRef<CameraRef>(null);
  const inputRef = useRef<ComponentRef<typeof TextInput>>(null);
  const centeredOnce = useRef(false);

  const [mode, setMode] = useState<Mode>('home');
  const [query, setQuery] = useState('');
  const [pickFor, setPickFor] = useState<FavoriteKind | null>(null);
  const [destination, setDestination] = useState<Place | null>(null);
  const [routes, setRoutes] = useState<Route[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [routesLoading, setRoutesLoading] = useState(false);
  const [routesError, setRoutesError] = useState<string | null>(null);
  const [incident, setIncident] = useState<TrafficIncident | null>(null);
  const [panelExpanded, setPanelExpanded] = useState(false);
  const [favModal, setFavModal] = useState(false);
  const [resolving, setResolving] = useState(false);

  const near = position ? { lat: position.lat, lng: position.lng } : null;
  const { items, loading: searching, error: searchError } = useAutocomplete(mode === 'search' ? query : '', near);

  // Premier centrage sur la position GPS
  useEffect(() => {
    if (position && !centeredOnce.current) {
      centeredOnce.current = true;
      cameraRef.current?.easeTo({ center: [position.lng, position.lat], zoom: 15, duration: 800 });
    }
  }, [position]);

  const recenter = () => {
    if (!position) {
      if (permission !== 'granted') void request();
      toast(permission === 'granted' ? 'Recherche du signal GPS…' : 'Localisation non autorisée', 'info');
      return;
    }
    cameraRef.current?.easeTo({ center: [position.lng, position.lat], zoom: 16, bearing: 0, pitch: 0, duration: 600 });
  };

  const fitRoutes = useCallback((rs: Route[]) => {
    const all = rs.flatMap((r) => r.coordinates);
    const b = boundsOf(all);
    if (b) cameraRef.current?.fitBounds(b, { padding: { top: 140, bottom: 380, left: 50, right: 50 }, duration: 900 });
  }, []);

  const loadRoutes = useCallback(
    async (dest: Place) => {
      if (!position) {
        setRoutesError(
          permission === 'granted'
            ? 'Position GPS pas encore disponible. Réessaie dans un instant.'
            : 'Autorise la localisation pour calculer un itinéraire depuis ta position.',
        );
        return;
      }
      setRoutesLoading(true);
      setRoutesError(null);
      try {
        const { routes: rs, errors } = await fetchRouteOptions(
          { lat: position.lat, lng: position.lng, headingDeg: position.heading },
          dest,
        );
        setRoutes(rs);
        setSelectedId(rs[0]?.id ?? null);
        fitRoutes(rs);
        if (errors.length) toast('Certaines variantes n’ont pas pu être calculées.', 'info');
      } catch (e) {
        setRoutes([]);
        setRoutesError(errorMessage(e));
      } finally {
        setRoutesLoading(false);
      }
    },
    [position, permission, fitRoutes, toast],
  );

  const openDestination = useCallback(
    (place: Place) => {
      Keyboard.dismiss();
      addToHistory(place);
      setDestination(place);
      setRoutes([]);
      setMode('route');
      setPanelExpanded(true);
      setQuery('');
      void loadRoutes(place);
    },
    [addToHistory, loadRoutes],
  );

  // Retour de navigation : réaffiche la destination
  useEffect(() => {
    if (initialDestination) openDestination(initialDestination);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onSuggestion = async (s: Suggestion) => {
    setResolving(true);
    try {
      const place = await lookup(s.id, { title: s.title, subtitle: s.subtitle });
      if (pickFor) {
        saveFavorite(pickFor === 'home' ? 'Maison' : 'Boulot', pickFor, place);
        toast(`${pickFor === 'home' ? 'Maison' : 'Boulot'} enregistré`, 'success');
        setPickFor(null);
        closeSearch();
        return;
      }
      openDestination(place);
    } catch (e) {
      toast(errorMessage(e), 'error');
    } finally {
      setResolving(false);
    }
  };

  const closeSearch = () => {
    Keyboard.dismiss();
    setQuery('');
    setPickFor(null);
    setMode(destination ? 'route' : 'home');
  };

  const closeRoute = () => {
    setDestination(null);
    setRoutes([]);
    setSelectedId(null);
    setRoutesError(null);
    setMode('home');
    setPanelExpanded(false);
  };

  const onLongPress = async ([lng, lat]: LngLat) => {
    let place: Place;
    try {
      place = (await reverseGeocode(lat, lng)) ?? pointPlace(lat, lng);
      place = { ...place, lat, lng };
    } catch {
      place = pointPlace(lat, lng);
    }
    openDestination(place);
  };

  const onRegionDidChange = useCallback(
    (e: ViewStateChangeEvent) => {
      traffic.onViewportChange(e.bounds, e.zoom);
      estimateTilesForViewChange(e.zoom);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [traffic.onViewportChange],
  );

  const selected = routes.find((r) => r.id === selectedId) ?? null;
  const isFavorite = !!destination && favorites.some((f) => f.place.id === destination.id);
  const themeIcon = settings.theme === 'night' ? 'weather-night' : settings.theme === 'day' ? 'white-balance-sunny' : 'theme-light-dark';
  const nextTheme = settings.theme === 'night' ? 'day' : settings.theme === 'day' ? 'auto' : 'night';

  const permissionBanner =
    permission === 'denied' || permission === 'blocked' ? (
      <Banner
        icon="crosshairs-off"
        text={
          canOpenSettings
            ? 'Localisation refusée : la carte fonctionne, mais sans itinéraire depuis ta position.'
            : 'Localisation bloquée : autorise-la pour ce site (iPhone : Réglages › Safari ou DuckDuckGo › Position), puis réessaie.'
        }
        action={
          permission === 'blocked' && canOpenSettings ? { label: 'Réglages', onPress: openSettings } : { label: 'Réessayer', onPress: request }
        }
      />
    ) : permission === 'services_off' ? (
      <Banner
        icon="crosshairs-off"
        text="Le GPS du téléphone est désactivé."
        action={canOpenSettings ? { label: 'Réglages', onPress: openSettings } : { label: 'Réessayer', onPress: request }}
      />
    ) : noSignal ? (
      <Banner
        icon="crosshairs-question"
        text={
          canOpenSettings
            ? 'Aucun signal GPS pour le moment.'
            : 'Aucune position reçue. Sur iPhone, vérifie Réglages › Confidentialité › Service de localisation › ton navigateur.'
        }
      />
    ) : null;

  return (
    <View style={[styles.root, { backgroundColor: p.bg }]}>
      <MapCanvas
        cameraRef={cameraRef}
        initialCenter={position ? [position.lng, position.lat] : DEFAULT_CENTER}
        routes={routes}
        selectedRouteId={selectedId}
        onSelectRoute={setSelectedId}
        destination={destination}
        flow={traffic.flow}
        incidents={traffic.incidents}
        showUser={permission === 'granted'}
        onRegionDidChange={onRegionDidChange}
        onLongPress={onLongPress}
        onIncidentPress={setIncident}
      />

      {/* Barre du haut */}
      <View style={[styles.top, { top: insets.top + 10 }]} pointerEvents="box-none">
        <View style={styles.searchRow}>
          <SearchBar
            ref={inputRef}
            value={query}
            onChangeText={setQuery}
            focused={mode === 'search'}
            loading={searching || resolving}
            placeholder={pickFor ? `Adresse de ${pickFor === 'home' ? 'Maison' : 'Boulot'}` : 'Où allez-vous ?'}
            onFocus={() => setMode('search')}
            onBack={closeSearch}
          />
          {mode !== 'search' && <RoundButton icon="cog" label="Réglages" onPress={onOpenSettings} />}
        </View>

        {mode === 'search' ? (
          <View style={[styles.results, { backgroundColor: p.surface }]}>
            {searchError ? (
              <Text style={[styles.msg, { color: p.danger }]}>{searchError}</Text>
            ) : query.trim().length < 3 ? (
              <Text style={[styles.msg, { color: p.textMuted }]}>Saisis au moins 3 caractères.</Text>
            ) : !searching && items.length === 0 ? (
              <Text style={[styles.msg, { color: p.textMuted }]}>Aucun résultat.</Text>
            ) : (
              <FlatList
                data={items}
                keyExtractor={(i) => i.id}
                keyboardShouldPersistTaps="handled"
                renderItem={({ item }) => (
                  <PlaceRow
                    icon="map-marker"
                    title={item.title}
                    subtitle={item.subtitle}
                    right={item.distanceM != null ? formatDistance(item.distanceM) : undefined}
                    onPress={() => void onSuggestion(item)}
                  />
                )}
              />
            )}
          </View>
        ) : (
          <View style={styles.banners} pointerEvents="box-none">
            {permissionBanner}
            {traffic.error && <Banner icon="wifi-off" tone="danger" text={`Trafic : ${traffic.error}`} action={{ label: 'Réessayer', onPress: traffic.refresh }} />}
          </View>
        )}
      </View>

      {/* Boutons de carte */}
      {mode !== 'search' && (
        <View style={[styles.side, { top: insets.top + 160 }]} pointerEvents="box-none">
          <RoundButton icon="crosshairs-gps" label="Recentrer sur ma position" onPress={recenter} />
          <RoundButton
            icon="traffic-light"
            label={settings.showFlow ? 'Masquer le trafic' : 'Afficher le trafic'}
            active={settings.showFlow}
            loading={traffic.loading}
            onPress={() => update({ showFlow: !settings.showFlow, showIncidents: !settings.showFlow })}
          />
          <RoundButton icon={themeIcon} label="Changer le thème jour/nuit" onPress={() => update({ theme: nextTheme })} />
          {traffic.hint && settings.showFlow && (
            <View style={[styles.hint, { backgroundColor: p.surface }]}>
              <Text style={{ color: p.textMuted, fontSize: 12, fontWeight: '600' }}>{traffic.hint}</Text>
            </View>
          )}
        </View>
      )}

      {mode !== 'search' && (
        <SlidingPanel collapsedHeight={mode === 'route' ? 260 : 150} expanded={panelExpanded} onExpandedChange={setPanelExpanded}>
          {mode === 'route' && destination ? (
            <RoutePanel
              destination={destination}
              routes={routes}
              selectedId={selectedId}
              loading={routesLoading}
              error={routesError}
              isFavorite={isFavorite}
              onSelect={setSelectedId}
              onStart={() => {
                speech.unlock();
                if (selected) onStartNavigation(selected);
              }}
              onClose={closeRoute}
              onRetry={() => void loadRoutes(destination)}
              onFavorite={() => !isFavorite && setFavModal(true)}
            />
          ) : (
            <HomePanel
              onGo={openDestination}
              onDefine={(kind) => {
                setPickFor(kind);
                setMode('search');
                setTimeout(() => inputRef.current?.focus(), 100);
              }}
            />
          )}
        </SlidingPanel>
      )}

      <IncidentCard incident={incident} onClose={() => setIncident(null)} />
      <FavoriteNameModal
        visible={favModal}
        initialName={destination?.title ?? ''}
        onCancel={() => setFavModal(false)}
        onSave={(name, kind) => {
          if (destination) saveFavorite(name, kind, destination);
          setFavModal(false);
          toast('Favori enregistré', 'success');
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  top: { position: 'absolute', left: 12, right: 12, gap: 10 },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  results: { borderRadius: 22, padding: 8, maxHeight: 420, elevation: 8 },
  msg: { padding: 14, fontSize: 15 },
  banners: { gap: 8 },
  side: { position: 'absolute', right: 12, gap: 12, alignItems: 'flex-end' },
  hint: { borderRadius: 10, paddingHorizontal: 8, paddingVertical: 4, maxWidth: 160 },
});
