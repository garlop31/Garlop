/**
 * Point d'entrée commun (iOS, Android, web) : fournisseurs (réglages, clé HERE,
 * localisation, favoris, trafic, notifications, dialogues) puis écran de
 * configuration, carte ou navigation.
 */
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { DialogProvider, useDialog } from './src/providers/DialogProvider';
import { FavoritesProvider } from './src/providers/FavoritesProvider';
import { KeyStatusProvider, useKeyStatus } from './src/providers/KeyStatusProvider';
import { LocationProvider } from './src/providers/LocationProvider';
import { SettingsProvider, usePalette } from './src/providers/SettingsProvider';
import { ToastProvider, useToast } from './src/providers/ToastProvider';
import { TrafficProvider } from './src/providers/TrafficProvider';
import type { Place, Route } from './src/services/here/types';
import { readJSON, requestPersistence, writeJSON } from './src/services/storage/storage';
import { onStorageStatus } from './src/services/storage/storageStatus';
import { MapScreen } from './src/screens/MapScreen';
import { NavigationScreen } from './src/screens/NavigationScreen';
import { SettingsScreen } from './src/screens/SettingsScreen';
import { SetupScreen } from './src/screens/SetupScreen';
import { isStandalone, isWeb, registerServiceWorker } from './src/web/pwa';

/** Protection des données : stockage persistant, alerte en cas d'échec, conseil unique (web). */
function DataGuard({ ready }: { ready: boolean }) {
  const toast = useToast();
  const { choose } = useDialog();

  useEffect(() => {
    void requestPersistence();
    registerServiceWorker();
    let last: string | null = null;
    return onStorageStatus((s) => {
      if (s.lastError && s.lastError !== last) toast(s.lastError, 'error');
      last = s.lastError;
    });
  }, [toast]);

  useEffect(() => {
    if (!ready || !isWeb || isStandalone()) return;
    void readJSON<boolean>('protectHintShown', false).then((shown) => {
      if (shown) return;
      void writeJSON('protectHintShown', true);
      choose({
        title: 'Garde tes favoris en sécurité',
        message:
          'Tes favoris et ton historique sont enregistrés sur cet appareil. Pour que le navigateur ne les efface pas :\n\n' +
          '• DuckDuckGo : menu « … » → « Protéger le site »\n' +
          '• Safari : Partager → « Sur l’écran d’accueil », puis ouvre l’app depuis l’icône\n\n' +
          'Et exporte de temps en temps une sauvegarde : Réglages › Mes données.',
        options: [{ label: 'Compris' }],
      });
    });
  }, [ready, choose]);

  return null;
}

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
      <DataGuard ready={ready} />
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
          <DialogProvider>
            <KeyStatusProvider>
              <LocationProvider>
                <FavoritesProvider>
                  <TrafficProvider>
                    <Root />
                  </TrafficProvider>
                </FavoritesProvider>
              </LocationProvider>
            </KeyStatusProvider>
          </DialogProvider>
        </ToastProvider>
      </SettingsProvider>
    </SafeAreaProvider>
  );
}
