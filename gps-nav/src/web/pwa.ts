/** Fonctions propres à la version web installable (PWA). Sans effet sur mobile natif. */
import { Platform } from 'react-native';

export const isWeb = Platform.OS === 'web';

/** L'app est-elle ouverte depuis l'icône de l'écran d'accueil ? */
export function isStandalone(): boolean {
  if (!isWeb || typeof window === 'undefined') return false;
  const nav = navigator as Navigator & { standalone?: boolean };
  return window.matchMedia?.('(display-mode: standalone)').matches || nav.standalone === true;
}

/** Service worker : ouverture instantanée et fonctionnement de l'interface hors ligne. */
export function registerServiceWorker() {
  if (!isWeb || typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  if (!location.protocol.startsWith('http') || location.hostname === 'localhost') return;
  // Chemin relatif : /Garlop/gps/sw.js, portée /Garlop/gps/ (indépendant d'Onde)
  navigator.serviceWorker.register('sw.js').catch((e) => console.warn('Service worker non enregistré', e));
}
