/**
 * Point d'entrée : fournisseurs (réglages, clé HERE, localisation, favoris,
 * trafic, notifications) puis écran de configuration, carte ou navigation.
 */
import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { FavoritesProvider } from './src/providers/FavoritesProvider';
import { KeyStatusProvider, useKeyStatus } from './src/providers/KeyStatusProvider';
import { LocationProvider } from './src/providers/LocationProvider';
import { SettingsProvider, usePalette } from './src/providers/SettingsProvider';
import { ToastProvider } from './src/providers/ToastProvider';
import { TrafficProvider } from './src/providers/TrafficProvider';
import type { Place, Route } from './src/services/here/types';
import { MapScreen } from './src/screens/MapScreen';
import { NavigationScreen } from './src/screens/NavigationScreen';
import { SettingsScreen } from './src/screens/SettingsScreen';
import { SetupScreen } from './src/screens/SetupScreen';

function Root() {
  const p = usePalette();
  const { status, proceeded } = useKeyStatus();
  const [navRoute, setNavRoute] = useState<Route | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [reopen, setReopen] = useState<Place | null>(null);

  const ready = status.state === 'ok' || (status.state === 'unverified' && proceeded);

  return (
    <>
      <StatusBar style={p.isNight ? 'light' : 'dark'} />
      {!ready ? (
        <SetupScreen />
      ) : navRoute ? (
        <NavigationScreen
          route={navRoute}
          onExit={(arrived) => {
            setReopen(arrived ? null : navRoute.destination);
            setNavRoute(null);
          }}
        />
      ) : (
        <MapScreen
          key={reopen?.id ?? 'map'}
          initialDestination={reopen}
          onStartNavigation={(r) => {
            setReopen(null);
            setNavRoute(r);
          }}
          onOpenSettings={() => setSettingsOpen(true)}
        />
      )}
      <SettingsScreen visible={settingsOpen && ready} onClose={() => setSettingsOpen(false)} />
    </>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <SettingsProvider>
        <ToastProvider>
          <KeyStatusProvider>
            <LocationProvider>
              <FavoritesProvider>
                <TrafficProvider>
                  <Root />
                </TrafficProvider>
              </FavoritesProvider>
            </LocationProvider>
          </KeyStatusProvider>
        </ToastProvider>
      </SettingsProvider>
    </SafeAreaProvider>
  );
}
