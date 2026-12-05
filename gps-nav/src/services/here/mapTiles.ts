/**
 * Fond de carte : HERE Raster Tile API v3 affiché par MapLibre.
 * Les tuiles sont mises en cache sur le disque par MapLibre (cache natif).
 */
import type { StyleSpecification } from '@maplibre/maplibre-react-native';
import { Platform } from 'react-native';
import { getApiKey } from '../../config/apiKey';
import { quota } from '../storage/quotaService';

export function hereRasterStyle(hereStyle: string, background: string): StyleSpecification {
  const url =
    `https://maps.hereapi.com/v3/base/mc/{z}/{x}/{y}/png8` +
    `?style=${hereStyle}&size=512&lang=fr&apiKey=${encodeURIComponent(getApiKey())}`;
  return {
    version: 8,
    sources: {
      here: {
        type: 'raster',
        tiles: [url],
        // Images 512 px affichées sur 256 points : net sur écrans haute densité
        tileSize: 256,
        maxzoom: 20,
        attribution: '© HERE',
      },
    },
    layers: [
      { id: 'background', type: 'background', paint: { 'background-color': background } },
      { id: 'here-base', type: 'raster', source: 'here' },
    ],
  };
}

/**
 * Estimation des tuiles téléchargées après un mouvement de carte.
 * Hypothèse : ~15 tuiles pour un écran neuf (zoom), ~5 pour un déplacement,
 * moins ce que le cache disque évite (non mesurable, donc estimation haute).
 */
let lastZoom = -1;
export function estimateTilesForViewChange(zoom: number) {
  // Sur le web, chaque tuile est comptée exactement par MapCanvas.web.tsx
  if (Platform.OS === 'web') return;
  const zoomChanged = Math.abs(zoom - lastZoom) >= 0.5;
  lastZoom = zoom;
  quota.record('mapTiles', zoomChanged ? 15 : 5);
}
