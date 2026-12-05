/** Outils géométriques. Les coordonnées sont au format GeoJSON [lng, lat]. */
export type LngLat = [number, number];
export type Bounds = [west: number, south: number, east: number, north: number];

const R = 6_371_008.8; // rayon terrestre moyen (m)
const toRad = (d: number) => (d * Math.PI) / 180;
const toDeg = (r: number) => (r * 180) / Math.PI;

export function haversine(a: LngLat, b: LngLat): number {
  const dLat = toRad(b[1] - a[1]);
  const dLng = toRad(b[0] - a[0]);
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a[1])) * Math.cos(toRad(b[1])) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
}

export function bearing(a: LngLat, b: LngLat): number {
  const φ1 = toRad(a[1]);
  const φ2 = toRad(b[1]);
  const Δλ = toRad(b[0] - a[0]);
  const y = Math.sin(Δλ) * Math.cos(φ2);
  const x = Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(Δλ);
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

/** Distances cumulées (m) le long d'une polyligne. */
export function cumulativeDistances(coords: LngLat[]): number[] {
  const out = new Array<number>(coords.length);
  let acc = 0;
  for (let i = 0; i < coords.length; i++) {
    if (i > 0) acc += haversine(coords[i - 1], coords[i]);
    out[i] = acc;
  }
  return out;
}

export interface Projection {
  /** Index du segment [i, i+1] le plus proche. */
  index: number;
  /** Fraction (0..1) le long du segment. */
  t: number;
  /** Distance entre le point et la polyligne (m). */
  distance: number;
  /** Distance depuis le début de la polyligne (m). */
  along: number;
  point: LngLat;
}

/**
 * Projette un point sur la polyligne, en cherchant dans les segments [from, to).
 * Projection équirectangulaire locale : précise à quelques cm sur des segments courts.
 */
export function projectOnLine(
  p: LngLat,
  coords: LngLat[],
  cumul: number[],
  from = 0,
  to = coords.length - 1,
): Projection | null {
  if (coords.length < 2) return null;
  const start = Math.max(0, from);
  const end = Math.min(coords.length - 1, to);
  const kx = Math.cos(toRad(p[1])) * (Math.PI / 180) * R;
  const ky = (Math.PI / 180) * R;
  let best: Projection | null = null;
  for (let i = start; i < end; i++) {
    const a = coords[i];
    const b = coords[i + 1];
    const ax = (a[0] - p[0]) * kx;
    const ay = (a[1] - p[1]) * ky;
    const bx = (b[0] - p[0]) * kx;
    const by = (b[1] - p[1]) * ky;
    const dx = bx - ax;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy;
    let t = len2 > 0 ? -(ax * dx + ay * dy) / len2 : 0;
    t = Math.max(0, Math.min(1, t));
    const cx = ax + t * dx;
    const cy = ay + t * dy;
    const d = Math.sqrt(cx * cx + cy * cy);
    if (!best || d < best.distance) {
      best = {
        index: i,
        t,
        distance: d,
        along: cumul[i] + t * (cumul[i + 1] - cumul[i]),
        point: [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])],
      };
    }
  }
  return best;
}

export function boundsOf(coords: LngLat[]): Bounds | null {
  if (!coords.length) return null;
  let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
  for (const [x, y] of coords) {
    if (x < w) w = x;
    if (x > e) e = x;
    if (y < s) s = y;
    if (y > n) n = y;
  }
  return [w, s, e, n];
}

export function expandBounds(b: Bounds, meters: number): Bounds {
  const dLat = toDeg(meters / R);
  const dLng = dLat / Math.max(0.1, Math.cos(toRad((b[1] + b[3]) / 2)));
  return [b[0] - dLng, b[1] - dLat, b[2] + dLng, b[3] + dLat];
}

/** Aligne une bbox sur une grille : deux vues proches produisent la même clé de cache. */
export function snapBounds(b: Bounds, grid: number): Bounds {
  const r = (v: number) => Math.round(v * 1e6) / 1e6;
  return [
    r(Math.floor(b[0] / grid) * grid),
    r(Math.floor(b[1] / grid) * grid),
    r(Math.ceil(b[2] / grid) * grid),
    r(Math.ceil(b[3] / grid) * grid),
  ];
}

/** Sous-polyligne entre deux distances le long du tracé. */
export function sliceByDistance(coords: LngLat[], cumul: number[], fromM: number, toM: number): LngLat[] {
  const out: LngLat[] = [];
  for (let i = 0; i < coords.length; i++) {
    if (cumul[i] >= fromM && cumul[i] <= toM) out.push(coords[i]);
    if (cumul[i] > toM) break;
  }
  return out;
}
