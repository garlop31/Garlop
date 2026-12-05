/**
 * Service de géolocalisation (expo-location) : permissions + suivi de position.
 */
import * as Location from 'expo-location';
import { Linking, Platform } from 'react-native';

/** Dans un navigateur, impossible d'ouvrir les réglages de localisation par programme. */
export const canOpenSettings = Platform.OS !== 'web';

export type PermissionState = 'unknown' | 'granted' | 'denied' | 'blocked' | 'services_off';

export interface Position {
  lat: number;
  lng: number;
  accuracy: number | null;
  /** Cap de déplacement GPS en degrés (fiable seulement en mouvement). */
  heading: number | null;
  /** Vitesse en m/s. */
  speed: number | null;
  timestamp: number;
}

function toPosition(l: Location.LocationObject): Position {
  const { latitude, longitude, accuracy, heading, speed } = l.coords;
  return {
    lat: latitude,
    lng: longitude,
    accuracy: accuracy ?? null,
    heading: heading != null && heading >= 0 && (speed ?? 0) > 1 ? heading : null,
    speed: speed != null && speed >= 0 ? speed : null,
    timestamp: l.timestamp,
  };
}

export async function getPermissionState(): Promise<PermissionState> {
  try {
    const p = await Location.getForegroundPermissionsAsync();
    if (p.granted) return (await Location.hasServicesEnabledAsync()) ? 'granted' : 'services_off';
    if (p.status === 'undetermined') return 'unknown';
    // Sur le web, un refus ne se lève que dans les réglages du navigateur
    if (Platform.OS === 'web') return 'blocked';
    return p.canAskAgain ? 'denied' : 'blocked';
  } catch {
    // Certains navigateurs n'exposent pas l'API de permissions : on demandera directement
    return 'unknown';
  }
}

export async function requestPermission(): Promise<PermissionState> {
  try {
    const p = await Location.requestForegroundPermissionsAsync();
    if (!p.granted) return p.canAskAgain && Platform.OS !== 'web' ? 'denied' : 'blocked';
    return (await Location.hasServicesEnabledAsync()) ? 'granted' : 'services_off';
  } catch {
    return 'denied';
  }
}

export async function getLastKnown(): Promise<Position | null> {
  try {
    const l = await Location.getLastKnownPositionAsync({ maxAge: 5 * 60_000 });
    return l ? toPosition(l) : null;
  } catch {
    return null;
  }
}

export type Precision = 'normal' | 'navigation';

export async function watchPosition(
  precision: Precision,
  onPosition: (p: Position) => void,
  onError: (message: string) => void,
): Promise<() => void> {
  const options: Location.LocationOptions =
    precision === 'navigation'
      ? { accuracy: Location.Accuracy.BestForNavigation, timeInterval: 1000, distanceInterval: 3 }
      : { accuracy: Location.Accuracy.Balanced, timeInterval: 4000, distanceInterval: 15 };
  const sub = await Location.watchPositionAsync(options, (l) => onPosition(toPosition(l)), (reason) => onError(String(reason)));
  return () => sub.remove();
}

export function openAppSettings() {
  void Linking.openSettings();
}
