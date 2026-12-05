export type ThemeMode = 'auto' | 'day' | 'night';

export interface Palette {
  isNight: boolean;
  bg: string;
  surface: string;
  surfaceAlt: string;
  border: string;
  text: string;
  textMuted: string;
  primary: string;
  primaryText: string;
  danger: string;
  warning: string;
  success: string;
  route: string;
  routeCasing: string;
  routeAlt: string;
  shadow: string;
  /** Style des tuiles HERE Raster Tile API v3. */
  hereStyle: string;
  mapBackground: string;
}

export const NIGHT: Palette = {
  isNight: true,
  bg: '#0b0e14',
  surface: '#161b26',
  surfaceAlt: '#212839',
  border: '#2b3347',
  text: '#f2f5fa',
  textMuted: '#8e98ad',
  primary: '#33ccff',
  primaryText: '#04121a',
  danger: '#ff4d5e',
  warning: '#ffb020',
  success: '#2fd07a',
  route: '#33ccff',
  routeCasing: '#0a5a7a',
  routeAlt: '#6c7a96',
  shadow: '#000000',
  hereStyle: 'explore.night',
  mapBackground: '#1b2130',
};

export const DAY_PALETTE: Palette = {
  isNight: false,
  bg: '#eef1f6',
  surface: '#ffffff',
  surfaceAlt: '#f0f3f8',
  border: '#dde2ec',
  text: '#121722',
  textMuted: '#5d6779',
  primary: '#0a9fdc',
  primaryText: '#ffffff',
  danger: '#e5293b',
  warning: '#e08a00',
  success: '#1aa860',
  route: '#0a9fdc',
  routeCasing: '#05587c',
  routeAlt: '#98a3b8',
  shadow: '#1b2433',
  hereStyle: 'explore.day',
  mapBackground: '#e8ecf0',
};

/** Mode auto : nuit entre 20 h et 7 h. */
export function resolvePalette(mode: ThemeMode, now = new Date()): Palette {
  if (mode === 'day') return DAY_PALETTE;
  if (mode === 'night') return NIGHT;
  const h = now.getHours();
  return h >= 20 || h < 7 ? NIGHT : DAY_PALETTE;
}

/** Couleurs de fluidité du trafic (jamFactor HERE de 0 à 10). */
export const TRAFFIC_COLORS = {
  free: '#2fd07a',
  slow: '#ffb020',
  jam: '#ff4d5e',
  closed: '#8b1020',
};

export const SIZES = {
  radius: 18,
  touch: 56, // taille minimale des boutons (conduite)
  bigTouch: 64,
};
